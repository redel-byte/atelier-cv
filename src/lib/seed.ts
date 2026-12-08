import {
  ResumeDocumentSchema,
  type Entry,
  type Field,
  type ResumeDocument,
  type Section,
} from "./schema";

type Group = { value: string; end: number };
type Macro = { start: number; end: number; args: string[] };

/** This parser intentionally supports the supplied template subset, not arbitrary TeX. */
function withoutComments(source: string): string {
  return source.replace(/(^|[^\\])(?:\\\\)*%[^\r\n]*/gm, (match) =>
    match.slice(0, match.indexOf("%")),
  );
}

function skipSpace(source: string, index: number): number {
  while (/\s/.test(source[index] ?? "") && index < source.length) index++;
  return index;
}

function groupAt(source: string, from: number): Group {
  const start = skipSpace(source, from);
  if (source[start] !== "{")
    throw new Error(`Expected a TeX argument at character ${start}.`);
  let depth = 1;
  for (let i = start + 1; i < source.length; i++) {
    if (source[i] === "\\" && /[{}%]/.test(source[i + 1] ?? "")) {
      i++;
      continue;
    }
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0)
      return { value: source.slice(start + 1, i), end: i + 1 };
  }
  throw new Error(`Unclosed TeX argument at character ${start}.`);
}

function macros(
  source: string,
  command: string,
  argumentCount: number,
): Macro[] {
  const result: Macro[] = [];
  const pattern = new RegExp(`\\\\${command}(?![a-zA-Z])`, "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    let end = skipSpace(source, pattern.lastIndex);
    if (source[end] !== "{") continue;
    const args: string[] = [];
    for (let i = 0; i < argumentCount; i++) {
      const group = groupAt(source, end);
      args.push(group.value);
      end = group.end;
    }
    result.push({ start: match.index, end, args });
    pattern.lastIndex = end;
  }
  return result;
}

const superscript: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "+": "⁺",
  "-": "⁻",
  "=": "⁼",
  "(": "⁽",
  ")": "⁾",
};

