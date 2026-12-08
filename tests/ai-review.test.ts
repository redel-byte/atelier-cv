import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeJob } from "../src/lib/ai";
import {
  createReviewDocument,
  reviewSourceProblem,
  reviewTargetLabel,
  reviewTextProblem,
} from "../src/lib/ai-review";
import { parseSeed } from "../src/lib/seed";
import { findField } from "../src/lib/schema";
import { sourceFromVisual } from "../src/lib/source-document";

function example() {
  const document = parseSeed(
    readFileSync("fixtures/example_resume.tex", "utf8"),
  );
  const analysis = analyzeJob(
    document,
    "Full Stack Developer\nRequired: React, Node.js, Python, SQL and Docker. Build reliable web applications and APIs.",
  );
  return { document, proposal: analysis.proposals[0]! };
}

describe("independent AI proposal review", () => {
  it("shows proposed wording in a separate resume and keeps the original source and fields intact", () => {
    const { document, proposal } = example();
    document.source = sourceFromVisual(document);
    const before = structuredClone(document);
    const preview = createReviewDocument(document, proposal);
    expect(findField(preview, proposal.fieldId)?.text).toBe(proposal.after);
    expect(preview.source?.enabled).toBe(false);
    expect(preview.source?.code).toBe(document.source.code);
    expect(document).toEqual(before);
    expect(preview.id).toBe(document.id);
    expect(reviewTargetLabel(document, proposal)).toBeTruthy();
  });
  it("lets the user's draft replace only the selected proposed field, including an empty intermediate typing state", () => {
    const { document, proposal } = example();
    const text = "My own revised wording, ready for review.";
    const preview = createReviewDocument(document, proposal, text);
    expect(findField(preview, proposal.fieldId)?.text).toBe(text);
    const unchanged = structuredClone(preview);
    findField(unchanged, proposal.fieldId)!.text = proposal.before;
    expect(unchanged).toEqual(document);
    expect(
      findField(createReviewDocument(document, proposal, ""), proposal.fieldId)
        ?.text,
    ).toBe("");
    expect(reviewTextProblem("")).toMatch(/wording/);
    expect(reviewTextProblem(text)).toBeNull();
  });
  it("does not overwrite stale source text or an unavailable field", () => {
    const { document, proposal } = example();
    findField(document, proposal.fieldId)!.text =
      "A manual edit made after analysis.";
    expect(reviewSourceProblem(document, proposal)).toMatch(
      /changed since analysis/,
    );
    expect(() => createReviewDocument(document, proposal)).toThrow(
      /changed since analysis/,
    );
    expect(
      reviewSourceProblem(document, { ...proposal, fieldId: "missing" }),
    ).toMatch(/no longer available/);
    expect(createReviewDocument(document)).toEqual(document);
  });
  it("bounds manual wording before acceptance and refuses oversized preview drafts", () => {
    const { document, proposal } = example();
    expect(reviewTextProblem(" ")).toMatch(/Add some wording/);
    expect(reviewTextProblem("a".repeat(18_001))).toMatch(/18,000/);
    expect(() =>
      createReviewDocument(document, proposal, "a".repeat(18_001)),
    ).toThrow(/18,000/);
  });
});
