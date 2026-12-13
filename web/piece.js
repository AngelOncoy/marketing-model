// Composes the graphic piece from the model's brief: exact texts, brand palette, requested background,
// footer and logo position. The optional picture comes from the diffusion model.

const FONT = "Poppins, 'Segoe UI Variable Display', 'Segoe UI', sans-serif";
const pen = document.createElement("canvas").getContext("2d");

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function lines(text, size, weight, width) {
  pen.font = `${weight} ${size}px ${FONT}`;
  const out = [];
  let line = "";
  for (const word of String(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && pen.measureText(next).width > width) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

// Largest size (within limits) at which the text fits the box.
function fit(text, { max, min, weight, width, rows, leading }) {
  for (let size = max; ; size -= 2) {
    const wrapped = lines(text, size, weight, width);
    pen.font = `${weight} ${size}px ${FONT}`;
    const widest = Math.max(...wrapped.map((line) => pen.measureText(line).width));
    if (size <= min || (wrapped.length <= rows && widest <= width)) {
      return { size, wrapped, weight, leading, height: wrapped.length * size * leading };
    }
  }
}

function draw(block, x, y, fill, anchor = "start") {
  return block.wrapped.map((line, i) =>
    `<text x="${x}" y="${(y + block.size * (0.82 + i * block.leading)).toFixed(1)}" font-size="${block.size}" font-weight="${block.weight}" fill="${fill}" text-anchor="${anchor}">${escape(line)}</text>`).join("");
}

function circuit(w, h, stroke, opacity) {
  const u = Math.min(w, h) / 12;
  const runs = [[0.5, 1, 5, 2], [7, 0.6, 12, 1.6], [8.5, 4, 14, 2.4], [0, 9, 3, 1.5], [6, h / u - 2.2, 12, 1.4], [1.5, h / u - 4, 6, 1.8]];
  return `<g fill="none" stroke="${stroke}" stroke-width="${u * 0.035}" opacity="${opacity}">${runs.map(([x, y, end, drop]) =>
    [0, 0.34, 0.68].map((gap) => {
      const [x0, y0, x1, d] = [(x + gap) * u, (y + gap) * u, (end - gap) * u, drop * u * 0.45];
      return `<path d="M${x0} ${y0}H${x1 - d}L${x1} ${y0 + d}V${y0 + d + u * 0.8}"/><circle cx="${x0}" cy="${y0}" r="${u * 0.09}"/><circle cx="${x1}" cy="${y0 + d + u * 0.89}" r="${u * 0.09}"/>`;
    }).join("")).join("")}</g>`;
}

// Picture from the diffusion model: full-bleed under a brand veil, or a panel beside the texts.
function picture(src, w, h, full, c) {
  const image = (x, y, pw, ph, extra = "") => `<image href="${src}" x="${x}" y="${y}" width="${pw}" height="${ph}" preserveAspectRatio="xMidYMid slice" ${extra}/>`;
  if (full) {
    return `<defs><linearGradient id="veil" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c.rojo}" stop-opacity=".95"/><stop offset=".55" stop-color="${c.rojo}" stop-opacity=".84"/><stop offset="1" stop-color="${c.rojo}" stop-opacity=".6"/></linearGradient></defs>${image(0, 0, w, h)}<rect width="${w}" height="${h}" fill="url(#veil)"/>`;
  }
  if (h > w * 1.1) {
    const y = h * 0.4, cut = h * 0.045;
    return `<defs><clipPath id="panel"><path d="M0 0H${w}V${y - cut}L0 ${y}Z"/></clipPath></defs>${image(0, 0, w, y, 'clip-path="url(#panel)"')}<path d="M0 ${y}L${w} ${y - cut}" stroke="${c.rojo}" stroke-width="${w * 0.009}"/>`;
  }
  const x = w * 0.58, cut = w * 0.05;
  return `<defs><clipPath id="panel"><path d="M${x + cut} 0H${w}V${h}H${x}Z"/></clipPath></defs>${image(x, 0, w - x, h, 'clip-path="url(#panel)"')}<path d="M${x + cut} 0L${x} ${h}" stroke="${c.rojo}" stroke-width="${Math.min(w, h) * 0.009}"/>`;
}

function backdrop(name, w, h, c) {
  const fill = (color) => `<rect width="${w}" height="${h}" fill="${color}"/>`;
  if (name.startsWith("foto")) {
    return { art: `${fill(c.rojo)}<path d="M${w * 0.62} 0H${w}V${h * 0.72}Z" fill="${c.negro}" opacity=".22"/><path d="M0 ${h * 0.52}L${w * 0.5} ${h}H0Z" fill="${c.negro}" opacity=".14"/>`, ink: c.blanco, accent: c.blanco, onAccent: c.rojo, paper: c.rojo };
  }
  if (name.startsWith("negro")) {
    return { art: fill(c.negro) + circuit(w, h, c.rojo, 0.38), paper: c.negro, ink: c.blanco, accent: c.rojo, onAccent: c.blanco };
  }
  if (name.startsWith("gris")) {
    return { art: `${fill("#efedeb")}<path d="M0 ${h * 0.86}C${w * 0.3} ${h * 0.74} ${w * 0.55} ${h * 0.98} ${w} ${h * 0.7}V${h}H0Z" fill="${c.rojo}"/>`, paper: "#efedeb", ink: c.negro, accent: c.rojo, onAccent: c.blanco, wave: true };
  }
  if (name.includes("geométricas")) {
    const s = Math.min(w, h);
    return { art: `${fill(c.blanco)}<path d="M${w - s * 0.34} 0H${w}V${s * 0.34}Z" fill="${c.rojo}"/><path d="M${w - s * 0.14} ${s * 0.34}H${w}V${s * 0.48}Z" fill="${c.negro}"/>`, ink: c.negro, accent: c.rojo, onAccent: c.blanco, paper: c.blanco, corner: s * 0.34 };
  }
  return { art: fill(c.blanco) + circuit(w, h, c.marron, 0.14), paper: c.blanco, ink: c.negro, accent: c.rojo, onAccent: c.blanco };
}

function footer(spec, w, h, band, c, slogan) {
  const y = h - band, base = y + band * 0.62, pad = w * 0.074;
  const left = spec.includes("Desarrollado") ? "Desarrollado por CorAll" : "CorAll";
  pen.font = `600 100px ${FONT}`;
  const size = Math.min(band * 0.34, ((w - pad * 2) / (pen.measureText(`${left}${slogan}`).width + 120)) * 100);
  const text = (value, x, fill, anchor, weight) => `<text x="${x}" y="${base}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${escape(value)}</text>`;
  if (spec.startsWith("mixto")) {
    return `<rect y="${y}" width="${w}" height="${band}" fill="${c.negro}"/><path d="M0 ${y}H${w * 0.4}L${w * 0.35} ${h}H0Z" fill="${c.rojo}"/>${text("CorAll", pad, c.blanco, "start", 600)}${text(slogan, w - pad, c.blanco, "end", 400)}`;
  }
  const [bg, ink] = spec.startsWith("rojo") ? [c.rojo, c.blanco] : spec.startsWith("blanco") ? [c.blanco, c.negro] : [c.negro, c.blanco];
  return `<rect y="${y}" width="${w}" height="${band}" fill="${bg}"/><rect y="${y}" width="${w}" height="${Math.max(2, band * 0.03)}" fill="${bg === c.rojo ? c.blanco : c.rojo}" opacity="${bg === c.rojo ? 0.35 : 1}"/>${text(left, pad, ink, "start", 600)}${text(slogan, w - pad, ink, "end", 400)}`;
}

function wrap(w, h, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="${FONT.replace(/"/g, "'")}">${body}</svg>`;
}

