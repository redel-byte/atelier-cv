import type {
  Entry,
  Field,
  FieldStyle,
  ResumeDocument,
  Section,
} from "./schema";

/** Escape data once, character by character. Never accept rich HTML or TeX as content. */
export function latexEscape(value: string): string {
  const replacements: Record<string, string> = {
    "\\": "\\textbackslash{}",
    "{": "\\{",
    "}": "\\}",
    "%": "\\%",
    $: "\\$",
    "&": "\\&",
    _: "\\_",
    "#": "\\#",
    "^": "\\textasciicircum{}",
    "~": "\\textasciitilde{}",
    "²": "\\textsuperscript{2}",
    "³": "\\textsuperscript{3}",
    "–": "--",
    "—": "---",
    "\u00a0": "~",
    "‘": "`",
    "’": "'",
    "“": "``",
    "”": "''",
    "•": "\\textbullet{}",
    "→": "\\textrightarrow{}",
    "≤": "$\\leq$",
    "≥": "$\\geq$",
    "×": "$\\times$",
    "€": "\\texteuro{}",
    "\r": "",
    "\n": "\\\\ ",
  };
  return Array.from(value.normalize("NFC"))
    .map((char) => replacements[char] ?? char)
    .join("");
}

export function safeUrl(value?: string): string | undefined {
  if (!value || value.length > 2000 || /[\s\u0000-\u001f\\{}]/u.test(value))
    return undefined;
  try {
    const url = new URL(value);
    if (!["https:", "http:", "mailto:", "tel:"].includes(url.protocol))
      return undefined;
    if (
      ["http:", "https:"].includes(url.protocol) &&
      (!url.hostname || url.username || url.password)
    )
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

const n = (value: number) => Number(value.toFixed(4)).toString();
function renderStyle(style?: FieldStyle): string {
  if (!style) return "";
  return [
    style.fontSizePt !== undefined
      ? `\\fontsize{${n(style.fontSizePt)}}{${n(style.fontSizePt * 1.2 * (style.lineHeight ?? 1))}}\\selectfont`
      : "",
    style.bold !== undefined ? (style.bold ? "\\bfseries" : "\\mdseries") : "",
    style.italic !== undefined
      ? style.italic
        ? "\\itshape"
        : "\\upshape"
      : "",
    style.color ? `\\color[HTML]{${style.color.slice(1)}}` : "",
  ].join("");
}

function field(field?: Field, defaults = "", alignWidth?: string): string {
  if (!field) return "";
  let text = latexEscape(field.text);
  const url = safeUrl(field.url);
  if (url) text = `\\href{${latexEscape(url)}}{${text}}`;
  const style = renderStyle(field.style);
  const styled = defaults || style ? `{${defaults}${style} ${text}}` : text;
  const align = field.style?.align;
  if (alignWidth && align) {
    const command =
      align === "center"
        ? "\\centering"
        : align === "right"
          ? "\\raggedleft"
          : align === "left"
            ? "\\raggedright"
            : "";
    return `\\parbox[t]{${alignWidth}}{${command} ${styled}}`;
  }
  return styled;
}

function paragraph(fieldValue?: Field, defaults = ""): string {
  if (!fieldValue) return "";
  const align = fieldValue.style?.align;
  const lineHeight = fieldValue.style?.lineHeight;
  const command =
    align === "center"
      ? "\\centering"
      : align === "right"
        ? "\\raggedleft"
        : align === "left"
          ? "\\raggedright"
          : "";
  if (command || lineHeight !== undefined)
    return `{${command}${lineHeight ? `\\linespread{${n(lineHeight)}}\\selectfont` : ""} ${field(fieldValue, defaults)}\\par}`;
  return field(fieldValue, defaults);
}

function entry(value: Entry, doc: ResumeDocument): string {
  const spacing = n(doc.theme.entrySpacing);
  const bullets = value.bullets?.length
    ? "\n\\begin{itemize}\n" +
      value.bullets.map((b) => `\\item ${paragraph(b)}`).join("\n") +
      "\n\\end{itemize}"
    : "";
  switch (value.kind) {
    case "skill":
      return `${field(value.title, "\\bfseries", value.title?.style?.align ? "\\linewidth" : undefined)} & ${paragraph(value.body)} \\\\`;
    case "education":
      return `${field(value.title, "\\bfseries", "0.78\\linewidth")} \\hfill ${field(value.date, "", "0.2\\linewidth")}\\\\\n${value.subtitle ? field(value.subtitle, "", "\\linewidth") + "\\\\\n" : ""}${paragraph(value.body)}${bullets}\\par`;
    case "project":
      return `\\project{${field(value.title, "", "0.78\\linewidth")}}{${field(value.date, "", "0.2\\linewidth")}}{${field(value.subtitle, "\\bfseries", "\\linewidth")}}{${paragraph(value.body)}${bullets}}`;
    case "experience":
      return `${field(value.title, "\\bfseries", "0.78\\linewidth")}\\hfill${field(value.date, "\\itshape", "0.2\\linewidth")}\\\\[-1pt]\n{\\small\\itshape ${field(value.subtitle, "\\bfseries", "\\linewidth")}}\\\\[-1pt]\n${paragraph(value.body)}${bullets}`;
    case "languages": {
      const languageField = value.body
        ? {
            ...value.body,
            text: value.body.text.replace(/\s*\|\s*/g, "\u0001"),
          }
        : undefined;
      return (
        paragraph(languageField).replace(/\u0001/g, " \\quad\\textbar\\quad ") +
        "\\par"
      );
    }
    default:
      return `${value.title ? field(value.title, "\\bfseries") + "\\\\\n" : ""}${paragraph(value.body)}${bullets}\\par`;
  }
}

function section(value: Section, doc: ResumeDocument): string {
  const heading = `\\section*{${field(value.title, "", "\\linewidth")}}`;
  const firstColumn = value.entries.some((e) => e.title?.style?.align)
    ? "p{0.23\\linewidth}"
    : "l";
  const body =
    value.entries.length && value.entries.every((e) => e.kind === "skill")
      ? `{\\small\n\\begin{tabularx}{\\linewidth}{@{}>{\\bfseries}${firstColumn} X@{}}\n${value.entries.map((e) => entry(e, doc)).join("\n")}\n\\end{tabularx}\n}`
      : value.entries
          .map(
            (e, index) =>
              entry(e, doc) +
              (e.kind === "education" && index < value.entries.length - 1
                ? `\\vspace{${doc.theme.entrySpacing === 3.85 ? "0.45em" : n(doc.theme.entrySpacing) + "pt"}}`
                : ""),
          )
          .join("\n\n");
  return `${value.pageBreakBefore && doc.layout.mode === "structured" ? "\\newpage\n" : ""}${renderStyle(value.style) ? "{" + renderStyle(value.style) : ""}${heading}\n${body}${renderStyle(value.style) ? "\\par}" : ""}`;
}

function header(doc: ResumeDocument): string {
  const h = doc.header;
  const contacts: string[] = [];
  for (let i = 0; i < h.contacts.length; i += 2)
    contacts.push(
      h.contacts
        .slice(i, i + 2)
        .map((c) => field(c))
        .join(" \\quad\\textbar\\quad "),
    );
  const left = `\\vspace{0pt}\\raggedright\n{\\Huge\\bfseries ${field(h.name, "", "\\linewidth")}}\\\\[3pt]\n{\\large\\color{accent} ${field(h.headline, "", "\\linewidth")}}\\\\[6pt]\n\\small\n${contacts.join("\\\\\n")}`;
  if (!h.photoVisible) return `{${left}\\par}`;
  const photo =
    h.photoAssetId && doc.assets.some((a) => a.id === h.photoAssetId)
      ? `\\includegraphics[width=${n(h.photoSizeMm)}mm,height=${n(h.photoSizeMm)}mm,keepaspectratio]{photo.png}`
      : `\\fbox{\\parbox[c][${n(h.photoSizeMm - 2)}mm][c]{${n(h.photoSizeMm - 2)}mm}{\\centering\\scriptsize Photo}}`;
  return `\\noindent\n\\begin{minipage}[t]{0.72\\textwidth}\n${left}\n\\end{minipage}\\hfill\n\\begin{minipage}[t]{0.23\\textwidth}\n\\vspace{0pt}\\raggedleft\n${photo}\n\\end{minipage}`;
}

/** Only this generator creates executable source. User content is always escaped data. */
export function generateLatex(doc: ResumeDocument): string {
  const t = doc.theme;
  const margins = doc.page.marginsMm;
  const free = doc.layout.mode === "freeform";
  const font =
    t.fontFamily === "Helvetica"
      ? "\\usepackage{helvet}\n\\renewcommand{\\familydefault}{\\sfdefault}"
      : t.fontFamily === "Times"
        ? "\\usepackage{mathptmx}"
        : "";
  const classSize =
    t.fontSizePt === 10 || t.fontSizePt === 12 ? t.fontSizePt : 11;
  const fontOverride =
    t.fontSizePt === classSize && t.lineHeight === 1
      ? ""
      : `\\fontsize{${n(t.fontSizePt)}}{${n(t.fontSizePt * 1.2 * t.lineHeight)}}\\selectfont\n`;
  const before =
    t.sectionSpacing === 7.15 ? "0.65em" : `${n(t.sectionSpacing)}pt`;
  const after = t.sectionAfter === 3.3 ? "0.3em" : `${n(t.sectionAfter)}pt`;
  const headingFont =
    t.headingSizePt === 13.2
      ? "\\large"
      : `\\fontsize{${n(t.headingSizePt)}}{${n(t.headingSizePt * 1.2)}}\\selectfont`;
  const style = doc.templateId === "minimal" ? "" : "[\\titlerule]";
  const visible = doc.sections.filter((s) => s.visible);
  let body =
    header(doc) + "\n\n" + visible.map((s) => section(s, doc)).join("\n\n");
  if (free) {
    const blocks = [
      { id: doc.header.id, source: header(doc) },
      ...visible.map((s) => ({ id: s.id, source: section(s, doc) })),
    ];
    body =
      blocks
        .map((block, index) => {
          const node = doc.layout.nodes.find((n) => n.id === block.id);
          const x = node?.xMm ?? margins.left;
          const y = node?.yMm ?? (index ? 38 + (index - 1) * 34 : margins.top);
          const width = Math.min(
            node?.widthMm ?? 210 - margins.left - margins.right,
            (doc.page.format === "A4" ? 210 : 215.9) - x,
          );
          return `\\begin{textblock*}{${n(width)}mm}(${n(x)}mm,${n(y)}mm)\n${block.source}\n\\end{textblock*}`;
        })
        .join("\n\n") + "\n\\mbox{}";
  }
  return `\\documentclass[${classSize}pt,${doc.page.format === "A4" ? "a4paper" : "letterpaper"}]{article}
% Generated by Atelier CV. Edit the JSON document for semantic round-trip editing.
\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage{lmodern}
${font}
\\usepackage[left=${n(margins.left)}mm,right=${n(margins.right)}mm,top=${n(margins.top)}mm,bottom=${n(margins.bottom)}mm]{geometry}
\\usepackage{tabularx}
\\usepackage{graphicx}
\\usepackage{xcolor}
\\usepackage{titlesec}
\\usepackage[hidelinks]{hyperref}
${free ? "\\usepackage[absolute,overlay]{textpos}\n\\textblockorigin{0mm}{0mm}" : ""}
\\definecolor{accent}{HTML}{${t.accent.slice(1)}}
\\hypersetup{pdftitle={${latexEscape(doc.metadata.title)}},pdfauthor={${latexEscape(doc.header.name.text)}}}
\\pagestyle{empty}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0pt}
\\titleformat{\\section}{${headingFont}\\bfseries\\color{accent}}{}{0pt}{}${style}
\\titlespacing*{\\section}{0pt}{${before}}{${after}}
\\newcommand{\\project}[4]{%
  \\textbf{#1}\\hfill\\textit{#2}\\\\[-1pt]
  {\\small\\textit{#3}}\\\\[-1pt]
  #4\\par\\vspace{${t.entrySpacing === 3.85 ? "0.35em" : n(t.entrySpacing) + "pt"}}
}
\\begin{document}
${fontOverride}${body}
\\end{document}
`;
}
