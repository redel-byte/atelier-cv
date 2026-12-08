import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allFields, ResumeDocumentSchema } from "../src/lib/schema";
import { createAnonymousSample, parseSeed } from "../src/lib/seed";

const example = readFileSync("fixtures/example_resume.tex", "utf8");

describe("fictional application starter", () => {
  it("retains the French A4 layout with wholly fictional editable content", () => {
    const doc = parseSeed(example);
    expect(ResumeDocumentSchema.safeParse(doc).success).toBe(true);
    expect(doc.header.name.text).toBe("ALEX MORGAN");
    expect(doc.page).toEqual({
      format: "A4",
      marginsMm: { top: 5, right: 8, bottom: 5, left: 8 },
    });
    expect(doc.sections.map((s) => s.entries.length)).toEqual([
      1, 11, 1, 3, 2, 1, 1,
    ]);
    const urls = allFields(doc).flatMap((item) => (item.url ? [item.url] : []));
    expect(urls).toHaveLength(7);
    expect(
      urls.every((url) =>
        /^(?:https:\/\/example\.com\/|mailto:[^@]+@example\.com$|tel:\+12025550142$)/.test(
          url,
        ),
      ),
    ).toBe(true);
    expect(doc.sections[0].entries[0].body?.text).toContain("fictif");
    expect(
      doc.sections[3].entries.every((e) =>
        e.title?.url?.startsWith("https://example.com/"),
      ),
    ).toBe(true);
    expect(doc.header.contacts[0].url).toBe("mailto:alex.morgan@example.com");
  });

  it("does not inherit private content or provenance in an anonymous factory", () => {
    const privateDocument = parseSeed(example);
    privateDocument.header.name.text = "PRIVATE TEST PERSON";
    privateDocument.header.contacts[0].text = "private-source@example.test";
    privateDocument.header.contacts[0].url =
      "mailto:private-source@example.test";
    privateDocument.sections[0].entries[0].body!.text =
      "Private source biography";
    privateDocument.header.name.provenance = {
      page: 1,
      bbox: [10, 20, 30, 40],
      confidence: 1,
    };
    privateDocument.importSource = {
      name: "Private uploaded resume.pdf",
      mode: "preserve",
      warnings: ["private metadata"],
    };
    const sample = createAnonymousSample(privateDocument);
    expect(JSON.stringify(sample)).not.toMatch(
      /private test person|private-source|private source biography/i,
    );
    expect(sample.importSource).toBeUndefined();
    expect(allFields(sample).every((field) => !field.provenance)).toBe(true);
    expect(sample.sections.map((s) => s.entries.length)).toEqual([
      1, 11, 1, 3, 2, 1, 1,
    ]);
    expect(privateDocument.header.name.text).toBe("PRIVATE TEST PERSON");
    expect(privateDocument.header.contacts[0].url).toBe(
      "mailto:private-source@example.test",
    );
  });

  it("loads and packages only the fictional runtime starter", () => {
    const page = readFileSync("src/app/page.tsx", "utf8");
    expect(page).toContain("fixtures/example_resume.tex");
    expect(page).not.toContain("fixtures/default_resume.tex");
    const packaging = readFileSync("scripts/package-standalone.mjs", "utf8");
    expect(packaging).toContain("fixtures/example_resume.tex");
    expect(packaging).not.toMatch(/cp\(\s*["']fixtures\/default_resume\.tex/);
    expect(packaging).toMatch(
      /rm\s*\(\s*path\.join\(output,\s*["\']fixtures\/default_resume\.tex["\']/,
    );
  });
});
