const fs = require("fs");
const path = require("path");

const inputFile = process.argv[2] || "ai_assisted_song_translation.tex";
const texPath = path.isAbsolute(inputFile) ? inputFile : path.join(__dirname, inputFile);
const outputBase = path.basename(texPath, path.extname(texPath));
const htmlPath = path.join(path.dirname(texPath), `${outputBase}.html`);
const pdfPath = path.join(path.dirname(texPath), `${outputBase}.pdf`);

const tex = fs.readFileSync(texPath, "utf8");

function first(regex, fallback = "") {
  const match = tex.match(regex);
  return match ? match[1].trim() : fallback;
}

const meta = {
  title: first(/\\title\{([^}]*)\}/),
  subtitle: first(/\\subtitle\{([^}]*)\}/),
  author: first(/\\author\{([^}]*)\}/),
};

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function inlineLatex(value) {
  return escapeHtml(value)
    .replace(/\\textbf\{([^{}]*)\}/g, "<strong>$1</strong>")
    .replace(/\\textit\{([^{}]*)\}/g, "<em>$1</em>")
    .replace(/\$\\rightarrow\$/g, "&rarr;")
    .replace(/---/g, "&mdash;")
    .replace(/--/g, "&ndash;");
}

function parseList(lines, index, type) {
  const close = type === "ol" ? "\\end{enumerate}" : "\\end{itemize}";
  const items = [];
  let i = index + 1;
  while (i < lines.length && !lines[i].includes(close)) {
    const line = lines[i].trim();
    if (line.startsWith("\\item")) {
      items.push(inlineLatex(line.replace(/^\\item\s*/, "")));
    }
    i += 1;
  }
  return { html: `<${type}>${items.map((item) => `<li>${item}</li>`).join("")}</${type}>`, next: i };
}

function renderBody(body) {
  const lines = body.split(/\r?\n/);
  const out = [];
  let textSize = "large";
  let inVerbatim = false;
  const verbatim = [];

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.trim();
    if (line === "\\begin{verbatim}") {
      inVerbatim = true;
      verbatim.length = 0;
      continue;
    }
    if (line === "\\end{verbatim}") {
      inVerbatim = false;
      out.push(`<pre class="code-block">${escapeHtml(verbatim.join("\n"))}</pre>`);
      continue;
    }
    if (inVerbatim) {
      verbatim.push(raw);
      continue;
    }
    if (!line || line === "\\titlepage") continue;
    if (line === "\\Large") {
      textSize = "large";
      continue;
    }
    if (line === "\\Huge") {
      textSize = "huge";
      continue;
    }
    if (line === "\\small") {
      textSize = "small";
      continue;
    }
    if (line.startsWith("\\vspace")) {
      out.push('<div class="spacer"></div>');
      continue;
    }
    if (line === "\\begin{center}" || line === "\\end{center}") continue;
    if (line.startsWith("\\begin{itemize}")) {
      const parsed = parseList(lines, i, "ul");
      out.push(parsed.html);
      i = parsed.next;
      continue;
    }
    if (line.startsWith("\\begin{enumerate}")) {
      const parsed = parseList(lines, i, "ol");
      out.push(parsed.html);
      i = parsed.next;
      continue;
    }
    if (line.startsWith("\\begin{block}")) {
      const title = firstFrom(line, /\\begin\{block\}\{([^}]*)\}/);
      out.push(`<div class="block"><div class="block-title">${inlineLatex(title)}</div>`);
      continue;
    }
    if (line === "\\end{block}") {
      out.push("</div>");
      continue;
    }
    out.push(`<p class="${textSize}">${inlineLatex(line)}</p>`);
  }

  return out.join("\n");
}

function firstFrom(value, regex, fallback = "") {
  const match = value.match(regex);
  return match ? match[1].trim() : fallback;
}

