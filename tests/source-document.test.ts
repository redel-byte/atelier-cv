import { afterEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { compileDocument, CompileFailure } from "../src/lib/compile-client";
import { reconstructPdf, type ExtractedPdf } from "../src/lib/import";
import { generateLatex } from "../src/lib/latex";
import { cloneDocument, ResumeDocumentSchema } from "../src/lib/schema";
import { createAnonymousSample, parseSeed } from "../src/lib/seed";
import {
  exportLatex,
  sourceFromVisual,
  visualFingerprint,
} from "../src/lib/source-document";

const seed = () =>
  parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
const customCode = String.raw`\documentclass[a4paper]{article}
\newcommand{\role}[1]{\textbf{#1}}
\begin{document}
\role{Research engineer} — résumé draft
\end{document}
`;
type Storage = {
  request: (
    operation: string,
    args?: Record<string, unknown>,
  ) => Promise<unknown>;
};
const { createStorage } = createRequire(import.meta.url)(
  "../desktop/storage.cjs",
) as { createStorage: (userData: string) => Storage };

afterEach(() => vi.unstubAllGlobals());

describe("canonical editable LaTeX source", () => {
  it("keeps old documents valid and preserves exact source after a disk save and cold reopen", async () => {
    const doc = seed();
    expect(ResumeDocumentSchema.parse(doc).source).toBeUndefined();
    doc.source = {
      ...sourceFromVisual(doc),
      code: customCode,
      autoCompile: false,
    };
    const temporary = await mkdtemp(
      path.join(os.tmpdir(), "atelier-source-test-"),
    );
    try {
      await createStorage(temporary).request("saveDocument", { document: doc });
      const reopened = ResumeDocumentSchema.parse(
        await createStorage(temporary).request("loadActive"),
      );
      expect(reopened.source).toEqual(doc.source);
      expect(exportLatex(reopened)).toBe(customCode);
      const variant = cloneDocument(reopened, "Another role");
      variant.source!.code = "A separate source draft";
      expect(reopened.source!.code).toBe(customCode);
    } finally {
      const resolved = path.resolve(temporary);
      if (
        !resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) ||
        !path.basename(resolved).startsWith("atelier-source-test-")
      )
        throw Error("Unsafe source-test cleanup target.");
      await rm(resolved, { recursive: true, force: true });
    }
  });

  it("exports the selected editing mode without overwriting the other draft", () => {
    const doc = seed();
    const visual = generateLatex(doc);
    doc.source = { ...sourceFromVisual(doc), code: customCode };
    expect(exportLatex(doc)).toBe(customCode);
    doc.source.enabled = false;
    expect(exportLatex(doc)).toBe(visual);
    expect(doc.source.code).toBe(customCode);
    doc.header.headline.text = "Updated visual headline";
    expect(exportLatex(doc)).toContain("Updated visual headline");
    doc.source.enabled = true;
    expect(exportLatex(doc)).toBe(customCode);
  });

  it("detects changed visual content and styling without reporting source typing or autosave metadata as drift", () => {
    const doc = seed();
    const original = visualFingerprint(doc);
    doc.source = sourceFromVisual(doc);
    doc.source.code = customCode;
    doc.source.updatedAt = "2026-11-20T12:00:00.000Z";
    doc.metadata.title = "Renamed workspace";
    doc.metadata.updatedAt = "2026-11-20T12:00:00.000Z";
    expect(visualFingerprint(doc)).toBe(original);
    for (const modify of [
      () => {
        doc.header.headline.text += " changed";
      },
      () => {
        doc.theme.accent = "#2F6658";
      },
      () => {
        doc.sections[0].visible = false;
      },
    ]) {
      const before = visualFingerprint(doc);
      modify();
      expect(visualFingerprint(doc)).not.toBe(before);
    }
  });

  it("never carries an earlier person's raw source into a reconstructed PDF or fictional starter", () => {
    const base = seed();
    base.source = {
      ...sourceFromVisual(base),
      code: "PRIVATE PREVIOUS SOURCE",
    };
    const extracted: ExtractedPdf = {
      pages: [
        {
          width: 595.276,
          height: 841.89,
          links: [],
          images: [],
          lines: [
            {
              text: "SAM EXAMPLE",
              bbox: [20, 18, 400, 44],
              font: "Helvetica-Bold",
              size: 24,
              page: 1,
              confidence: 0.95,
            },
            {
              text: "Software engineer",
              bbox: [20, 50, 400, 62],
              font: "Helvetica",
              size: 10,
              page: 1,
              confidence: 0.95,
            },
            {
              text: "Summary",
              bbox: [20, 100, 400, 114],
              font: "Helvetica-Bold",
              size: 14,
              page: 1,
              confidence: 0.95,
            },
            {
              text: "Builds accessible interfaces.",
              bbox: [20, 124, 400, 136],
              font: "Helvetica",
              size: 10,
              page: 1,
              confidence: 0.95,
            },
          ],
        },
      ],
      warnings: [],
      scanned: false,
    };
    for (const mode of ["template", "preserve"] as const) {
      const imported = reconstructPdf(extracted, "sam.pdf", mode, base);
      expect(imported.source).toBeUndefined();
      expect(exportLatex(imported)).toContain("SAM EXAMPLE");
      expect(exportLatex(imported)).not.toContain("PRIVATE PREVIOUS SOURCE");
    }
    expect(createAnonymousSample(base).source).toBeUndefined();
    expect(base.source.code).toBe("PRIVATE PREVIOUS SOURCE");
  });

  it("compiles exactly the source chosen for export and returns to generated compilation in visual mode", async () => {
    const fetcher = vi
      .fn()
      .mockImplementation(async () =>
        Response.json({
          pdf: "actual-response",
          pages: 1,
          warnings: [],
          tex: customCode,
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    const doc = seed();
    doc.source = { ...sourceFromVisual(doc), code: customCode };
    await compileDocument(doc, []);
    expect(fetcher.mock.calls[0][0]).toBe("/api/compile-source");
    expect(JSON.parse(fetcher.mock.calls[0][1].body).tex).toBe(
      exportLatex(doc),
    );
    doc.source.enabled = false;
    await compileDocument(doc, []);
    expect(fetcher.mock.calls[1][0]).toBe("/api/compile");
    expect(JSON.parse(fetcher.mock.calls[1][1].body).tex).toBeUndefined();
  });

  it("preserves source line diagnostics on a failed compilation for editor navigation", async () => {
    const diagnostics = [
      { severity: "error", message: "Undefined control sequence.", line: 9 },
    ];
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            {
              error: "LaTeX compilation failed.",
              diagnostics,
              log: "main.tex:9: Undefined control sequence.",
            },
            { status: 422 },
          ),
        ),
    );
    const doc = seed();
    doc.source = { ...sourceFromVisual(doc), code: customCode };
    const error = await compileDocument(doc, []).catch(
      (failure: unknown) => failure,
    );
    expect(error).toBeInstanceOf(CompileFailure);
    expect(error).toMatchObject({
      diagnostics,
      log: "main.tex:9: Undefined control sequence.",
    });
  });
});