function button(label, x, y, u, theme) {
  const size = u * 0.036;
  pen.font = `600 ${size}px ${FONT}`;
  const width = pen.measureText(label).width + u * 0.08, height = u * 0.082;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${height / 2}" fill="${theme.accent}"/><text x="${x + width / 2}" y="${y + height * 0.64}" font-size="${size}" font-weight="600" fill="${theme.onAccent}" text-anchor="middle">${escape(label)}</text>`;
}

function single(piece, w, h, c, src) {
  const { textos, estilo } = piece;
  const theme = backdrop(estilo.fondo, w, h, c);
  const full = Boolean(src) && estilo.fondo.startsWith("foto"), panel = Boolean(src) && !full;
  const above = panel && h > w * 1.1, beside = panel && !above;
  if (panel) Object.assign(theme, { wave: false, corner: 0 });
  const u = Math.min(w, h), pad = w * 0.074, wide = w > h * 1.4 && !beside;
  const band = u * 0.105, bottom = h - band - u * (theme.wave && !wide ? 0.17 : above ? 0.05 : 0.07);
  const column = beside ? w * 0.58 - pad * 1.3 : wide ? w * 0.47 : w - pad * 2;
  let body = panel ? `<rect width="${w}" height="${h}" fill="${theme.paper}"/>` : theme.art;
  if (src) body += picture(src, w, h, full, c);

  const logo = u * 0.05, right = estilo.logo.includes("derecha") && !theme.corner && !panel;
  const below = estilo.logo.includes("abajo") || above;
  if (!below) body += `<text x="${right ? w - pad : pad}" y="${pad + logo * 0.6}" font-size="${logo}" font-weight="600" fill="${theme.ink}" text-anchor="${right ? "end" : "start"}">CorAll</text>`;

  const top = above ? h * 0.4 + u * 0.045 : below ? pad : pad + logo * 2.1;
  const buttonY = bottom - u * 0.082;
  body += button(textos.cta, pad, buttonY, u, theme);

  // Everything shrinks together until title, fact and every bullet fit above the button.
  const x = wide ? w * 0.6 : pad, span = wide ? w - x - pad : column;
  const limit = wide ? bottom : buttonY - u * 0.05;
  const lead = textos.dato?.match(/^(\d[\d.,]*(?:\s?%)?)\s+(.+)$/);
  let title, blocks, step, y;
  for (let k = 1; k > 0.36; k -= 0.02) {
    title = fit(textos.titulo, { max: u * (wide ? 0.125 : 0.118) * k, min: u * 0.045, weight: 600, width: column - (theme.corner && below ? theme.corner * 0.6 : 0), rows: wide ? 3 : 4, leading: 1.08 });
    // The title gives way first: it is the one with room to spare.
    const kb = Math.min(1, k * 1.45);
    blocks = [];
    // The figure leads when the fact starts with one.
    if (lead) {
      blocks.push([fit(lead[1], { max: u * (wide ? 0.2 : 0.22) * kb, min: u * 0.07, weight: 600, width: span, rows: 1, leading: 0.95 }), theme.accent, u * 0.012]);
      blocks.push([fit(lead[2], { max: u * 0.045 * kb, min: u * 0.032, weight: 400, width: span, rows: 2, leading: 1.3 }), theme.ink, u * 0.05 * kb]);
    } else if (textos.dato) {
      blocks.push([fit(textos.dato, { max: u * 0.052 * kb, min: u * 0.03, weight: 600, width: span, rows: 3, leading: 1.25 }), theme.ink, u * 0.05 * kb]);
    }
    step = u * 0.095 * Math.max(kb, 0.6);
    y = wide ? top : top + title.height + u * 0.065 * k;
    const used = blocks.reduce((sum, [block, , gap]) => sum + block.height + gap, 0) + step * textos.bullets.length;
    if (y + used <= limit && (!wide || top + title.height <= buttonY - u * 0.04)) break;
  }
  body += draw(title, pad, top, theme.ink);
  for (const [block, color, gap] of blocks) { body += draw(block, x, y, color); y += block.height + gap; }
  for (const item of textos.bullets) {
    const block = fit(item, { max: step * 0.46, min: u * 0.024, weight: 400, width: span - u * 0.06, rows: 1, leading: 1 });
    body += `<rect x="${x}" y="${y}" width="${span}" height="${Math.max(1, u * 0.0016)}" fill="${theme.ink}" opacity=".28"/>`;
    body += `<rect x="${x}" y="${y + step * 0.5 - u * 0.009}" width="${u * 0.018}" height="${u * 0.018}" fill="${theme.accent}"/>`;
    body += draw(block, x + u * 0.05, y + step * 0.5 - block.size * 0.5, theme.ink);
    y += step;
  }
  return wrap(w, h, body + footer(estilo.footer, w, h, band, c, textos.eslogan));
}

