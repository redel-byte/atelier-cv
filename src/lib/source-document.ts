import { generateLatex } from "./latex";
import type { ResumeDocument } from "./schema";

export function visualFingerprint(doc: ResumeDocument): string {
  const value = JSON.stringify([
    doc.header,
    doc.page,
    doc.theme,
    doc.sections,
    doc.layout,
    doc.templateId,
    doc.assets,
  ]);
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}
export function sourceFromVisual(
  doc: ResumeDocument,
): NonNullable<ResumeDocument["source"]> {
  return {
    code: generateLatex(doc),
    enabled: true,
    autoCompile: true,
    baseFingerprint: visualFingerprint(doc),
    updatedAt: new Date().toISOString(),
  };
}
export function exportLatex(doc: ResumeDocument) {
  return doc.source?.enabled ? doc.source.code : generateLatex(doc);
}