/** Decode display text without losing nested bold/italic/link argument contents. */
export function texToText(raw: string): string {
  const source = withoutComments(raw);
  let result = "";
  for (let i = 0; i < source.length;) {
    const char = source[i];
    if (char === "{") {
      const group = groupAt(source, i);
      result += texToText(group.value);
      i = group.end;
      continue;
    }
    if (char === "}")
      throw new Error("Unexpected closing brace in template text.");
    if (char !== "\\") {
      result += char === "~" ? " " : char;
      i++;
      continue;
    }
    if (source[i + 1] === "\\") {
      i += 2;
      if (source[i] === "[") {
        const end = source.indexOf("]", i);
        i = end < 0 ? i : end + 1;
      }
      result += "\n";
      continue;
    }
    if (/[&%_#$\{\}]/.test(source[i + 1] ?? "")) {
      result += source[i + 1];
      i += 2;
      continue;
    }
    const match = /^\\([a-zA-Z]+\*?)/.exec(source.slice(i));
    if (!match) {
      result += source[i + 1] ?? "";
      i += 2;
      continue;
    }
    const command = match[1];
    i += match[0].length;
    const next = skipSpace(source, i);
    if (command === "href") {
      const url = groupAt(source, next);
      const label = groupAt(source, url.end);
      result += texToText(label.value);
      i = label.end;
    } else if (
      [
        "textbf",
        "textit",
        "emph",
        "textrm",
        "textnormal",
        "textsf",
        "underline",
        "mbox",
      ].includes(command)
    ) {
      const group = groupAt(source, next);
      result += texToText(group.value);
      i = group.end;
    } else if (command === "textsuperscript") {
      const group = groupAt(source, next);
      result += [...texToText(group.value)]
        .map((c) => superscript[c] ?? c)
        .join("");
      i = group.end;
    } else if (
      ["color", "vspace", "vspace*", "hspace", "hspace*", "label"].includes(
        command,
      )
    ) {
      const group = groupAt(source, next);
      i = group.end;
    } else if (command === "textbar") {
      result += "|";
    } else if (command === "textbackslash") {
      result += "\\";
    } else if (command === "textasciitilde") {
      result += "~";
    } else if (command === "textasciicircum") {
      result += "^";
    } else if (
      ["quad", "qquad", "hfill", "enspace", "space"].includes(command)
    ) {
      result += " ";
    } else if (command === "par") {
      result += "\n";
    } else if (
      [
        "Huge",
        "huge",
        "LARGE",
        "Large",
        "large",
        "normalsize",
        "small",
        "footnotesize",
        "scriptsize",
        "tiny",
        "bfseries",
        "itshape",
        "normalfont",
        "raggedright",
        "raggedleft",
        "centering",
        "noindent",
      ].includes(command)
    ) {
      i = next;
    } else {
      throw new Error(
        `Unsupported template text command: \\${command}. Use the supported template subset.`,
      );
    }
  }
  return result
    .replace(/---/g, "—")
    .replace(/--/g, "–")
    .replace(/[\t\r ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function field(id: string, raw: string): Field {
  const url = macros(raw, "href", 2)[0]?.args[0];
  return { id, text: texToText(raw), ...(url ? { url: texToText(url) } : {}) };
}

function headingType(title: string, index: number): Section["type"] {
  const normalized = title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  if (/^profil|summary|profile/.test(normalized)) return "summary";
  if (/techni|technical/.test(normalized)) return "skills";
  if (/experience/.test(normalized)) return "experience";
  if (/projet|project/.test(normalized)) return "projects";
  if (/formation|education/.test(normalized)) return "education";
  if (/transversal|soft skill/.test(normalized)) return "soft-skills";
  if (/langue|language/.test(normalized)) return "languages";
  return index === 0 ? "summary" : "custom";
}

function firstLineBreak(source: string): { before: string; after: string } {
  let depth = 0;
  for (let i = 0; i < source.length - 1; i++) {
    if (source[i] === "\\" && /[{}%&]/.test(source[i + 1] ?? "")) {
      i++;
      continue;
    }
    if (source[i] === "{") depth++;
    if (source[i] === "}") depth--;
    if (depth === 0 && source.slice(i, i + 2) === "\\\\") {
      let end = i + 2;
      if (source[end] === "[") {
        const close = source.indexOf("]", end);
        if (close >= 0) end = close + 1;
      }
      return { before: source.slice(0, i), after: source.slice(end).trim() };
    }
  }
  return { before: source, after: "" };
}

function parseWork(
  raw: string,
  id: string,
  kind: "experience" | "education",
): Entry {
  const first = firstLineBreak(raw.trim());
  const halves = first.before.split("\\hfill");
  const title = field(`${id}-title`, halves[0]);
  const date = field(`${id}-date`, halves.slice(1).join(" "));
  if (kind === "education")
    return { id, kind, title, date, body: field(`${id}-body`, first.after) };
  const second = firstLineBreak(first.after);
  return {
    id,
    kind,
    title,
    date,
    subtitle: field(`${id}-subtitle`, second.before),
    body: field(`${id}-body`, second.after),
  };
}

function parseEntries(
  raw: string,
  type: Section["type"],
  sectionId: string,
): Entry[] {
  if (type === "skills") {
    const tableStart = /\\begin\{tabularx\}/.exec(raw);
    if (!tableStart)
      throw new Error("The starter skills section needs a tabularx table.");
    const width = groupAt(raw, tableStart.index + tableStart[0].length);
    const columns = groupAt(raw, width.end);
    const tableEnd = raw.indexOf("\\end{tabularx}", columns.end);
    if (tableEnd < 0)
      throw new Error("The starter skills table is incomplete.");
    const rows = raw
      .slice(columns.end, tableEnd)
      .split(/\\\\(?:\[[^\]]*\])?/)
      .map((row) => row.trim())
      .filter(Boolean);
    return rows.map((row, i) => {
      const separator = /(?<!\\)&/.exec(row);
      if (!separator)
        throw new Error(`Skills row ${i + 1} has no category/value separator.`);
      const id = `skill-${i + 1}`;
      return {
        id,
        kind: "skill",
        title: field(`${id}-title`, row.slice(0, separator.index)),
        body: field(`${id}-body`, row.slice(separator.index + 1)),
      };
    });
  }
  if (type === "projects")
    return macros(raw, "project", 4).map((project, i) => {
      const id = `project-${i + 1}`;
      return {
        id,
        kind: "project",
        title: field(`${id}-title`, project.args[0]),
        date: field(`${id}-date`, project.args[1]),
        subtitle: field(`${id}-subtitle`, project.args[2]),
        body: field(`${id}-body`, project.args[3]),
      };
    });
  if (type === "experience")
    return [parseWork(raw, "experience-1", "experience")];
  if (type === "education")
    return raw
      .split(/\\par\s*\\vspace\{[^}]*\}/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part, i) => parseWork(part, `education-${i + 1}`, "education"));
  return [
    {
      id: `${sectionId}-entry`,
      kind: type === "languages" ? "languages" : "paragraph",
      body: field(`${sectionId}-body`, raw),
    },
  ];
}

function dimensionMm(value: string, fallback: number): number {
  const match = /^\s*([\d.]+)\s*(cm|mm|pt)\s*$/.exec(value);
  if (!match) return fallback;
  return (
    Number(match[1]) *
    (match[2] === "cm" ? 10 : match[2] === "pt" ? 25.4 / 72.27 : 1)
  );
}

/** Build the editable seed from the authoritative fixture, never a second content copy. */
export function parseSeed(tex: string): ResumeDocument {
  const source = withoutComments(tex);
  const start = source.indexOf("\\begin{document}");
  const end = source.lastIndexOf("\\end{document}");
  if (start < 0 || end < start)
    throw new Error(
      "The starter template is missing its document environment.",
    );
  const body = source.slice(start + "\\begin{document}".length, end);
  const headings = macros(body, "section\\*", 1);
  if (!headings.length)
    throw new Error("The starter template has no supported section headings.");
  const headerSource = body.slice(0, headings[0].start);
  const nameMatch = /\{\\Huge\b/.exec(headerSource);
  const headlineMatch = /\{\\large\b/.exec(headerSource);
  if (!nameMatch || !headlineMatch)
    throw new Error("The starter header needs a name and headline.");
  const name = field(
    "header-name",
    groupAt(headerSource, nameMatch.index).value,
  );
  const headline = field(
    "header-headline",
    groupAt(headerSource, headlineMatch.index).value,
  );
  const contacts = macros(headerSource, "href", 2).map((contact, index) => {
    const url = contact.args[0];
    const kind = url.startsWith("mailto:")
      ? "email"
      : url.startsWith("tel:")
        ? "phone"
        : /github\.com/.test(url)
          ? "github"
          : /linkedin\.com/.test(url)
            ? "linkedin"
            : String(index + 1);
    return {
      id: `contact-${kind}`,
      text: texToText(contact.args[1]),
      url: texToText(url),
    };
  });
  const typeCounts = new Map<string, number>();
  const sections = headings.map((heading, index): Section => {
    const title = texToText(heading.args[0]);
    const type = headingType(title, index);
    const count = (typeCounts.get(type) ?? 0) + 1;
    typeCounts.set(type, count);
    const id = `section-${type}${count > 1 ? `-${count}` : ""}`;
    const raw = body
      .slice(heading.end, headings[index + 1]?.start ?? body.length)
      .trim();
    return {
      id,
      type,
      title: { id: `${id}-title`, text: title },
      visible: true,
      locked: true,
      entries: parseEntries(raw, type, id),
    };
  });
  const geometry =
    /\\usepackage\[([^\]]*)\]\{geometry\}/.exec(source)?.[1] ?? "";
  const options = Object.fromEntries(
    geometry
      .split(",")
      .map((option) => option.split("=").map((part) => part.trim())),
  );
  const margin = dimensionMm(options.margin ?? "", 8);
  const accent =
    /\\definecolor\{accent\}\{HTML\}\{([\da-fA-F]{6})\}/.exec(source)?.[1] ??
    "173B5E";
  const fontSizePt = Number(
    /\\documentclass\[.*?(\d+(?:\.\d+)?)pt/.exec(source)?.[1] ?? 11,
  );
  const photoCm = /\\includegraphics\[[^\]]*width=([\d.]+)cm/.exec(
    headerSource,
  )?.[1];
  return ResumeDocumentSchema.parse({
    schemaVersion: 1,
    id: "default-resume",
    metadata: {
      title: `${name.text} — CV`,
      language: "fr",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    templateId: "original",
    page: {
      format: "A4",
      marginsMm: {
        top: dimensionMm(options.top ?? "", margin),
        right: dimensionMm(options.right ?? "", margin),
        bottom: dimensionMm(options.bottom ?? "", margin),
        left: dimensionMm(options.left ?? "", margin),
      },
    },
    theme: {
      accent: `#${accent}`,
      fontFamily: "Latin Modern",
      fontSizePt,
      lineHeight: 1,
      sectionSpacing: 7.15,
      sectionAfter: 3.3,
      entrySpacing: 3.85,
      headingSizePt: 13.2,
    },
    header: {
      id: "header",
      name,
      headline,
      contacts,
      photoVisible: true,
      photoSizeMm: photoCm ? Number(photoCm) * 10 : 30,
      photoFit: "contain",
    },
    sections,
    assets: [],
    layout: { mode: "structured", nodes: [] },
  });
}

/** Return a wholly fictional document; no content or provenance is inherited. */
export function createAnonymousSample(doc: ResumeDocument): ResumeDocument {
  const f = (id: string, text: string, url?: string): Field => ({
    id,
    text,
    ...(url ? { url } : {}),
  });
  const skillRows = [
    ["Langages", "JavaScript, Python, SQL, HTML5, CSS3"],
    [
      "Interfaces web",
      "React, formulaires, composants réutilisables, accessibilité",
    ],
    ["Services et API", "Node.js, Express, API REST"],
    ["Styles et design", "CSS, Tailwind CSS, interfaces adaptatives"],
    ["Analyse de données", "pandas, NumPy, nettoyage de données"],
    ["Machine learning", "scikit-learn, régression, classification"],
    ["Bases de données", "PostgreSQL, MySQL, modélisation"],
    ["Tests et qualité", "Tests unitaires, tests d'intégration, revue de code"],
    ["Déploiement", "Docker, Docker Compose, intégration continue"],
    ["Collaboration", "Git, documentation, suivi de tickets"],
    ["Outils", "VS Code, Postman, terminal"],
  ];
  const section = (
    type: Section["type"],
    title: string,
    entries: Entry[],
  ): Section => ({
    id: `section-${type}`,
    type,
    title: f(`section-${type}-title`, title),
    visible: true,
    locked: true,
    entries,
  });
  const projects = [
    ["Atlas – Gestion de projets", "React, Node.js, PostgreSQL"],
    ["ClairData – Tableau de bord", "Python, pandas, SQL"],
    ["Carnet – Notes collaboratives", "JavaScript, Express, tests unitaires"],
  ];
  return ResumeDocumentSchema.parse({
    schemaVersion: 1,
    id: "anonymous-sample",
    metadata: {
      title: "Alex Morgan — CV exemple",
      language: "fr",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    templateId: doc.templateId,
    page: structuredClone(doc.page),
    theme: structuredClone(doc.theme),
    header: {
      id: "header",
      name: f("header-name", "ALEX MORGAN"),
      headline: f("header-headline", "Développeur logiciel Full Stack"),
      contacts: [
        f(
          "contact-email",
          "alex.morgan@example.com",
          "mailto:alex.morgan@example.com",
        ),
        f("contact-phone", "+1 202 555 0142", "tel:+12025550142"),
        f(
          "contact-portfolio",
          "Portfolio : exemple",
          "https://example.com/portfolio",
        ),
        f(
          "contact-profile",
          "Profil professionnel : exemple",
          "https://example.com/profil",
        ),
      ],
      photoVisible: true,
      photoSizeMm: 30,
      photoFit: "contain",
    },
    sections: [
      section("summary", "Profil", [
        {
          id: "section-summary-entry",
          kind: "paragraph",
          body: f(
            "section-summary-body",
            "Développeur logiciel fictif, intéressé par des applications web claires, accessibles et fiables. Ce profil et tous ses projets sont des exemples imaginaires. Remplacez chaque information par votre propre parcours.",
          ),
        },
      ]),
      section(
        "skills",
        "Compétences techniques",
        skillRows.map(([title, body], i) => ({
          id: `skill-${i + 1}`,
          kind: "skill",
          title: f(`skill-${i + 1}-title`, title),
          body: f(`skill-${i + 1}-body`, body),
        })),
      ),
      section("experience", "Expérience professionnelle", [
        {
          id: "experience-1",
          kind: "experience",
          title: f(
            "experience-1-title",
            "Développeur logiciel – Entreprise Exemple",
          ),
          date: f("experience-1-date", "2024–2025"),
          subtitle: f(
            "experience-1-subtitle",
            "Expérience fictive | React, Node.js, PostgreSQL",
          ),
          body: f(
            "experience-1-body",
            "Exemple de mission : création d'une interface et d'une API de démonstration. Décrivez ici vos responsabilités réelles, les outils utilisés et les résultats que vous pouvez justifier.",
          ),
        },
      ]),
      section(
        "projects",
        "Projets réalisés",
        projects.map(([title, subtitle], i) => ({
          id: `project-${i + 1}`,
          kind: "project",
          title: f(
            `project-${i + 1}-title`,
            title,
            `https://example.com/projets/exemple-${i + 1}`,
          ),
          date: f(`project-${i + 1}-date`, "2025"),
          subtitle: f(`project-${i + 1}-subtitle`, subtitle),
          body: f(
            `project-${i + 1}-body`,
            "Projet fictif fourni pour illustrer une description courte et concrète. Remplacez cet exemple par une réalisation personnelle et précisez votre contribution.",
          ),
        })),
      ),
      section("education", "Formation", [
        {
          id: "education-1",
          kind: "education",
          title: f(
            "education-1-title",
            "Formation en développement logiciel – Exemple",
          ),
          date: f("education-1-date", "2023–2025"),
          body: f("education-1-body", "École Exemple | Parcours fictif"),
        },
        {
          id: "education-2",
          kind: "education",
          title: f(
            "education-2-title",
            "Diplôme de fin d'études secondaires – Exemple",
          ),
          date: f("education-2-date", "2023"),
          body: f("education-2-body", "Établissement Exemple"),
        },
      ]),
      section("soft-skills", "Compétences transversales", [
        {
          id: "section-soft-skills-entry",
          kind: "paragraph",
          body: f(
            "section-soft-skills-body",
            "Communication, organisation et travail en équipe. Liste d'exemple à adapter à vos points forts réels.",
          ),
        },
      ]),
      section("languages", "Langues", [
        {
          id: "section-languages-entry",
          kind: "languages",
          body: f(
            "section-languages-body",
            "Français (niveau à préciser) | Anglais (niveau à préciser) | Autre langue (à compléter)",
          ),
        },
      ]),
    ],
    assets: [],
    layout: { mode: "structured", nodes: [] },
  });
}