function slide(piece, index, w, h, c, src) {
  const { titulo, texto } = piece.diapositivas[index];
  const total = piece.diapositivas.length, last = index === total - 1;
  const theme = last ? backdrop("foto", w, h, c) : index === 0 ? backdrop(piece.estilo.fondo, w, h, c) : backdrop("blanco", w, h, c);
  const u = Math.min(w, h), pad = w * 0.074, band = u * 0.105;
  const title = fit(titulo, { max: u * (index === 0 || last ? 0.125 : 0.1), min: u * 0.05, weight: 600, width: w - pad * 2, rows: 4, leading: 1.08 });
  const copy = fit(texto, { max: u * 0.05, min: u * 0.03, weight: 400, width: w - pad * 2, rows: 5, leading: 1.35 });
  const full = src && index === 0 && piece.estilo.fondo.startsWith("foto"), above = src && index === 0 && !full;
  const y = above ? h * 0.4 + u * 0.08 : (h - band - title.height - copy.height - u * 0.05) / 2;
  if (above) {
    return wrap(w, h, `<rect width="${w}" height="${h}" fill="${theme.paper}"/>${picture(src, w, h, false, c)}`
      + draw(title, pad, y, theme.ink) + draw(copy, pad, y + title.height + u * 0.04, theme.ink) + footer(piece.estilo.footer, w, h, band, c, piece.textos.eslogan));
  }
  const body = (full ? picture(src, w, h, true, c) : theme.art)
    + `<text x="${pad}" y="${pad + u * 0.03}" font-size="${u * 0.05}" font-weight="600" fill="${theme.ink}">CorAll</text>`
    + `<text x="${theme.corner ? w - pad - theme.corner : w - pad}" y="${pad + u * 0.03}" font-size="${u * 0.034}" fill="${theme.ink}" text-anchor="end">${index + 1} / ${total}</text>`
    + draw(title, pad, y, theme.ink) + draw(copy, pad, y + title.height + u * 0.05, theme.ink);
  return wrap(w, h, body + footer(last ? "negro" : piece.estilo.footer, w, h, band, c, piece.textos.eslogan));
}

/** One SVG string per image of the piece. */
export function compose(piece, palette, src) {
  const [w, h] = { "4:5": [1080, 1350], "1:1": [1080, 1080], "1.91:1": [1200, 627] }[piece.ratio];
  if (piece.formato === "carrusel") return piece.diapositivas.map((_, i) => slide(piece, i, w, h, palette, src));
  return [single(piece, w, h, palette, src)];
}

export async function toPng(svg) {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d").drawImage(image, 0, 0);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
