import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseSeed } from "../src/lib/seed";
import {
  reconstructPdf,
  type ExtractedPdf,
  type PdfLine,
} from "../src/lib/import";
import { allFields, ResumeDocumentSchema } from "../src/lib/schema";

const seed = () =>
  parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
const line = (
  text: string,
  y: number,
  font = "Helvetica",
  size = 10,
): PdfLine => ({
  text,
  bbox: [24, y, 570, y + 12],
  font,
  size,
  page: 1,
  confidence: 0.94,
});
const pdf = (lines: PdfLine[]): ExtractedPdf => ({
  pages: [{ width: 595.276, height: 841.89, lines, links: [], images: [] }],
  warnings: [],
  scanned: false,
});

describe("editable PDF reconstruction", () => {
  it("maps French headings, split skills, project dates and editable source text", () => {
    const input = pdf([
      line("JANE EXAMPLE", 18, "Helvetica-Bold", 24),
      line("Développeuse full stack", 48),
      line("jane@example.com | +33 123 456 789", 65),
      line("Profil", 105, "Helvetica-Bold", 14),
      line("Développement de services fiables et interfaces web.", 125),
      line("Compétences techniques", 155, "Helvetica-Bold", 14),
      line("Langages Python, JavaScript, SQL", 175),
      line("Web full stack React, Node.js, Express", 190),
      line("Projets réalisés", 220, "Helvetica-Bold", 14),
      line("Reporting client 2026", 240, "Helvetica-Bold"),
      line("Python, PostgreSQL", 255, "Helvetica-Oblique"),
      line("Création de rapports et API de consultation.", 270),
      line("Formation", 300, "Helvetica-Bold", 14),
      line("Licence informatique 2022–2025", 320, "Helvetica-Bold"),
      line("Université exemple", 335),
    ]);
    const doc = reconstructPdf(input, "cv.pdf", "template", seed());
    expect(ResumeDocumentSchema.safeParse(doc).success).toBe(true);
    expect(doc.header.name.text).toBe("JANE EXAMPLE");
    expect(doc.header.contacts[0].url).toBe("mailto:jane@example.com");
    expect(doc.sections.map((s) => s.type)).toEqual([
      "summary",
      "skills",
      "projects",
      "education",
    ]);
    expect(doc.sections[1].entries[0].title?.text).toBe("Langages");
    expect(doc.sections[1].entries[0].body?.text).toBe(
      "Python, JavaScript, SQL",
    );
    expect(doc.sections[2].entries[0].date?.text).toBe("2026");
    expect(doc.sections[2].entries[0].body?.text).toContain("Création");
    expect(doc.sections[2].entries[0].body?.provenance?.bbox[1]).toBe(270);
    expect(doc.header.name.text).not.toBe(seed().header.name.text);
    expect(doc.header.photoVisible).toBe(false);
    expect(allFields(doc).every((f) => f.id)).toBe(true);
  });
  it("recognizes English sections and keeps bullets as structured fields", () => {
    const doc = reconstructPdf(
      pdf([
        line("ALEX EXAMPLE", 16, "Helvetica-Bold", 26),
        line("Backend engineer", 50),
        line("alex@example.org", 68),
        line("SUMMARY", 110, "Helvetica-Bold", 13),
        line("Builds reliable backend services.", 130),
        line("TECHNICAL SKILLS", 160, "Helvetica-Bold", 13),
        line("Languages: Python, Go, SQL", 180),
        line("WORK EXPERIENCE", 210, "Helvetica-Bold", 13),
        line("Backend Developer 2023–2026", 230, "Helvetica-Bold"),
        line("Example Inc.", 246, "Helvetica-Oblique"),
        line("• Built an API for report access.", 265),
        line("• Wrote unit tests.", 282),
        line("EDUCATION", 310, "Helvetica-Bold", 13),
        line("Computer Science 2023", 330, "Helvetica-Bold"),
        line("Example University", 347),
      ]),
      "English CV.pdf",
      "preserve",
      seed(),
    );
    expect(doc.sections[1].entries[0].title?.text).toBe("Languages");
    expect(doc.sections[2].entries[0].bullets?.map((f) => f.text)).toEqual([
      "Built an API for report access.",
      "Wrote unit tests.",
    ]);
    expect(doc.header.name.style?.fontSizePt).toBe(26);
    expect(
      doc.importSource?.warnings.some((w) => w.includes("approximate")),
    ).toBe(true);
  });
  it("rejects image-only input instead of presenting fake editable content", () => {
    expect(() =>
      reconstructPdf(
        { ...pdf([]), scanned: true },
        "scan.pdf",
        "template",
        seed(),
      ),
    ).toThrow(/OCR/);
  });
  it("retains independent paragraphs and source-page provenance", () => {
    const input = pdf([
      line("ALEX", 16, "Helvetica-Bold", 24),
      line("Engineer", 50),
      line("Summary", 100, "Helvetica-Bold", 14),
      line("First paragraph.", 120),
      line("Second paragraph.", 170),
    ]);
    const doc = reconstructPdf(input, "resume.pdf", "template", seed());
    expect(doc.sections[0].entries).toHaveLength(2);
    expect(doc.sections[0].entries[1].body?.provenance?.page).toBe(1);
  });
});
