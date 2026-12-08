import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { DOCX_MIME, generateDocx } from "../src/lib/docx";
import { resumeFromActiveLatex } from "../src/lib/docx-source";
import { latexEscape } from "../src/lib/latex";
import { allFields, type Entry, type Section } from "../src/lib/schema";
import { parseSeed } from "../src/lib/seed";
import { sourceFromVisual } from "../src/lib/source-document";

const seed = () =>
  parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
const field = (id: string, text: string, url?: string) => ({ id, text, url });
const section = (
  type: Section["type"],
  title: string,
  entries: Entry[],
): Section => ({
  id: type,
  type,
  title: field(`${type}-heading`, title),
  visible: true,
  locked: false,
  entries,
});

async function inspect(blob: Blob) {
  expect(blob.type).toBe(DOCX_MIME);
  const archive = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const xml = (name: string) => strFromU8(archive[name]);
  const document = xml("word/document.xml");
  const decode = (text: string) =>
    text
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&");
  const paragraphs = [
    ...document.matchAll(/<w:p(?: [^>]*)?>(.*?)<\/w:p>/gs),
  ].map(([, markup]) => ({
    markup,
    text: [...markup.matchAll(/<w:t(?: [^>]*)?>(.*?)<\/w:t>|<w:(tab|br)\/>/gs)]
      .map(([, text, control]) =>
        control === "tab" ? "\t" : control === "br" ? "\n" : decode(text),
      )
      .join(""),
  }));
  return {
    document,
    paragraphs,
    text: paragraphs.map((paragraph) => paragraph.text).join("\n"),
    contentTypes: xml("[Content_Types].xml"),
    styles: xml("word/styles.xml"),
    numbering: xml("word/numbering.xml"),
    links: xml("word/_rels/document.xml.rels"),
  };
}

