import { compose, toPng } from "./piece.js";

const $ = (id) => document.getElementById(id);
const NETWORKS = { linkedin: "LinkedIn", facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok" };
const PARTS = { linkedin: "LinkedIn", facebook: "Facebook", instagram: "Instagram", hashtags: "Hashtags", tiktok: "Guion de TikTok", pieza: "Pieza gráfica" };
const WORKING = { ideas: "Evaluando las ideas", decision: "Decidiendo", linkedin: "Escribiendo para LinkedIn", facebook: "Escribiendo para Facebook",
  instagram: "Escribiendo para Instagram", hashtags: "Eligiendo hashtags", tiktok: "Armando el guion de TikTok", pieza: "Diseñando la pieza gráfica" };
const ATTEMPTS = 4;
let palette, imageModel = null, running = null, ids = 0;

function el(parent, tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  parent?.append(node);
  return node;
}

const number = (value) => value.toLocaleString("es-PE");
const clock = (ms) => {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
};

/** A button that reveals content with a height transition. */
function fold(button, labels, open = false) {
  const box = el(null, "div", null, "fold");
  const inner = el(box, "div");
  box.id = `fold-${++ids}`;
  button.setAttribute("aria-controls", box.id);
  const set = (value) => {
    box.classList.toggle("open", value);
    button.setAttribute("aria-expanded", value);
    button.textContent = labels[value ? 1 : 0];
  };
  button.addEventListener("click", () => set(!box.classList.contains("open")));
  set(open);
  return { box, inner, set };
}

function actionButton(parent, label, done, action) {
  const button = el(parent, "button", label);
  button.type = "button";
  button.addEventListener("click", async () => {
    try { await action(); button.textContent = done; } catch { button.textContent = "No se pudo. Reintentar"; }
    setTimeout(() => { button.textContent = label; }, 2000);
  });
  return button;
}
const copyButton = (parent, label, text) => actionButton(parent, label, "Copiado", () => navigator.clipboard.writeText(text));

// Follow the conversation only while the reader is already at the end.
const atEnd = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 160;
const follow = (was) => { if (was) scrollTo({ top: document.documentElement.scrollHeight }); };
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Live trace ---------- */

const ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path class="tick" d="m6.6 10.3 2.3 2.3 4.6-5"/></svg>';

class Trace {
  constructor(parent) {
    this.root = el(parent, "section", null, "trace live");
    this.root.setAttribute("aria-label", "Proceso del modelo");
    const head = el(this.root, "div", null, "trace-head");
    this.label = el(head, "span", "Leyendo el reporte", "label");
    this.meta = el(head, "span", null, "meta");
    this.toggle = el(head, "button", null, "quiet");
    this.toggle.type = "button";
    this.toggle.addEventListener("click", () => { this.touched = true; });
    this.fold = fold(this.toggle, ["Ver proceso", "Ocultar proceso"], true);
    this.root.append(this.fold.box);
    this.steps = el(this.fold.inner, "ol", null, "steps");
    this.started = performance.now();
    this.tokens = 0;
    this.previous = 0;
    this.attempt = 1;
    this.ideas = 0;
    this.reading = this.step("Leer el reporte");
    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  }

  tick() {
    const total = this.previous + this.tokens;
    this.meta.textContent = [total && `${number(total)} tokens`, clock(performance.now() - this.started)].filter(Boolean).join(" · ");
  }

  step(title) {
    const was = atEnd();
    const root = el(this.steps, "li", null, "step");
    root.innerHTML = ICON;
    const line = el(root, "div", null, "step-title");
    el(line, "strong", title);
    const note = el(line, "span");
    follow(was);
    return { root, note, finish: (text, state = "done") => { root.classList.add(state); if (text) note.textContent = text; } };
  }

  list(step, labels) {
    const root = el(step.root, "ul", null, "parts");
    return Object.fromEntries(Object.entries(labels).map(([key, label]) => [key, el(root, "li", label)]));
  }

  handle(event) {
    if (event.type === "trace" && event.stage === "tokenización") {
      this.reading.finish(`${number(event.input_tokens)} tokens`);
      this.evaluating = this.step("Evaluar las ideas");
      this.label.textContent = WORKING.ideas;
    } else if (event.type === "idea" && event.attempt === 1) this.idea(event);
    else if (event.type === "decision") this.decision(event);
    else if (event.type === "progress") this.progress(event);
    else if (event.type === "image_start") {
      this.drawing = this.step("Generar la imagen");
      this.label.textContent = "Generando la imagen";
    } else if (event.type === "trace" && event.stage === "imagen") {
      this.drawing.finish(event.image_ok ? `${(event.ms / 1000).toFixed(1)} s` : "No se pudo: la pieza va sin imagen", event.image_ok ? "done" : "fail");
    }
    else if (event.type === "trace" && event.stage === "inferencia") {
      this.tokens = event.output_tokens;
      if (this.writing) { for (const part of Object.values(this.parts)) part.className = "done"; this.writing.finish(`${number(event.output_tokens)} tokens`); }
      else if (event.attempt > 1) this.evaluating.finish(`${number(event.output_tokens)} tokens`);
      this.label.textContent = "Comprobando el resultado";
      this.writing = null;
    } else if (event.type === "trace" && event.stage === "validación") this.check(event);
    this.tick();
  }

  idea({ fuente, valor, riesgo, publicable, razon }) {
    const was = atEnd();
    const card = el(this.evaluating.root, "div", null, "idea");
    const line = el(card, "div");
    el(line, "strong", fuente ?? "Tarea con datos internos");
    el(line, "span", publicable ? "Se puede contar" : "No se publica", publicable ? "yes" : "no");
    el(card, "p", razon ?? "El detalle se oculta porque contiene información interna.");
    el(card, "p", `Valor ${valor} de 5 · Riesgo ${riesgo} de 5`);
    this.ideas += 1;
    follow(was);
  }

  decision({ attempt, decision }) {
    if (attempt === 1) this.evaluating.finish(this.ideas === 1 ? "1 idea" : `${this.ideas} ideas`);
    const publish = decision === "publicar";
    if (attempt === 1) this.step("Decidir").finish(publish ? "Publicar" : "Descartar");
    else this.evaluating.finish(publish ? "Publicar" : "Descartar");
    if (publish) {
      this.writing = this.step("Escribir la propuesta");
      this.parts = this.list(this.writing, PARTS);
    }
  }

  progress({ attempt, tokens, section }) {
    if (attempt !== this.attempt) this.attempt = attempt;
    this.tokens = tokens;
    if (!section || section === this.section) return;
    this.section = section;
    this.label.textContent = WORKING[section];
    if (!this.parts || !(section in PARTS)) return;
    let passed = true;
    for (const [key, part] of Object.entries(this.parts)) {
      if (key === section) { passed = false; part.className = "now"; } else part.className = passed ? "done" : "";
    }
  }

  check(event) {
    const good = event.json_ok && event.schema_ok && event.privacy_ok && !event.warnings && event.decision_preserved;
    const step = this.step("Comprobar");
    step.finish(good ? "Todo en orden" : "Hay algo que corregir", good ? "done" : "fail");
    const rows = [[event.json_ok, "Formato JSON", "JSON inválido"]];
    if (event.json_ok) rows.push([event.schema_ok, "Esquema completo", "Esquema incompleto"]);
    if (event.schema_ok) {
      rows.push([event.privacy_ok, "Sin datos internos", "Posibles datos internos"]);
      rows.push([!event.warnings, "Reglas de marca y cifras", event.warnings === 1 ? "1 alerta" : `${event.warnings} alertas`]);
    }
    if (!event.decision_preserved) rows.push([false, "", "Cambió la decisión inicial"]);
    const list = el(step.root, "ul", null, "parts");
    for (const [ok, pass, fail] of rows) el(list, "li", ok ? pass : fail, ok ? "done" : "fail");
    if (!good && event.attempt < ATTEMPTS) {
      this.previous += this.tokens;
      this.tokens = 0;
      this.section = this.parts = null;
      this.evaluating = this.step(`Generar otra variante`);
      this.evaluating.note.textContent = `intento ${event.attempt + 1} de ${ATTEMPTS}`;
      this.label.textContent = "Generando otra variante";
    }
  }

  stop(label) {
    clearInterval(this.timer);
    this.root.classList.remove("live");
    this.label.textContent = label;
  }

  finish(data) {
    const ideas = this.ideas === 1 ? "1 idea" : `${this.ideas} ideas`;
    this.stop(data.result?.decision === "publicar" ? `Evalué ${ideas} y redacté la propuesta` : data.result ? `Evalué ${ideas}` : "Terminé sin una respuesta válida");
    this.meta.textContent = `${number(data.tokens.all_attempts_output)} tokens · ${clock(data.duration_ms)}`;
    const facts = el(this.fold.inner, "dl", null, "facts");
    const attempts = data.traces.filter((trace) => trace.stage === "inferencia").length;
    const chosen = data.traces.find((trace) => trace.stage === "selección").selected_attempt;
    const inference = data.traces.reduce((sum, trace) => sum + (trace.stage === "inferencia" ? trace.ms : 0), 0);
    for (const [name, value] of [
      ["Modelo", `${data.model} + ${data.adapter}`],
      ...(data.image ? [["Modelo de imagen", data.image.model]] : []),
      ["Intentos", attempts === 1 ? "1" : `${attempts}${chosen ? `, elegido el ${chosen}` : ""}`],
      ["Tokens de la respuesta", `${number(data.tokens.input)} de entrada + ${number(data.tokens.output)} de salida`],
      ["Tokens procesados", `${number(data.tokens.all_attempts_total)} en total`],
      ["Velocidad", `${(data.tokens.all_attempts_output / (inference / 1000)).toFixed(1)} tokens por segundo`],
      ["Solicitud", data.request_id],
    ]) { el(facts, "dt", name); el(facts, "dd", value); }
    if (!this.touched) this.fold.set(false);
  }
}

/* ---------- Answer ---------- */

function networks(parent, proposal) {
  const tabs = el(parent, "div", null, "tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Redes");
  const panel = el(parent, "div", null, "panel");
  panel.setAttribute("role", "tabpanel");
  panel.id = `panel-${++ids}`;
  const show = (key) => {
    for (const tab of tabs.children) {
      const active = tab.dataset.key === key;
      tab.setAttribute("aria-selected", active);
      tab.tabIndex = active ? 0 : -1;
      if (active) panel.setAttribute("aria-labelledby", tab.id);
    }
    panel.replaceChildren();
    panel.style.animation = "none";
    void panel.offsetWidth;
    panel.style.animation = "";
    let text;
    if (key === "tiktok") {
      const shots = el(panel, "ol", null, "shots");
      for (const { segundos, toma, voz } of proposal.guion_tiktok) {
        const shot = el(shots, "li");
        el(shot, "time", `${segundos} s`.replace(/s s$/, "s"));
        el(shot, "span", voz);
        el(shot, "small", toma);
      }
      text = proposal.guion_tiktok.map(({ segundos, toma, voz }) => `${segundos}: ${voz} (${toma})`).join("\n");
    } else {
      text = proposal.copys[key];
      el(panel, "p", text, "copy");
    }
    const tags = proposal.hashtags[key]?.join(" ");
    if (tags) el(panel, "p", tags, "tags");
    copyButton(el(panel, "div", null, "actions"), key === "tiktok" ? "Copiar guion" : "Copiar texto", tags ? `${text}\n\n${tags}` : text);
  };
  for (const [key, label] of Object.entries(NETWORKS)) {
    const tab = el(tabs, "button", label);
    tab.type = "button";
    tab.id = `tab-${++ids}`;
    tab.dataset.key = key;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    tab.addEventListener("click", () => show(key));
  }
  tabs.addEventListener("keydown", (event) => {
    const all = [...tabs.children], at = all.indexOf(document.activeElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const tab = all[(to + all.length) % all.length];
    show(tab.dataset.key);
    tab.focus();
  });
  show("linkedin");
}

function graphic(parent, piece, picture) {
  el(parent, "h3", "Pieza gráfica");
  let images = compose(piece, palette, picture?.src);
  const source = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const figure = el(parent, "figure", null, "piece");
  const image = el(el(figure, "div", null, "canvas"), "img");
  let current = 0;
  const thumbs = images.length > 1 ? el(figure, "div", null, "thumbs") : null;
  const show = (index) => {
    current = index;
    image.src = source(images[index]);
    image.alt = images.length > 1
      ? `Diapositiva ${index + 1} de ${images.length}: ${piece.diapositivas[index].titulo}. ${piece.diapositivas[index].texto}`
      : [piece.textos.titulo, piece.textos.dato, ...piece.textos.bullets].filter(Boolean).join(". ");
    [...(thumbs?.children ?? [])].forEach((thumb, i) => thumb.setAttribute("aria-current", i === index));
  };
  images.forEach((svg, i) => {
    if (!thumbs) return;
    const thumb = el(thumbs, "button");
    thumb.type = "button";
    thumb.setAttribute("aria-label", `Ver diapositiva ${i + 1}`);
    el(thumb, "img").src = source(svg);
    thumb.firstChild.alt = "";
    thumb.addEventListener("click", () => { show(i); swap(); });
  });
  const swap = () => { image.className = ""; void image.offsetWidth; image.className = "swap"; };
  show(0);
  const caption = el(figure, "figcaption");
  const describe = () => {
    const wanted = piece.imagen_adjunta !== "ninguna" ? `El modelo pidió una foto real (${piece.imagen_adjunta}); esta es solo ilustrativa. ` : "";
    caption.textContent = picture
      ? `Textos exactos del modelo, en ${piece.resolucion}. La imagen la generó ${picture.model.split("/")[1]} con IA: revisa los detalles. ${wanted}El logotipo es provisional.`
      : `Compuesta con los textos y el diseño que pidió el modelo, en ${piece.resolucion}. No incluye imagen de fondo. El logotipo es provisional.`;
  };
  describe();

  const actions = el(parent, "div", null, "actions");
  actionButton(actions, images.length > 1 ? "Descargar esta diapositiva" : "Descargar PNG", "Descargado", async () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await toPng(images[current]));
    link.download = images.length > 1 ? `corall-${current + 1}.png` : "corall.png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  if (imageModel) {
    const another = el(actions, "button", picture ? "Generar otra imagen" : "Generar imagen");
    another.type = "button";
    another.addEventListener("click", async () => {
      another.disabled = true;
      another.textContent = "Generando la imagen…";
      let label = "Generar otra imagen";
      try {
        const response = await fetch("/api/image", { method: "POST", headers: headers(), body: JSON.stringify({ piece }) });
        if (!response.ok) throw new Error(response.status === 429 ? "GPU ocupada. Reintentar" : "No se pudo. Reintentar");
        picture = await response.json();
        images = compose(piece, palette, picture.src);
        [...(thumbs?.children ?? [])].forEach((thumb, i) => { thumb.firstChild.src = source(images[i]); });
        show(thumbs ? 0 : current);
        swap();
        describe();
      } catch (error) { label = error instanceof TypeError ? "Sin conexión. Reintentar" : error.message; }
      another.textContent = label;
      another.disabled = false;
    });
  }
  const toggle = el(actions, "button");
  toggle.type = "button";
  const brief = fold(toggle, ["Ver brief de diseño", "Ocultar brief de diseño"]);
  parent.append(brief.box);
  const details = el(brief.inner, "div", null, "details");
  const facts = el(details, "dl", null, "facts");
  for (const [name, value] of [
    ["Formato", `${piece.formato === "carrusel" ? `Carrusel de ${piece.diapositivas.length}` : "Imagen única"}, ${piece.ratio}`],
    ["Fondo", piece.estilo.fondo], ["Composición", piece.estilo.composicion], ["Visual", piece.estilo.visual],
    ["Logo", piece.estilo.logo], ["Pie", piece.estilo.footer], ["Foto adjunta", piece.imagen_adjunta],
  ]) { el(facts, "dt", name); el(facts, "dd", value); }
  el(details, "p", piece.prompt_imagen, "copy").lang = "en";
  copyButton(el(details, "div", null, "actions"), "Copiar prompt de imagen", piece.prompt_imagen);
}

function answer(parent, data) {
  const { result } = data;
  const root = el(parent, "section", null, "answer");
  if (!result) {
    el(root, "h2", "No puedo mostrar una propuesta");
    el(root, "p", data.message, "warning");
    return root;
  }
  if (result.decision === "descartar") {
    el(root, "h2", "Hoy no hay nada para publicar");
    el(root, "p", result.motivo_descarte.replace(/^No hay contenido publicable hoy:\s*(\p{L})/u, (_, first) => first.toUpperCase()));
    return root;
  }
  const chosen = result.ideas_evaluadas.find((idea) => idea.publicable);
  el(root, "h2", `Esto se puede contar: ${chosen.fuente}`);
  el(root, "p", "Es un borrador. Antes de publicarlo, compáralo con el reporte: el modelo a veces añade detalles que no están ahí.");
  if (data.message) el(root, "p", data.message, "warning");
  networks(root, result.propuesta);
  graphic(root, result.propuesta.pieza, data.image);
  return root;
}

/* ---------- Conversation ---------- */

function userTurn(report) {
  const turn = el($("conversation"), "article", null, "turn user");
  const rows = report.split("\n").map((row) => row.replace(/[*#]/g, "").trim()).filter(Boolean);
  el(turn, "strong", rows[0].slice(0, 90));
  const project = rows.find((row) => /^proyecto/i.test(row));
  if (project) el(turn, "p", project.replace(/^[^:]*:\s*/, ""));
  const toggle = el(turn, "button", null, "quiet");
  toggle.type = "button";
  const { box, inner } = fold(toggle, ["Ver reporte completo", "Ocultar reporte"]);
  el(inner, "div", report, "report");
  turn.insertBefore(box, toggle);
}

function headers() {
  const all = { "Content-Type": "application/json" };
  if (!$("key").disabled) all.Authorization = `Bearer ${$("key").value}`;
  return all;
}

async function* events(response) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const rows = (buffer + value).split("\n");
    buffer = rows.pop();
    for (const row of rows) if (row) yield JSON.parse(row);
  }
}

function working(on) {
  document.body.classList.toggle("is-working", on);
  $("send").textContent = on ? "Detener" : "Analizar";
  $("restart").hidden = on || !$("conversation").children.length;
  ready();
}
const ready = () => { $("send").disabled = !running && (!palette || !$("report").value.trim()); };

function grow() {
  const box = $("report");
  box.style.height = "auto";
  box.style.height = `${box.scrollHeight}px`;
  const left = 8000 - box.value.length;
  $("hint").textContent = left < 1000 ? `Quedan ${number(left)} caracteres` : "Ctrl + Enter para analizar";
  ready();
}

async function analyze(report) {
  running = new AbortController();
  document.body.classList.remove("is-empty");
  $("welcome").hidden = true;
  userTurn(report);
  $("report").value = "";
  grow();
  const turn = el($("conversation"), "article", null, "turn");
  turn.setAttribute("aria-busy", "true");
  const trace = new Trace(turn);
  working(true);
  follow(true);
  $("announcer").textContent = "Analizando el reporte";
  const restore = () => { if (!$("report").value) { $("report").value = report; grow(); } };
  const fail = (message) => { trace.stop("No terminé el análisis"); el(turn, "p", message, "warning").setAttribute("role", "alert"); restore(); };
  try {
    const response = await fetch("/api/generate/stream", { method: "POST", headers: headers(), body: JSON.stringify({ report }), signal: running.signal });
    if (!response.ok) {
      const { detail } = await response.json().catch(() => ({}));
      fail(typeof detail === "string" ? detail : "La API rechazó el reporte. Revísalo e inténtalo de nuevo.");
      return;
    }
    let data;
    for await (const event of events(response)) {
      if (event.type === "result") data = event.data;
      else if (event.type === "error") { fail(event.detail); return; }
      else trace.handle(event);
    }
    if (!data) { fail("Se cortó la conexión con el modelo. Tu reporte sigue abajo: vuelve a analizarlo."); return; }
    trace.finish(data);
    const root = answer(turn, data);
    $("announcer").textContent = root.querySelector("h2").textContent;
    setTimeout(() => turn.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }), calm() ? 0 : 430);
  } catch (error) {
    if (error.name === "AbortError") { trace.stop("Detuviste el análisis"); restore(); }
    else fail("No hay conexión con la API. Comprueba que siga encendida e inténtalo de nuevo.");
  } finally {
    running = null;
    turn.removeAttribute("aria-busy");
    working(false);
  }
}

