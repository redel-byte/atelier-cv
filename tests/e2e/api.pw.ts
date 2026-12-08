import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { parseSeed } from "../../src/lib/seed";
import { reconstructPdf } from "../../src/lib/import";
import { allFields } from "../../src/lib/schema";
import { compile, extractPdf, extractedText } from "./helpers";

function seed() {
  return parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
}

test("compile the authoritative fixture, extract it, reconstruct it and recompile an edited sentence", async ({
  request,
}) => {
  const doc = seed();
  const baseline = await compile(request, doc);
  expect(baseline.pages).toBe(1);
  const extracted = await extractPdf(request, baseline.pdf);
  expect(extracted.pages).toHaveLength(1);
  expect(extracted.scanned).toBe(false);
  expect(extractedText(extracted)).toContain(doc.header.headline.text);
  expect(extracted.pages[0].links.length).toBeGreaterThanOrEqual(4);
  const rebuilt = reconstructPdf(
    extracted,
    "generated-starter.pdf",
    "template",
    doc,
  );
  expect(rebuilt.sections.length).toBeGreaterThanOrEqual(7);
  const body = rebuilt.sections.find((s) => s.type === "summary")!.entries[0]
    .body!;
  body.text = "Reconstruction verified with selectable edited text.";
  const modified = await compile(request, rebuilt);
  expect(extractedText(await extractPdf(request, modified.pdf))).toContain(
    body.text,
  );
});

test("reconstruct the distinct two-column English PDF with provenance and export editable changes", async ({
  request,
}) => {
  const extracted = await extractPdf(
    request,
    readFileSync("fixtures/english_two_column.pdf"),
  );
  const rebuilt = reconstructPdf(
    extracted,
    "english-two-column.pdf",
    "preserve",
    seed(),
  );
  expect(rebuilt.importSource?.warnings.join(" ")).toMatch(
    /column|reading order/i,
  );
  expect(rebuilt.sections.some((s) => s.type === "experience")).toBe(true);
  expect(rebuilt.sections.some((s) => s.type === "education")).toBe(true);
  expect(allFields(rebuilt).some((f) => f.provenance?.bbox.length === 4)).toBe(
    true,
  );
  rebuilt.header.headline.text = "Imported English resume — edited";
  const result = await compile(request, rebuilt);
  expect(extractedText(await extractPdf(request, result.pdf))).toContain(
    rebuilt.header.headline.text,
  );
});

test("reject invalid uploads and schema, report multipage output without clipping", async ({
  request,
}) => {
  const upload = await request.post("/api/import", {
    data: Buffer.from("not a PDF"),
    headers: { "content-type": "application/pdf" },
  });
  expect(upload.status()).toBe(400);
  const invalid = await request.post("/api/compile", {
    data: { document: { schemaVersion: 999 } },
  });
  expect(invalid.status()).toBe(400);
  const doc = seed();
  const text =
    "Detailed source evidence remains selectable and visible in the exported document. ";
  doc.sections[0].entries[0].body!.text = text.repeat(80);
  const result = await compile(request, doc);
  expect(result.pages).toBeGreaterThan(1);
  expect(result.warnings.join(" ")).toMatch(
    /spans .* pages|No content was clipped/i,
  );
  expect(extractedText(await extractPdf(request, result.pdf))).toContain(
    "Detailed source evidence remains selectable",
  );
});

test("a valid PDF without selectable text reports an OCR fallback instead of false reconstruction", async ({
  request,
}) => {
  // A small valid A4 PDF with vector marks and no text objects. This exercises
  // the same no-glyph fallback as image-only scans without an OCR dependency.
  const stream = "0.9 g\n20 20 200 100 re f\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let source = "%PDF-1.4\n";
  const offsets: number[] = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(source));
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(source);
  source += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  source += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  source += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const extracted = await extractPdf(request, Buffer.from(source));
  expect(extracted.scanned).toBe(true);
  expect(extracted.warnings.join(" ")).toMatch(/OCR|machine-readable/i);
  expect(() =>
    reconstructPdf(extracted, "no-selectable-text.pdf", "template", seed()),
  ).toThrow(/OCR|selectable text/i);
});
