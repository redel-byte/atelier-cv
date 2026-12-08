import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { parseSeed } from "../src/lib/seed";
import { reconstructPdf, type ExtractedPdf } from "../src/lib/import";
import { allFields } from "../src/lib/schema";
import { generateLatex } from "../src/lib/latex";

function extract(path: string): ExtractedPdf {
  return JSON.parse(
    execFileSync(
      process.env.PYTHON ?? "python",
      ["-m", "worker.extract", path],
      { encoding: "utf8", timeout: 40000, maxBuffer: 5 * 1024 * 1024 },
    ),
  );
}

describe("real PDF extraction and semantic reconstruction", () => {
  it("reconstructs all seven example sections and all project descriptions", () => {
    const seed = parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
    const doc = reconstructPdf(
      extract("fixtures/example_resume.pdf"),
      "starter.pdf",
      "template",
      seed,
    );
    expect(doc.sections.map((s) => s.type)).toEqual([
      "summary",
      "skills",
      "experience",
      "projects",
      "education",
      "soft-skills",
      "languages",
    ]);
    expect(doc.header.name.text).toBe(seed.header.name.text);
    expect(doc.sections.find((s) => s.type === "skills")?.entries).toHaveLength(
      11,
    );
    expect(
      doc.sections.find((s) => s.type === "projects")?.entries,
    ).toHaveLength(3);
    const text = allFields(doc)
      .map((f) => f.text)
      .join(" ");
    expect(text).toContain("filtres et vues par statut");
    expect(text).toContain("classement par thème et recherche");
    expect(text).toContain("Anglais");
    expect(
      doc.sections.find((s) => s.type === "projects")?.entries[0].title?.url,
    ).toBe("https://example.com/projets/atlas");
    expect(
      doc.importSource?.warnings.some((w) =>
        w.includes("appears to have multiple columns"),
      ),
    ).toBe(false);
  }, 45000);
  it("separates actual two-column text and never splices contacts into the summary", () => {
    const seed = parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
    const doc = reconstructPdf(
      extract("fixtures/english_two_column.pdf"),
      "alternate.pdf",
      "template",
      seed,
    );
    expect(doc.header.name.text).toBe("ALEX MORGAN");
    expect(doc.metadata.language).toBe("en");
    expect(doc.header.contacts.some((f) => f.text === "alex@example.org")).toBe(
      true,
    );
    expect(doc.sections.map((s) => s.type)).toEqual([
      "skills",
      "languages",
      "summary",
      "experience",
      "projects",
      "education",
    ]);
    const summary = doc.sections
      .find((s) => s.type === "summary")
      ?.entries.map((e) => e.body?.text)
      .join(" ");
    expect(summary).toContain(
      "Software engineer building reliable data services",
    );
    expect(summary).not.toContain("alex@example");
    expect(doc.sections.find((s) => s.type === "skills")?.entries).toHaveLength(
      3,
    );
    expect(
      doc.importSource?.warnings.some((w) => w.includes("multiple columns")),
    ).toBe(true);
    expect(
      doc.sections.find((s) => s.type === "projects")?.entries[0].title?.text,
    ).toBe("Community Data Explorer");
  }, 45000);
  it("edits imported text and exports genuine selectable LaTeX PDF for both layouts", () => {
    const seed = parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
    for (const file of [
      "fixtures/example_resume.pdf",
      "fixtures/english_two_column.pdf",
    ]) {
      const doc = reconstructPdf(
        extract(file),
        "imported.pdf",
        "template",
        seed,
      );
      const body = doc.sections
        .find((s) => s.type === "summary")!
        .entries.find((e) => e.body)!.body!;
      body.text = "Updated imported sentence with selectable text.";
      const script = [
        "import sys,json,io,base64",
        "from worker.app import compile_job,CompileJob",
        "from pypdf import PdfReader",
        "out=compile_job(CompileJob(tex=sys.stdin.read()))",
        'pdf=PdfReader(io.BytesIO(base64.b64decode(out["pdf"])))',
        'print(json.dumps({"pages":len(pdf.pages),"text":" ".join(p.extract_text() for p in pdf.pages),"links":sum(len(p.get("/Annots",[])) for p in pdf.pages)}))',
      ].join("\n");
      const raw = execFileSync(process.env.PYTHON ?? "python", ["-c", script], {
        input: generateLatex(doc),
        encoding: "utf8",
        timeout: 65000,
        maxBuffer: 6 * 1024 * 1024,
      });
      const result = JSON.parse(raw);
      expect(result.text).toContain(
        "Updated imported sentence with selectable text.",
      );
      expect(result.text).toContain(
        file.includes("english") ? "Example University" : "Établissement Exemple",
      );
      expect(result.pages).toBeGreaterThanOrEqual(1);
      expect(result.links).toBeGreaterThan(0);
    }
  }, 140000);
});
