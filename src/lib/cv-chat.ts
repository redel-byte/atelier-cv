import { z } from "zod";
import { sectionForField, sectionWordingProblem } from "./section-editing";
import { matchingProjectTechnologies, projectTechnologies } from "./github-projects";
import {
  findField,
  ResumeDocumentSchema,
  uid,
  type ResumeDocument,
} from "./schema";

const CitationSchema = z.object({
  sourceId: z.string().max(200),
  quote: z.string().min(3).max(3000),
});
export const ChatDraftSchema = z.object({
  reply: z.string().min(1).max(12000),
  edits: z
    .array(
      z.object({
        fieldId: z.string(),
        after: z.string().min(1).max(6000),
        reason: z.string().min(1).max(1500),
        evidence: z.array(CitationSchema).min(1).max(8),
      }),
    )
    .max(40)
    .default([]),
  projects: z
    .array(
      z.object({
        repositoryId: z.string(),
        reason: z.string().min(1).max(1500),
        bullets: z.array(z.string().min(1).max(1200)).min(1).max(4),
        evidence: z.array(CitationSchema).min(1).max(8),
      }),
    )
    .max(4)
    .default([]),
});
export type ChatDraft = z.infer<typeof ChatDraftSchema>;
export type ChatMessage = { role: "user" | "assistant"; content: string };
export type EvidenceSource = {
  id: string;
  text: string;
  url?: string;
  name?: string;
  fork?: boolean;
  private?: boolean;
};

export function editableFields(doc: ResumeDocument) {
  return doc.sections
    .filter((s) => s.visible && s.type !== "education" && s.type !== "languages")
    .flatMap((s) =>
      s.entries.flatMap((entry) =>
        [entry.body, ...(entry.bullets ?? [])]
          .filter((f) => !!f)
          .map((f) => ({
            id: f!.id,
            text: f!.text,
            section: s.title.text,
            sectionType: s.type,
            entry: entry.title?.text ?? "",
          })),
      ),
    );
}

export function validateChatDraft(
  draft: ChatDraft,
  doc: ResumeDocument,
  sources: EvidenceSource[],
) {
  const sourceMap = new Map(sources.map((s) => [s.id, s]));
  const ids = new Set<string>();
  function check(text: string, citations: z.infer<typeof CitationSchema>[]) {
    for (const citation of citations)
      if (!sourceMap.get(citation.sourceId)?.text.includes(citation.quote))
        throw Error(
          "The AI cited evidence that could not be verified. Please ask it to retry.",
        );
    const evidence = citations
      .map((c) => sourceMap.get(c.sourceId)!.text)
      .join("\n");
    const supported = new Set(matchingProjectTechnologies(evidence, text));
    if (projectTechnologies(text).some((term) => !supported.has(term)))
      throw Error("The proposed technology is not supported by the cited evidence.");
    const numbers = text.match(/\d+(?:[.,]\d+)?\s*%?/g) ?? [];
    if (numbers.some((number) => !evidence.includes(number)))
      throw Error(
        "The AI introduced an unsupported number. Please ask it to retry without invented metrics.",
      );
    for (const claim of [
      "senior",
      "expert",
      "certified",
      "principal",
      "fluent",
      "bilingual",
    ])
      if (
        new RegExp(`\\b${claim}\\b`, "i").test(text) &&
        !new RegExp(`\\b${claim}\\b`, "i").test(evidence)
      )
        throw Error(
          "The AI introduced an unsupported qualification. Please ask it to retry.",
        );
  }
  const editable = new Set(editableFields(doc).map((f) => f.id));
  for (const edit of draft.edits) {
    if (!editable.has(edit.fieldId) || ids.has(edit.fieldId))
      throw Error("The AI targeted an unavailable or duplicate field.");
    ids.add(edit.fieldId);
    const wordingProblem = sectionWordingProblem(doc, edit.fieldId, edit.after);
    if (wordingProblem) throw Error(wordingProblem);
    const target = sectionForField(doc, edit.fieldId);
    if (target?.section.type === "projects" || target?.section.type === "experience") {
      const { entry } = target;
      const sameEntry = new Set([entry.title, entry.subtitle, entry.body, ...(entry.bullets ?? [])].map((field) => field?.id));
      if (edit.evidence.some((citation) => {
        if (sameEntry.has(citation.sourceId)) return false;
        const repo = sourceMap.get(citation.sourceId);
        return target.section.type !== "projects" || !repo?.url || ![entry.title, entry.subtitle, entry.body].some((field) =>
          field?.url?.replace(/\/$/, "").toLowerCase() === repo.url!.replace(/\/$/, "").toLowerCase());
      }))
        throw Error("Project and experience edits must cite the same entry.");
    }
    check(edit.after, edit.evidence);
  }
  const repos = new Set<string>();
  for (const project of draft.projects) {
    if (
      !sourceMap.get(project.repositoryId)?.url ||
      repos.has(project.repositoryId)
    )
      throw Error("The AI selected an unknown or duplicate repository.");
    repos.add(project.repositoryId);
    if (!project.evidence.every((c) => c.sourceId === project.repositoryId))
      throw Error(
        "Project descriptions must cite their own repository evidence.",
      );
    check(project.bullets.join("\n"), project.evidence);
  }
  return draft;
}

/** Apply one reviewed draft atomically. Source code stays separate; visual output becomes active. */
export function applyChatDraft(
  current: ResumeDocument,
  baseline: ResumeDocument,
  draft: ChatDraft,
  sources: EvidenceSource[],
  projectMode: "replace" | "merge" = "replace",
) {
  if (
    current.id !== baseline.id ||
    JSON.stringify(current) !== JSON.stringify(baseline)
  )
    throw Error(
      "Your resume changed after this draft. Send another message to refresh the proposed changes.",
    );
  validateChatDraft(draft, current, sources);
  const next = structuredClone(current);
  for (const edit of draft.edits)
    findField(next, edit.fieldId)!.text = edit.after;
  if (draft.projects.length) {
    let section = next.sections.find((s) => s.type === "projects" && s.visible);
    if (!section) {
      section = {
        id: uid(),
        type: "projects",
        title: {
          id: uid(),
          text: next.metadata.language.startsWith("fr")
            ? "Projets"
            : "Projects",
        },
        visible: true,
        locked: false,
        entries: [],
      };
      next.sections.push(section);
    }
    section.visible = true;
    const entries = draft.projects.map((project) => {
      const source = sources.find((s) => s.id === project.repositoryId)!;
      return {
        id: uid(),
        kind: "project" as const,
        title: {
          id: uid(),
          text: source.name ?? project.repositoryId,
          url: source.private ? undefined : source.url,
        },
        bullets: project.bullets.map((text) => ({ id: uid(), text })),
      };
    });
    if (projectMode === "replace") section.entries = entries;
    else
      for (const entry of entries) {
        const existing = section.entries.find(
          (item) =>
            (entry.title.url && item.title?.url === entry.title.url) ||
            item.title?.text.toLowerCase() === entry.title.text.toLowerCase(),
        );
        if (existing) existing.bullets = entry.bullets;
        else section.entries.push(entry);
      }
  }
  if (next.source) next.source.enabled = false;
  return ResumeDocumentSchema.parse(next);
}