describe("native Word exports", () => {
  it("preserves the complete resume in logical reading order with native Word structures", async () => {
    const doc = seed();
    const experience = doc.sections.find((item) => item.type === "experience")!;
    experience.entries.push({
      id: "experience-two",
      kind: "experience",
      title: field("role-two", "Ingénieure R&D"),
      subtitle: field("role-two-place", "Lyon, France"),
      date: field("role-two-date", "2025 – 2026"),
      body: field("role-two-body", "Équipe données, coût < 5 € & tests"),
      bullets: [field("accomplishment", "Réalisé 3 déploiements — succès")],
    });
    doc.header.contacts.push(
      field("github", "github.com/atelier-example"),
      field(
        "linked-in",
        "LinkedIn",
        "https://www.linkedin.com/in/atelier-example",
      ),
      field("website", "https://example.org/cv?a=2&b=3"),
      field("unsafe", "Lien désactivé", "javascript:alert(1)"),
    );
    doc.sections.unshift(
      section("certificates", "Certifications", [
        {
          id: "certificate",
          kind: "paragraph",
          title: field("certificate-title", "Professional Certificate"),
          subtitle: field("certificate-org", "Institut Exemple"),
          date: field("certificate-date", "Juin 2026"),
          body: field("certificate-body", "Credential 456"),
        },
      ]),
    );
    doc.sections.push(
      section("custom", "Publications", [
        {
          id: "publication",
          kind: "paragraph",
          body: {
            ...field(
              "publication-body",
              "東京 | Résumé 👩🏽‍💻\nL’idée « µ » — naїve\tCURRENT",
            ),
            style: { italic: true, bold: true, color: "#244668" },
          },
        },
      ]),
    );
    const {
      paragraphs,
      text,
      document,
      styles,
      numbering,
      links,
      contentTypes,
    } = await inspect(await generateDocx(doc));

    for (const item of allFields(doc).filter((item) => item.text.trim()))
      expect(text).toContain(item.text);
    expect(
      paragraphs
        .filter(({ markup }) => markup.includes('w:val="Heading1"'))
        .map(({ text }) => text),
    ).toEqual(doc.sections.map((item) => item.title.text));
    expect(paragraphs.slice(0, 2).map(({ text }) => text)).toEqual([
      doc.header.name.text,
      doc.header.headline.text,
    ]);
    expect(paragraphs[2].text).toBe(
      `${doc.header.contacts[0].text}, ${doc.header.contacts[1].text}`,
    );
    expect(text).toContain(
      "Ingénieure R&D\t2025 – 2026\nLyon, France\nÉquipe données",
    );
    const projects = doc.sections.find((item) => item.type === "projects")!;
    expect(projects.entries.length).toBeGreaterThan(1);
    for (const project of projects.entries)
      expect(
        paragraphs.filter(({ text }) => text.startsWith(project.title!.text)),
      ).toHaveLength(1);
    expect(document).toMatch(/<w:tab w:val="right"[^>]*\/>/);
    expect(document).toMatch(
      /<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="[1-9]\d*"\/><\/w:numPr>/,
    );
    expect(numbering).toContain('<w:numFmt w:val="bullet"/>');
    expect(numbering).toContain('<w:lvlText w:val="•"/>');
    expect(styles).toContain("Resume Entry Title");
    expect(styles).toContain('<w:outlineLvl w:val="0"/>');
    expect(styles).toContain('w:styleId="Hyperlink"');
    expect(document).toContain('<w:color w:val="244668"/>');
    expect(document).toContain("<w:b/>");
    expect(document).toContain("<w:i/>");
    expect(document).toContain("<w:br/>");
    expect(document).not.toMatch(
      /<(?:w:(?:tbl|drawing|pict|framePr|instrText|txbxContent)|wp:anchor)\b|[\uE000-\uF8FF]/u,
    );
    expect(contentTypes).toContain(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
    );
    for (const [, id] of document.matchAll(/<w:hyperlink [^>]*r:id="([^"]+)"/g))
      expect(links).toMatch(
        new RegExp(
          `<Relationship(?=[^>]*Id="${id}")(?=[^>]*TargetMode="External")(?=[^>]*Type="[^"]*/hyperlink")[^>]*>`,
        ),
      );
    for (const target of [
      "mailto:alex.morgan@example.com",
      "tel:+12025550142",
      "https://github.com/atelier-example",
      "https://www.linkedin.com/in/atelier-example",
      "https://example.org/cv?a=2&amp;b=3",
      projects.entries[0].title!.url,
    ])
      expect(links).toContain(`Target="${target}"`);
    expect(links).not.toContain("javascript:");
  });

  it("handles missing optional sections, a date without a title, and hidden sections", async () => {
    const doc = seed();
    doc.header.headline.text = "";
    doc.header.contacts = [];
    doc.sections = [
      section("education", "Education", [
        {
          id: "degree",
          kind: "education",
          date: field("date-only", "2022"),
        },
      ]),
      { ...section("custom", "Hidden section", []), visible: false },
    ];
    const { text, document } = await inspect(await generateDocx(doc));
    expect(text).toBe(`${doc.header.name.text}\nEducation\n2022`);
    expect(document).not.toMatch(/<w:(?:hyperlink|numPr)\b/);
    doc.header.name.text = "";
    doc.sections = [];
    const empty = await inspect(await generateDocx(doc));
    expect(empty.text).toBe("");
    expect(empty.document).toContain('w:val="ResumeBody"');
  });

  it.each([
    ["original", "Latin Modern", "Cambria", true],
    ["modern", "Helvetica", "Arial", true],
    ["minimal", "Times", "Times New Roman", false],
  ] as const)(
    "applies the %s template to native flowing content",
    async (templateId, fontFamily, font, ruled) => {
      const doc = seed();
      doc.templateId = templateId;
      doc.theme.fontFamily = fontFamily;
      doc.theme.accent = "#2F6658";
      doc.page.format = "Letter";
      doc.page.marginsMm = { top: 10, right: 15, bottom: 20, left: 25 };
      doc.sections.reverse();
      const { paragraphs, styles, document } = await inspect(
        await generateDocx(doc),
      );
      expect(styles).toContain(`w:ascii="${font}"`);
      expect(styles).toContain('w:val="2F6658"');
      expect(
        styles
          .match(
            /<w:style\b[^>]*w:styleId="Heading1"[^>]*>(.*?)<\/w:style>/s,
          )?.[1]
          .includes("<w:pBdr>"),
      ).toBe(ruled);
      expect(document).toMatch(
        /<w:pgSz(?=[^>]+w:w="12240")(?=[^>]+w:h="15840")[^>]+>/,
      );
      expect(document).toMatch(
        /<w:pgMar(?=[^>]+w:top="567")(?=[^>]+w:right="850")(?=[^>]+w:bottom="1134")(?=[^>]+w:left="1417")[^>]+>/,
      );
      expect(
        paragraphs
          .filter(({ markup }) => markup.includes('w:val="Heading1"'))
          .map(({ text }) => text),
      ).toEqual(doc.sections.map((item) => item.title.text));
    },
  );

  it("keeps long content intact with reflowable paragraphs and explicit section breaks", async () => {
    const doc = seed();
    const longName = "Éléonore Márquez Alvarado ".repeat(8).trim();
    const contact =
      "https://example.org/" + "professional-contact-portfolio/".repeat(12);
    const body =
      "A detailed account of the achievement with measurable results. ".repeat(
        160,
      );
    const title =
      "Responsable de programmes nationaux avec un intitulé très détaillé "
        .repeat(3)
        .trim();
    const date = "Septembre 2020 – Décembre 2026, Montréal (Québec), Canada";
    doc.header.name.text = longName;
    doc.header.contacts = [field("long-contact", contact)];
    const items = Array.from({ length: 50 }, (_, i) =>
      field(`bullet-${i}`, `${i + 1}. ${body.slice(0, 470)} fin-${i}`),
    );
    doc.sections = [
      section("experience", "Experience", [
        {
          id: "long-role",
          kind: "experience",
          title: field("long-title", title),
          date: field("long-date", date),
          body: field("long-body", body),
          bullets: items,
        },
      ]),
      { ...section("education", "New page", []), pageBreakBefore: true },
    ];

    const { document, paragraphs } = await inspect(await generateDocx(doc));
    expect(paragraphs.map(({ text }) => text)).toEqual([
      longName,
      doc.header.headline.text,
      contact,
      "Experience",
      title,
      date,
      body,
      ...items.map((item) => item.text),
      "New page",
    ]);
    expect(
      paragraphs.filter(({ markup }) => markup.includes("<w:numPr>")),
    ).toHaveLength(50);
    expect(paragraphs.find(({ text }) => text === date)?.markup).toContain(
      'w:val="ResumeDate"',
    );
    expect(paragraphs.find(({ text }) => text === body)?.markup).not.toMatch(
      /<w:keep(?:Next|Lines)\b/,
    );
    expect(paragraphs.at(-1)?.markup).toContain("<w:pageBreakBefore/>");
    expect(document).not.toMatch(/<w:(?:cols|trHeight|framePr)\b/);
  });
});

