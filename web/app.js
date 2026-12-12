"use strict";

const $ = (id) => document.getElementById(id);
const render = (parent, tag, text, className) => {
  const el = document.createElement(tag);
  if (text !== undefined && text !== null) el.textContent = text;
  if (className) el.className = className;
  parent.append(el);
  return el;
};

function section(parent, title, open = false) {
  const el = render(parent, "details");
  render(el, "summary", title);
  el.open = open;
  return el;
}

function list(parent, items, ordered = false) {
  if (!items.length) return;
  const el = render(parent, ordered ? "ol" : "ul");
  for (const item of items) render(el, "li", item);
}

function showProposal(parent, proposal) {
  const labels = { linkedin: "LinkedIn", facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok" };
  for (const [network, copy] of Object.entries(proposal.copys)) {
    const card = section(parent, labels[network], network === "linkedin");
    render(card, "pre", copy);
    if (proposal.hashtags[network]) render(card, "p", proposal.hashtags[network].join(" "));
  }
  const tiktok = section(parent, "Guion de TikTok");
  list(tiktok, proposal.guion_tiktok.map(({ segundos, toma, voz }) => `${segundos} · ${toma} — ${voz}`), true);
  render(tiktok, "p", proposal.hashtags.tiktok.join(" "));

  const piece = proposal.pieza;
  const brief = section(parent, "Brief visual");
  render(brief, "h3", piece.textos.titulo);
  render(brief, "p", `${piece.formato === "carrusel" ? "Carrusel" : "Imagen única"} · ${piece.ratio} · ${piece.resolucion}`);
  list(brief, piece.textos.bullets);
  if (piece.textos.dato) render(brief, "p", `Dato: ${piece.textos.dato}`);
  render(brief, "p", `${piece.textos.cta} · ${piece.textos.eslogan}`);
  list(brief, Object.entries(piece.estilo).map(([label, value]) => `${label}: ${value}`));
  render(brief, "p", `Tipo de imagen adjunta: ${piece.imagen_adjunta}`);
  list(brief, piece.diapositivas.map(({ titulo, texto, visual }) => `${titulo} — ${texto} · Visual: ${visual}`), true);
  render(brief, "h3", "Prompt de imagen");
  render(brief, "pre", piece.prompt_imagen);
}

function showAnswer(card, data) {
  card.replaceChildren();
  const { result, tokens } = data;
  render(card, "span", `CorAll · ${data.adapter}`, "badge");
  render(card, "h2", result?.decision === "publicar" ? "Propuesta publicable" :
    result?.decision === "descartar" ? "Reporte descartado" : "Sin respuesta para mostrar");
  if (data.message) render(card, "p", data.message, "warning");
  if (result?.propuesta) {
    render(card, "p", "Borrador generado por IA. Requiere revisión humana.", "warning");
    showProposal(card, result.propuesta);
  }
  if (result?.motivo_descarte) render(card, "p", result.motivo_descarte);
  if (result?.ideas_evaluadas) {
    const ideas = section(card, "Justificación generada");
    render(ideas, "small", "Explicaciones incluidas en la respuesta del modelo.");
    list(ideas, result.ideas_evaluadas.map((idea) =>
      `${idea.fuente} · ${idea.publicable ? "Publicable" : "No publicable"} · Valor ${idea.valor}/5, riesgo ${idea.riesgo}/5. ${idea.razon}`));
  }
  const metrics = section(card, "Tokens y trazas");
  render(metrics, "p", `${tokens.input} entrada · ${tokens.output} salida mostrada · ${tokens.total} total de la respuesta`);
  render(metrics, "p", `${tokens.all_attempts_output} tokens generados y ${tokens.all_attempts_total} tokens procesados en todos los intentos`);
  render(metrics, "p", `${(data.duration_ms / 1000).toFixed(2)} s · ${data.model}`);
  list(metrics, data.traces.map((trace) => {
    const prefix = `${trace.stage} · ${trace.ms} ms`;
    if (trace.stage === "inferencia") {
      return `${prefix} · intento ${trace.attempt}: ${trace.output_tokens} tokens${trace.token_limit ? " (límite alcanzado)" : ""}`;
    }
    if (trace.stage === "validación") {
      return `${prefix} · intento ${trace.attempt}: JSON ${trace.json_ok ? "válido" : "inválido"}, esquema ${trace.schema_ok ? "válido" : "inválido"}${
        trace.schema_ok ? `, ${trace.warnings} alertas${trace.privacy_ok ? "" : ", posible fuga"}` : ""}${
        trace.decision_preserved ? "" : ", cambió la decisión inicial"}`;
    }
    if (trace.stage === "selección") return `${prefix} · ${trace.selected_attempt ? `intento ${trace.selected_attempt}` : "sin salida visible"}`;
    return prefix;
  }), true);
  render(metrics, "small", `Solicitud ${data.request_id}`);
}

async function setup() {
  const status = $("connection");
  try {
    const response = await fetch("/api/health");
    if (!response.ok) throw new Error();
    const health = await response.json();
    document.documentElement.style.setProperty("--brand", health.brand_color);
    status.textContent = "Modelo listo";
    $("access").hidden = !health.requires_token;
    $("key").required = health.requires_token;
    $("key").disabled = !health.requires_token;
    $("send").disabled = false;
  } catch {
    status.textContent = "API no disponible";
    return;
  }
  try {
    const response = await fetch("/api/examples");
    if (!response.ok) return;
    for (const example of await response.json()) {
      const button = render($("examples"), "button", `Ejemplo: ${example.label}`);
      button.type = "button";
      button.addEventListener("click", () => {
        $("report").value = example.report;
        $("report").focus();
      });
    }
  } catch {
    // The composer still works if examples are temporarily unavailable.
  }
}

$("composer").addEventListener("submit", async (event) => {
  event.preventDefault();
  const report = $("report").value.trim();
  if (!report || $("send").disabled) return;
  const conversation = $("conversation");
  const user = render(conversation, "article", null, "user");
  render(user, "strong", "Tú · Reporte");
  render(user, "pre", report);
  const assistant = render(conversation, "article");
  assistant.setAttribute("aria-busy", "true");
  const progress = render(assistant, "p", "Analizando el reporte…");
  const started = performance.now();
  const timer = setInterval(() => {
    progress.textContent = `Analizando el reporte… ${Math.floor((performance.now() - started) / 1000)} s`;
  }, 1000);
  $("send").disabled = true;
  try {
    const headers = { "Content-Type": "application/json" };
    if (!$("key").disabled) headers.Authorization = `Bearer ${$("key").value}`;
    const response = await fetch("/api/generate", { method: "POST", headers, body: JSON.stringify({ report }) });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(typeof data.detail === "string" ? data.detail : "No se pudo analizar el reporte.");
    }
    showAnswer(assistant, data);
    if ($("report").value.trim() === report) $("report").value = "";
  } catch (error) {
    assistant.replaceChildren();
    render(assistant, "p", error instanceof SyntaxError ? "La API no devolvió una respuesta válida." : error.message, "warning");
  } finally {
    clearInterval(timer);
    assistant.removeAttribute("aria-busy");
    $("send").disabled = false;
  }
});

setup();
