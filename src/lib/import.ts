import {
  ResumeDocumentSchema,
  newField,
  uid,
  allFields,
  type ResumeDocument,
  type Field,
  type Section,
  type Entry,
} from "./schema";

export type PdfWord = {
  text: string;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  fontname?: string;
  size?: number;
};
export type PdfLine = {
  text: string;
  bbox: [number, number, number, number];
  font: string;
  size: number;
  color?: string | number[];
  page: number;
  confidence: number;
  words?: PdfWord[];
};
export type PdfLink = {
  uri?: string;
  url?: string;
  x0?: number;
  top?: number;
  x1?: number;
  bottom?: number;
  bbox?: number[];
};
export type ExtractedPdf = {
  pages: {
    width: number;
    height: number;
    lines: PdfLine[];
    links: PdfLink[];
    images: unknown[];
  }[];
  warnings: string[];
  scanned: boolean;
};

const sectionNames: [RegExp, Section["type"]][] = [
  [
    /^(profil|profile|summary|professional summary|about me|à propos|objective|résumé)$/i,
    "summary",
  ],
  [
    /^(compétences techniques|technical skills|skills|core competencies|technologies|expertise)$/i,
    "skills",
  ],
  [
    /^(expérience professionnelle|professional experience|work experience|experience|employment|career history)$/i,
    "experience",
  ],
  [
    /^(projets réalisés|projets|projects|selected projects|personal projects)$/i,
    "projects",
  ],
  [
    /^(formation|formations|education|academic background|education and training)$/i,
    "education",
  ],
  [
    /^(compétences transversales|soft skills|personal skills|interests)$/i,
    "soft-skills",
  ],
  [/^(langues|languages|language skills)$/i, "languages"],
  [/^(certifications?|certificates|licences)$/i, "certificates"],
  [/^(volunteering|volunteer experience|bénévolat)$/i, "volunteering"],
  [/^(references|références)$/i, "references"],
];
const clean = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
function pdfColor(value: PdfLine["color"]): string | undefined {
  if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) return value;
  if (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((v) => v >= 0 && v <= 1)
  ) {
    // White-on-dark source headers need a dark-paper fallback in this template.
    if (value[0] * 0.2126 + value[1] * 0.7152 + value[2] * 0.0722 > 0.85)
      return undefined;
    return (
      "#" +
      value
        .map((v) =>
          Math.round(v * 255)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  }
  return undefined;
}
const dateRe =
  /(?:\b(?:19|20)\d{2}(?:\s*[–—-]\s*(?:(?:19|20)\d{2}|present|current|aujourd.hui))?|\b(?:jan(?:uary|vier)?|feb(?:ruary)?|février|mar(?:ch|s)?|apr(?:il)?|avril|mai|may|juin|june|juil(?:let)?|july|aug(?:ust)?|août|sep(?:tember|tembre)?|oct(?:ober|obre)?|nov(?:ember|embre)?|déc(?:embre)?|dec(?:ember)?)\b.{0,35}(?:19|20)\d{2}|en cours|present|current)$/i;

function sourceField(lines: PdfLine[], text?: string, preserve = false): Field {
  const first = lines[0];
  const value = newField(
    clean(
      text ??
        lines
          .map((l) => l.text)
          .join(" ")
          .replace(/-\s+(?=[a-zà-ÿ])/g, "-"),
    ),
  );
  if (first) {
    value.provenance = {
      page: first.page,
      bbox: [
        Math.min(...lines.map((l) => l.bbox[0])),
        Math.min(...lines.map((l) => l.bbox[1])),
        Math.max(...lines.map((l) => l.bbox[2])),
        Math.max(...lines.map((l) => l.bbox[3])),
      ],
      confidence: Math.min(...lines.map((l) => l.confidence ?? 0.85)),
      font: first.font,
      size: first.size,
    };
    if (preserve) {
      value.style = { fontSizePt: Math.max(6, Math.min(48, first.size)) };
      if (/bold|bx|demi/i.test(first.font)) value.style.bold = true;
      if (/italic|oblique|slant/i.test(first.font)) value.style.italic = true;
      const color = pdfColor(first.color);
      if (color) value.style.color = color;
    }
  }
  return value;
}

function headingType(text: string) {
  const s = clean(text)
    .replace(/[:：]$/, "")
    .trim();
  return sectionNames.find(([re]) => re.test(s))?.[1];
}
function splitColumnLines(
  input: PdfLine[],
  width: number,
  height: number,
): { lines: PdfLine[]; columns: boolean } {
  const threshold = Math.max(
    height * 0.12,
    Math.min(...input.map((l) => l.bbox[1])) + 65,
  );
  const words = input
    .filter((l) => l.bbox[1] > threshold)
    .flatMap((l) => l.words ?? []);
  if (words.length < 25) return { lines: input, columns: false };
  // Look for an actual vertical whitespace gutter in body glyphs. A fixed x-start
  // heuristic mistakes the starter's skill table and right-aligned dates for columns.
  const clear: { x: number; clear: boolean }[] = [];
  for (let x = width * 0.2; x < width * 0.66; x += 2) {
    const count = words.filter((w) => w.x0 < x && w.x1 > x).length;
    clear.push({ x, clear: count === 0 });
  }
  let best: { start: number; end: number } | undefined;
  let start: number | undefined;
  for (const cell of [...clear, { x: width * 0.66, clear: false }]) {
    if (cell.clear) {
      start ??= cell.x;
      continue;
    }
    if (start !== undefined) {
      const end = cell.x;
      if (end - start >= 22 && (!best || end - start > best.end - best.start))
        best = { start, end };
      start = undefined;
    }
  }
  if (!best) return { lines: input, columns: false };
  const split = (best.start + best.end) / 2;
  if (
    words.filter((w) => w.x1 < split).length < 12 ||
    words.filter((w) => w.x0 > split).length < 20
  )
    return { lines: input, columns: false };
  const make = (line: PdfLine, part: PdfWord[]): PdfLine => {
    const dominant = [...part].sort((a, b) => (b.size ?? 0) - (a.size ?? 0))[0];
    return {
      ...line,
      text: part.map((w) => w.text).join(" "),
      words: part,
      bbox: [
        Math.min(...part.map((w) => w.x0)),
        Math.min(...part.map((w) => w.top)),
        Math.max(...part.map((w) => w.x1)),
        Math.max(...part.map((w) => w.bottom)),
      ],
      font: dominant.fontname ?? line.font,
      size: dominant.size ?? line.size,
      confidence: Math.min(line.confidence, 0.82),
    };
  };
  const above = input.filter((l) => l.bbox[1] <= threshold);
  const left: PdfLine[] = [],
    right: PdfLine[] = [];
  for (const line of input.filter((l) => l.bbox[1] > threshold)) {
    if (line.words?.length) {
      const l = line.words.filter((w) => (w.x0 + w.x1) / 2 < split),
        r = line.words.filter((w) => (w.x0 + w.x1) / 2 >= split);
      if (l.length) left.push(make(line, l));
      if (r.length) right.push(make(line, r));
    } else (line.bbox[0] < split ? left : right).push(line);
  }
  return {
    lines: [
      ...above.sort((a, b) => a.bbox[1] - b.bbox[1]),
      ...left.sort((a, b) => a.bbox[1] - b.bbox[1]),
      ...right.sort((a, b) => a.bbox[1] - b.bbox[1]),
    ],
    columns: true,
  };
}
function looksDate(text: string) {
  return dateRe.test(clean(text));
}
function splitDate(line: PdfLine): [string, string] {
  const s = clean(line.text);
  const m = s.match(dateRe);
  if (m && m.index !== undefined && m.index > 5)
    return [s.slice(0, m.index).trim(), m[0].trim()];
  return [s, ""];
}
function appendBody(entry: Entry, line: PdfLine, preserve: boolean) {
  if (!entry.body) entry.body = sourceField([line], undefined, preserve);
  else {
    entry.body.text = clean(
      entry.body.text +
        (/-$/.test(entry.body.text) && /^[a-zà-ÿ]/.test(line.text) ? "" : " ") +
        line.text,
    );
    if (entry.body.provenance && entry.body.provenance.page === line.page) {
      const b = entry.body.provenance.bbox;
      entry.body.provenance.bbox = [
        Math.min(b[0], line.bbox[0]),
        Math.min(b[1], line.bbox[1]),
        Math.max(b[2], line.bbox[2]),
        Math.max(b[3], line.bbox[3]),
      ];
    }
  }
}

function buildEntries(section: Section, lines: PdfLine[], preserve: boolean) {
  if (
    ["summary", "soft-skills", "languages", "custom", "references"].includes(
      section.type,
    )
  ) {
    // Preserve separate paragraphs, bullets and source-page boundaries.
    let group: PdfLine[] = [];
    const flush = () => {
      if (group.length) {
        section.entries.push({
          id: uid(),
          kind: section.type === "languages" ? "languages" : "paragraph",
          body: sourceField(group, undefined, preserve),
        });
        group = [];
      }
    };
    for (const line of lines) {
      const prev = group.at(-1);
      if (
        prev &&
        (line.page !== prev.page ||
          line.bbox[1] - prev.bbox[3] > Math.max(8, line.size * 0.9))
      )
        flush();
      group.push(line);
    }
    flush();
    return;
  }
  if (section.type === "skills") {
    const labels = [
      "Deep learning et vision",
      "Infrastructure et CI/CD",
      "Outils d’IA générative",
      "Outils d'IA générative",
      "MLOps et déploiement",
      "Applications et outils",
      "Analyse de données",
      "Bases de données",
      "NLP, LLM et RAG",
      "Machine learning",
      "Web full stack",
      "Langages",
      "Languages",
      "Frameworks",
      "Databases",
      "Tools",
      "Cloud",
      "Programming languages",
      "Technical skills",
      "Development",
      "Data science",
    ];
    for (const line of lines) {
      let left = "",
        right = "";
      const colon = line.text.indexOf(":");
      const label = labels
        .sort((a, b) => b.length - a.length)
        .find((l) =>
          clean(line.text)
            .toLocaleLowerCase()
            .startsWith(l.toLocaleLowerCase() + " "),
        );
      if (label) {
        left = clean(line.text).slice(0, label.length);
        right = clean(line.text).slice(label.length).trim();
      } else if (colon > 1 && colon < 60) {
        left = clean(line.text.slice(0, colon));
        right = clean(line.text.slice(colon + 1));
      } else if (line.words?.length) {
        const firstPlain = line.words.findIndex(
          (w) => !/bold|bx|demi/i.test(w.fontname ?? ""),
        );
        if (firstPlain > 0) {
          left = line.words
            .slice(0, firstPlain)
            .map((w) => w.text)
            .join(" ");
          right = line.words
            .slice(firstPlain)
            .map((w) => w.text)
            .join(" ");
        }
      }
      if (left && right)
        section.entries.push({
          id: uid(),
          kind: "skill",
          title: sourceField([line], left, preserve),
          body: sourceField([line], right, preserve),
        });
      else if (
        /bold|bx|demi/i.test(line.font) &&
        line.text.length < 50 &&
        !/[,;]/.test(line.text)
      )
        section.entries.push({
          id: uid(),
          kind: "skill",
          title: sourceField([line], undefined, preserve),
        });
      else if (section.entries.length) {
        const last = section.entries.at(-1)!;
        appendBody(last, line, preserve);
        if (last.body?.provenance)
          last.body.provenance.confidence = Math.min(
            last.body.provenance.confidence,
            0.7,
          );
      } else
        section.entries.push({
          id: uid(),
          kind: "skill",
          title: newField("Skills"),
          body: sourceField([line], undefined, preserve),
        });
    }
    return;
  }
  let current: Entry | undefined;
  for (const line of lines) {
    const bold = /bold|bx|demi/i.test(line.font);
    const isBullet = /^[•●▪◦–-]\s/.test(line.text);
    const last = current?.body?.provenance;
    const newTitle =
      !isBullet &&
      (!current ||
        (bold && (!current.title || current.body || current.subtitle)) ||
        (section.type === "education" &&
          looksDate(line.text) &&
          last &&
          line.bbox[1] - last.bbox[3] > 5));
    if (newTitle) {
      const [title, date] = splitDate(line);
      current = {
        id: uid(),
        kind:
          section.type === "projects"
            ? "project"
            : section.type === "education"
              ? "education"
              : "experience",
        title: sourceField([line], title, preserve),
      };
      if (date) current.date = sourceField([line], date, preserve);
      section.entries.push(current);
      continue;
    }
    if (!current) continue;
    if (looksDate(line.text) && line.text.length < 55 && !current.date) {
      current.date = sourceField([line], undefined, preserve);
      continue;
    }
    if (isBullet) {
      current.bullets ??= [];
      current.bullets.push(
        sourceField([line], line.text.replace(/^[•●▪◦–-]\s*/, ""), preserve),
      );
      continue;
    }
    if (section.type === "education") {
      appendBody(current, line, preserve);
      continue;
    }
    if (
      !current.subtitle &&
      !current.body &&
      (/italic|oblique|slant/i.test(line.font) || bold)
    )
      current.subtitle = sourceField([line], undefined, preserve);
    else appendBody(current, line, preserve);
  }
}

/** Best-effort semantic reconstruction; source glyph coordinates remain attached to fields. */
export function reconstructPdf(
  extracted: ExtractedPdf,
  name: string,
  mode: "template" | "preserve",
  baseDoc: ResumeDocument,
): ResumeDocument {
  if (
    extracted.scanned ||
    !extracted.pages.some((p) => p.lines.some((l) => clean(l.text)))
  )
    throw new Error(
      "No selectable text was found. Run OCR locally, then import the searchable PDF. Scanned images cannot be reconstructed reliably here.",
    );
  const doc = structuredClone(baseDoc);
  delete doc.source;
  doc.id = uid();
  doc.metadata = {
    title: name.replace(/\.pdf$/i, "").slice(0, 200),
    language: "fr",
    updatedAt: new Date().toISOString(),
  };
  doc.sections = [];
  doc.assets = [];
  doc.layout = { mode: "structured", nodes: [] };
  doc.header.photoVisible = false;
  delete doc.header.photoAssetId;
  doc.header.contacts = [];
  const preserve = mode === "preserve";
  const warnings = [...extracted.warnings];
  if (extracted.pages.some((p) => p.images.length))
    warnings.push(
      "Embedded images were detected. Re-upload the photo in Assets; image extraction/cropping is not automatic.",
    );
  if (preserve)
    warnings.push(
      "Styling is approximate: fonts are mapped to supported LaTeX fonts, columns are reconstructed in semantic reading order, and line wrapping can change.",
    );
  const lines: PdfLine[] = [];
  extracted.pages.forEach((p, index) => {
    const cleaned = p.lines
      .map((l) => ({
        ...l,
        text: clean(l.text),
        page: index + 1,
        confidence: l.confidence ?? 0.85,
      }))
      .filter((l) => l.text && !/^photo$/i.test(l.text));
    const columns = splitColumnLines(cleaned, p.width, p.height);
    if (columns.columns) {
      warnings.push(
        `Page ${index + 1} appears to have multiple columns. Check reading order and section grouping.`,
      );
      lines.push(...columns.lines);
    } else
      lines.push(
        ...cleaned.sort(
          (a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0],
        ),
      );
  });
  const commonSizes = lines
    .map((l) => l.size)
    .filter((s) => s >= 8 && s <= 14)
    .sort((a, b) => a - b);
  const bodySize = commonSizes[Math.floor(commonSizes.length / 2)] ?? 10;
  const headingFor = (l: PdfLine) => {
    const type = headingType(l.text);
    return type &&
      (l.size >= bodySize * 1.08 || l.text === l.text.toUpperCase())
      ? type
      : undefined;
  };
  const firstHeading = lines.findIndex((l) => !!headingFor(l));
  const headerLines =
    firstHeading >= 0
      ? lines.slice(0, firstHeading)
      : lines.slice(0, Math.min(4, lines.length));
  const candidates = headerLines.filter(
    (l) => !/@|https?:|www\.|github|linkedin|\+\d[\d\s()-]{6}/i.test(l.text),
  );
  const nameLine =
    [...candidates].sort((a, b) => b.size - a.size)[0] ?? headerLines[0];
  doc.header.name = sourceField([nameLine], undefined, preserve);
  doc.header.name.style = {
    ...doc.header.name.style,
    fontSizePt: Math.min(36, Math.max(18, nameLine.size)),
    bold: true,
  };
  const headline = candidates.find((l) => l !== nameLine);
  doc.header.headline = headline
    ? sourceField([headline], undefined, preserve)
    : newField("");
  for (const line of headerLines.filter(
    (l) =>
      l !== nameLine &&
      l !== headline &&
      !/^(contact|contact details|coordonnées)$/i.test(l.text),
  )) {
    for (const chunk of line.text.split(/\s*[|]\s*|\s{3,}/).filter(Boolean)) {
      const field = sourceField([line], chunk, preserve);
      const email = chunk.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
      const rawUrl = chunk.match(/(?:https?:\/\/|www\.)[^\s]+/i)?.[0];
      const pdfLink = extracted.pages[(line.page ?? 1) - 1]?.links.find((l) => {
        const b = l.bbox ?? [
          l.x0 ?? -1,
          l.top ?? -1,
          l.x1 ?? -1,
          l.bottom ?? -1,
        ];
        return b[1] >= line.bbox[1] - 4 && b[1] <= line.bbox[3] + 4;
      });
      if (email) field.url = "mailto:" + email;
      else if (rawUrl)
        field.url = rawUrl.startsWith("www.") ? "https://" + rawUrl : rawUrl;
      else if (/^\+?[\d\s()-]{8,}$/.test(chunk))
        field.url = "tel:" + chunk.replace(/[^\d+]/g, "");
      else if (pdfLink?.uri ?? pdfLink?.url)
        field.url = pdfLink?.uri ?? pdfLink?.url;
      doc.header.contacts.push(field);
    }
  }
  const body = lines.slice(
    firstHeading >= 0 ? firstHeading : headerLines.length,
  );
  let current: Section | undefined;
  let pending: PdfLine[] = [];
  const flush = () => {
    if (current) {
      buildEntries(current, pending, preserve);
      doc.sections.push(current);
    }
    pending = [];
  };
  for (const line of body) {
    const type = headingFor(line);
    if (type) {
      flush();
      current = {
        id: uid(),
        type,
        title: sourceField([line], undefined, preserve),
        visible: true,
        locked: true,
        entries: [],
      };
    } else {
      if (!current)
        current = {
          id: uid(),
          type: "custom",
          title: newField("Imported content"),
          visible: true,
          locked: true,
          entries: [],
        };
      pending.push(line);
    }
  }
  flush();
  if (
    doc.sections.filter((s) =>
      /^(summary|profile|technical skills|work experience|experience|projects|education|languages)$/i.test(
        s.title.text,
      ),
    ).length >= 2
  )
    doc.metadata.language = "en";
  for (const field of allFields(doc)) {
    const p = field.provenance;
    if (!p || field.url) continue;
    const link = extracted.pages[p.page - 1]?.links.find((l) => {
      const b = l.bbox ?? [l.x0 ?? -1, l.top ?? -1, l.x1 ?? -1, l.bottom ?? -1];
      return (
        b[0] < p.bbox[2] &&
        b[2] > p.bbox[0] &&
        b[1] < p.bbox[3] + 3 &&
        b[3] > p.bbox[1] - 3
      );
    });
    const url = link?.uri ?? link?.url;
    if (url && /^(https?:\/\/|mailto:|tel:)/i.test(url)) field.url = url;
  }
  if (
    doc.sections.some((s) => s.type === "experience" || s.type === "projects")
  )
    warnings.push(
      "Job/project boundaries and dates are inferred. Review titles, bullets and dates before saving.",
    );
  warnings.push(
    "Check extracted ligatures, line-end hyphenation and superscripts against the original PDF.",
  );
  if (!doc.sections.length)
    throw new Error(
      "The PDF contained no usable resume sections. Try a text-based PDF with standard section headings.",
    );
  if (preserve) {
    const p = extracted.pages[0];
    doc.page.format = Math.abs(p.width - 612) < 8 ? "Letter" : "A4";
    const fonts = lines.map((l) => l.font).join(" ");
    doc.theme.fontFamily = /Helvetica|Arial/i.test(fonts)
      ? "Helvetica"
      : /Times|NimbusRoman/i.test(fonts)
        ? "Times"
        : "Latin Modern";
    const headingColor = pdfColor(lines.find((l) => !!headingFor(l))?.color);
    if (headingColor) doc.theme.accent = headingColor;
    const bodySizes = lines
      .map((l) => l.size)
      .filter((s) => s >= 8 && s <= 14)
      .sort((a, b) => a - b);
    if (bodySizes.length)
      doc.theme.fontSizePt =
        Math.round(bodySizes[Math.floor(bodySizes.length / 2)] * 10) / 10;
    const xs = lines.map((l) => l.bbox[0]).filter((x) => x > 0);
    const y = lines[0]?.bbox[1] ?? 14;
    if (xs.length)
      doc.page.marginsMm.left = Math.max(
        3,
        Math.min(35, (Math.min(...xs) * 25.4) / 72),
      );
    doc.page.marginsMm.top = Math.max(3, Math.min(35, (y * 25.4) / 72));
  }
  doc.importSource = {
    name,
    mode,
    warnings: [...new Set(warnings)].slice(0, 100),
  };
  return ResumeDocumentSchema.parse(doc);
}