describe("active LaTeX draft for Word export", () => {
  it("uses unchanged source and preserves supported text and link edits without modifying the visual draft", async () => {
    const doc = seed();
    doc.source = sourceFromVisual(doc);
    expect(resumeFromActiveLatex(doc)).toBe(doc);
    const headline = "Ingénieure R&D — Déploiement à Montréal";
    doc.source.code = doc.source.code
      .replace(latexEscape(doc.header.headline.text), latexEscape(headline))
      .replace("mailto:alex.morgan@example.com", "mailto:atelier@example.com")
      .replace(/\n/g, "\r\n");
    const edited = resumeFromActiveLatex(doc)!;
    expect(edited.header.headline.text).toBe(headline);
    expect(edited.header.contacts[0].url).toBe("mailto:atelier@example.com");
    expect(doc.header.headline.text).not.toBe(headline);
    const output = await inspect(await generateDocx(edited));
    expect(output.text).toContain(headline);
    expect(output.links).toContain('Target="mailto:atelier@example.com"');
  });

  it("refuses unsupported source changes without silently exporting the visual version", () => {
    const doc = seed();
    doc.source = sourceFromVisual(doc);
    const original = doc.source.code;
    for (const change of [
      original.replace(
        "\\begin{document}",
        "\\newcommand{\\custom}{Text}\n\\begin{document}",
      ),
      original.replace(
        "\\end{document}",
        "\\section*{Extra section}\nUnmapped text.\n\\end{document}",
      ),
      original.replace(
        latexEscape(doc.header.headline.text),
        "\\textbf{New title}",
      ),
      original.replace("mailto:alex.morgan@example.com", "file:///local.txt"),
    ]) {
      doc.source.code = change;
      expect(resumeFromActiveLatex(doc)).toBeUndefined();
    }
    doc.source.enabled = false;
    expect(resumeFromActiveLatex(doc)).toBe(doc);
  });
});