$("composer").addEventListener("submit", (event) => {
  event.preventDefault();
  if (running) { running.abort(); return; }
  const report = $("report").value.trim();
  if (!report || !palette) return;
  if (!$("key").disabled && !$("key").value) { $("key").focus(); return; }
  analyze(report);
});
$("report").addEventListener("input", grow);
$("report").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !running) { event.preventDefault(); $("composer").requestSubmit(); }
});
$("restart").addEventListener("click", () => {
  $("conversation").replaceChildren();
  document.body.classList.add("is-empty");
  $("welcome").hidden = false;
  $("restart").hidden = true;
  $("report").focus();
});

async function setup() {
  const status = $("connection");
  try {
    const health = await (await fetch("/api/health")).json();
    palette = health.palette;
    imageModel = health.image_model;
    document.documentElement.style.setProperty("--brand", palette.rojo);
    document.documentElement.style.setProperty("--brand-ink", palette.blanco);
    status.textContent = "Modelo listo";
    status.dataset.state = "ready";
    $("access").hidden = $("key").disabled = !health.requires_token;
    $("access").hidden = !health.requires_token;
  } catch {
    status.textContent = "Modelo desconectado";
    status.dataset.state = "down";
    setTimeout(setup, 4000);
    return;
  }
  ready();
  try {
    const samples = await (await fetch("/api/examples")).json();
    const titles = { Publicable: "Un avance que se puede contar", Descartable: "Un día sin nada que publicar" };
    $("examples").replaceChildren();
    for (const { label, report } of samples) {
      const button = el(el($("examples"), "li"), "button", titles[label] ?? label);
      button.type = "button";
      el(button, "span", report.match(/principal:\*\*\s*(.+)/)?.[1]);
      button.addEventListener("click", () => { $("report").value = report; grow(); $("report").focus(); });
    }
  } catch {
    // The composer still works if examples are temporarily unavailable.
  }
}

setup();
