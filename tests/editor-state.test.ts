import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseSeed } from "../src/lib/seed";
import {
  ResumeDocumentSchema,
  AssetPayloadSchema,
  cloneDocument,
} from "../src/lib/schema";
import { useEditor, duplicateSection } from "../src/lib/store";
const seed = () =>
  parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
beforeEach(() => useEditor.getState().load(seed()));
describe("canonical editor transactions", () => {
  it("coalesces a typing burst and reverses formatting independently", () => {
    const d = useEditor.getState().document!;
    const id = d.header.headline.id;
    const before = d.header.headline.text;
    useEditor.getState().field(id, "A");
    useEditor.getState().field(id, "A new title");
    expect(useEditor.getState().past).toHaveLength(1);
    useEditor.getState().change("Accent", (doc) => {
      doc.theme.accent = "#2F6658";
    });
    useEditor.getState().undo();
    expect(useEditor.getState().document!.theme.accent).toBe("#173B5E");
    expect(useEditor.getState().document!.header.headline.text).toBe(
      "A new title",
    );
    useEditor.getState().undo();
    expect(useEditor.getState().document!.header.headline.text).toBe(before);
    useEditor.getState().redo();
    expect(useEditor.getState().document!.header.headline.text).toBe(
      "A new title",
    );
  });
  it("duplicates semantic sections with distinct stable IDs and keeps source variant independent", () => {
    const original = useEditor.getState().document!;
    duplicateSection(original.sections[3].id);
    const current = useEditor.getState().document!;
    expect(current.sections).toHaveLength(8);
    expect(ResumeDocumentSchema.safeParse(current).success).toBe(true);
    const variant = cloneDocument(current, "Tailored");
    variant.header.name.text = "Different name";
    expect(current.header.name.text).toBe(original.header.name.text);
    expect(variant.id).not.toBe(current.id);
  });
  it("rejects selector and source archive path injection in document and asset IDs", () => {
    const d = seed();
    d.sections[0].id = 'bad"] [data-field="header-name';
    expect(ResumeDocumentSchema.safeParse(d).success).toBe(false);
    expect(
      AssetPayloadSchema.safeParse({
        id: "../../outside",
        mime: "image/png",
        data: "YWJj",
      }).success,
    ).toBe(false);
  });
});
