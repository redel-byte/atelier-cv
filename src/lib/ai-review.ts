import type { Proposal } from "./ai";
import { fieldSection, findField, type ResumeDocument } from "./schema";

export type ReviewDecision = "accepted" | "rejected";

export function reviewTextProblem(text: string): string | null {
  if (!text.trim()) return "Add some wording before accepting this edit.";
  if (text.length > 18_000)
    return "Keep the proposed wording within 18,000 characters.";
  return null;
}

export function reviewTargetLabel(
  document: ResumeDocument,
  proposal: Proposal,
) {
  return fieldSection(document, proposal.fieldId)?.title.text ?? "Resume text";
}

export function reviewSourceProblem(
  document: ResumeDocument,
  proposal: Proposal,
): string | null {
  const field = findField(document, proposal.fieldId);
  if (!field) return "This resume field is no longer available. Analyze again.";
  if (field.text !== proposal.before)
    return "This field has changed since analysis. Analyze again before accepting.";
  return null;
}

/** A proposed preview is an independent document; it is never an editor mutation. */
export function createReviewDocument(
  current: ResumeDocument,
  proposal?: Proposal,
  text = proposal?.after,
): ResumeDocument {
  const draft = structuredClone(current);
  if (draft.source) draft.source.enabled = false;
  if (!proposal) return draft;
  const problem = reviewSourceProblem(current, proposal);
  if (problem) throw Error(problem);
  if (text === undefined || text.length > 18_000)
    throw Error("Keep the proposed wording within 18,000 characters.");
  // An empty draft can be displayed while typing; acceptance checks it separately.
  findField(draft, proposal.fieldId)!.text = text;
  return draft;
}