const frames = [];
const frameRegex = /\\begin\{frame\}(?:\[[^\]]*\])?(?:\{([^}]*)\})?([\s\S]*?)\\end\{frame\}/g;
let match;
while ((match = frameRegex.exec(tex)) !== null) {
  const title = match[1] ? match[1].trim() : "";
  const body = match[2];
  if (body.includes("\\titlepage")) {
    frames.push(`
      <section class="slide title-slide">
        <div>
          <h1>${inlineLatex(meta.title)}</h1>
          <h2>${inlineLatex(meta.subtitle)}</h2>
          <p class="author">${inlineLatex(meta.author)}</p>
        </div>
      </section>`);
  } else {
    frames.push(`
      <section class="slide">
        <header>${inlineLatex(title)}</header>
        <main>${renderBody(body)}</main>
      </section>`);
  }
}

const slidesHtml = frames.map((frame, index) => {
  const current = index + 1;
  const total = frames.length;
  const progress = ((current / total) * 100).toFixed(4);
  const footer = `
        <footer class="slide-footer">
          <span class="slide-number">${current} / ${total}</span>
          <span class="progress-track"><span class="progress-bar" style="width: ${progress}%"></span></span>
        </footer>`;
  return frame.replace("\n      </section>", `${footer}\n      </section>`);
});

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(meta.title)}</title>
<style>
@page { size: 16in 9in; margin: 0; }
* { box-sizing: border-box; }
body {
  margin: 0;
  background: #f3f5f8;
  color: #18233a;
  font-family: "Segoe UI", Arial, sans-serif;
}
.slide {
  width: 16in;
  height: 9in;
  page-break-after: always;
  background: white;
  position: relative;
  overflow: hidden;
  padding: 0.55in 0.72in 0.62in;
}
.slide::before {
  content: "";
  position: absolute;
  inset: 0 0 auto 0;
  height: 0.16in;
  background: #214f9a;
}
.slide::after {
  display: none;
}
.slide-footer {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 0.34in;
}
.slide-number {
  position: absolute;
  right: 0.72in;
  bottom: 0.14in;
  color: #111111;
  font-size: 10pt;
}
.progress-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 0.08in;
  background: #d7deec;
}
.progress-bar {
  display: block;
  height: 100%;
  background: #214f9a;
}
header {
  color: #214f9a;
  font-size: 34pt;
  font-weight: 650;
  border-bottom: 2px solid #d7deec;
  padding-bottom: 0.14in;
  margin-bottom: 0.28in;
}
main {
  font-size: 25pt;
  line-height: 1.24;
}
p { margin: 0 0 0.22in; }
p.small { font-size: 18pt; line-height: 1.18; }
p.huge { font-size: 54pt; line-height: 1.05; font-weight: 650; }
ul, ol {
  margin: 0.12in 0 0.12in 0.5in;
  padding: 0;
}
li {
  margin: 0.12in 0;
  padding-left: 0.12in;
}
.spacer { height: 0.18in; }
.block {
  border: 1px solid #b9c6dc;
  border-radius: 8px;
  overflow: hidden;
  margin-top: 0.08in;
}
.block-title {
  background: #214f9a;
  color: white;
  font-weight: 650;
  padding: 0.1in 0.18in;
  font-size: 18pt;
}
.block p,
.block li {
  font-size: 16pt;
  line-height: 1.18;
}
.block p { padding: 0 0.18in; }
.block p:first-of-type { padding-top: 0.16in; }
.block ul { margin: 0.08in 0 0.16in 0.54in; }
.code-block {
  margin: 0;
  padding: 0.16in 0.2in;
  border: 1px solid #b9c6dc;
  border-radius: 8px;
  background: #f7f9fc;
  color: #111111;
  font-family: Consolas, "Courier New", monospace;
  font-size: 12.2pt;
  line-height: 1.16;
  white-space: pre-wrap;
}
.title-slide {
  display: grid;
  place-items: center;
  text-align: center;
  background: white;
}
.title-slide::before,
.title-slide::after { display: none; }
h1 {
  margin: 0 0 0.22in;
  font-size: 48pt;
  color: #111111;
  text-shadow: none;
}
h2 {
  margin: 0 0 0.42in;
  font-size: 28pt;
  color: #111111;
  font-weight: 500;
}
.author {
  font-size: 22pt;
  color: #111111;
}
</style>
</head>
<body>
${slidesHtml.join("\n")}
</body>
</html>`;

fs.writeFileSync(htmlPath, html, "utf8");
console.log(`Wrote ${htmlPath}`);

function cleanText(value) {
  return value
    .replace(/\\textbf\{([^{}]*)\}/g, "$1")
    .replace(/\\textit\{([^{}]*)\}/g, "$1")
    .replace(/\$\\rightarrow\$/g, "->")
    .replace(/---/g, "-")
    .replace(/--/g, "-")
    .replace(/[{}]/g, "")
    .trim();
}

function frameRows(body) {
  const lines = body.split(/\r?\n/);
  const rows = [];
  let size = "large";
  let listMode = null;
  let number = 1;
  let inBlock = false;
  let inVerbatim = false;

  for (const raw of lines) {
    let line = raw.trim();
    if (line === "\\begin{verbatim}") {
      inVerbatim = true;
      rows.push({ kind: "codeStart" });
      continue;
    }
    if (line === "\\end{verbatim}") {
      inVerbatim = false;
      rows.push({ kind: "codeEnd" });
      continue;
    }
    if (inVerbatim) {
      rows.push({ kind: "code", text: raw });
      continue;
    }
    if (!line || line === "\\titlepage") continue;
    if (line === "\\Large") {
      size = "large";
      continue;
    }
    if (line === "\\Huge") {
      size = "huge";
      continue;
    }
    if (line === "\\small") {
      size = "small";
      continue;
    }
    if (line.startsWith("\\vspace")) {
      rows.push({ kind: "space", size });
      continue;
    }
    if (line === "\\begin{center}" || line === "\\end{center}") continue;
    if (line === "\\begin{itemize}") {
      listMode = "itemize";
      continue;
    }
    if (line === "\\end{itemize}") {
      listMode = null;
      continue;
    }
    if (line === "\\begin{enumerate}") {
      listMode = "enumerate";
      number = 1;
      continue;
    }
    if (line === "\\end{enumerate}") {
      listMode = null;
      continue;
    }
    if (line.startsWith("\\begin{block}")) {
      rows.push({ kind: "blockTitle", text: cleanText(firstFrom(line, /\\begin\{block\}\{([^}]*)\}/)), size: "small" });
      inBlock = true;
      size = "small";
      continue;
    }
    if (line === "\\end{block}") {
      inBlock = false;
      continue;
    }
    if (line.startsWith("\\item")) {
      const prefix = listMode === "enumerate" ? `${number++}. ` : "- ";
      rows.push({ kind: "item", text: prefix + cleanText(line.replace(/^\\item\s*/, "")), size });
      continue;
    }
    rows.push({ kind: inBlock ? "block" : "text", text: cleanText(line), size });
  }

  return rows;
}

const pdfFrames = [];
frameRegex.lastIndex = 0;
while ((match = frameRegex.exec(tex)) !== null) {
  const title = match[1] ? match[1].trim() : "";
  const body = match[2];
  pdfFrames.push(body.includes("\\titlepage")
    ? { titlePage: true, ...meta }
    : { title: cleanText(title), rows: frameRows(body) });
}

function pdfEscape(value) {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapText(value, maxChars) {
  const words = value.split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current + " " + word).length <= maxChars) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function textCommand(text, x, y, size, font = "F1", color = "0.09 0.14 0.23") {
  return `BT ${color} rg /${font} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${pdfEscape(text)}) Tj ET\n`;
}

function rectCommand(x, y, w, h, color) {
  return `q ${color} rg ${x} ${y} ${w} ${h} re f Q\n`;
}

function renderFooter(out, current, total) {
  const progressWidth = 960 * (current / total);
  out.push(rectCommand(0, 0, 960, 5, "0.84 0.87 0.93"));
  out.push(rectCommand(0, 0, Number(progressWidth.toFixed(1)), 5, "0.13 0.31 0.60"));
  out.push(textCommand(`${current} / ${total}`, 886, 16, 9, "F1", "0.07 0.07 0.07"));
}

function renderPdfPage(frame, current, total) {
  const out = [];
  out.push(rectCommand(0, 0, 960, 540, "1 1 1"));

  if (frame.titlePage) {
    out.push(textCommand(frame.title, 130, 310, 34, "F2", "0.07 0.07 0.07"));
    out.push(textCommand(frame.subtitle, 170, 265, 20, "F1", "0.07 0.07 0.07"));
    out.push(textCommand(frame.author, 390, 210, 16, "F1", "0.07 0.07 0.07"));
    renderFooter(out, current, total);
    return out.join("");
  }

  out.push(rectCommand(0, 530, 960, 10, "0.13 0.31 0.60"));
  out.push(textCommand(frame.title, 44, 488, 25, "F2", "0.13 0.31 0.60"));
  out.push("q 0.84 0.87 0.93 RG 44 470 m 916 470 l S Q\n");

  let y = 434;
  for (const row of frame.rows) {
    if (row.kind === "space") {
      y -= 14;
      continue;
    }
    if (row.kind === "codeStart") {
      out.push(rectCommand(54, 36, 852, 408, "0.97 0.98 0.99"));
      out.push("q 0.73 0.78 0.86 RG 54 36 852 408 re S Q\n");
      y = 421;
      continue;
    }
    if (row.kind === "codeEnd") {
      y -= 4;
      continue;
    }
    if (row.kind === "code") {
      const wrapped = wrapText(row.text || " ", 115);
      wrapped.forEach((line) => {
        out.push(textCommand(line, 68, y, 8.8, "F3", "0.07 0.07 0.07"));
        y -= 10.4;
      });
      continue;
    }
    if (row.kind === "blockTitle") {
      out.push(rectCommand(58, y - 5, 280, 26, "0.13 0.31 0.60"));
      out.push(textCommand(row.text, 70, y + 2, 13, "F2", "1 1 1"));
      y -= 32;
      continue;
    }
    const fontSize = row.size === "huge" ? 39 : row.size === "small" ? 13 : 22;
    const indent = row.kind === "item" ? 32 : 0;
    const maxChars = row.size === "small" ? 98 : row.size === "huge" ? 24 : 84;
    const wrapped = wrapText(row.text, maxChars - Math.floor(indent / 10));
    wrapped.forEach((line, idx) => {
      const x = 58 + (idx === 0 ? indent : indent + 18);
      out.push(textCommand(line, x, y, fontSize, "F1"));
      y -= fontSize * 1.25;
    });
    y -= row.size === "small" ? 3 : 5;
  }
  renderFooter(out, current, total);
  return out.join("");
}

function buildPdf(pages) {
  const objects = [];
  const add = (body) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = add("<< /Type /Catalog /Pages 2 0 R >>");
  const pagesId = add("");
  const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const boldFontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const monoFontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");
  const pageIds = [];

  for (const [index, page] of pages.entries()) {
    const stream = renderPdfPage(page, index + 1, pages.length);
    const contentId = add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}endstream`);
    const pageId = add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 960 540] /Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldFontId} 0 R /F3 ${monoFontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  }

  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  objects[catalogId - 1] = "<< /Type /Catalog /Pages 2 0 R >>";

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((body, idx) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

fs.writeFileSync(pdfPath, buildPdf(pdfFrames));
console.log(`Wrote ${pdfPath}`);
