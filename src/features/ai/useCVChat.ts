"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEditor } from "@/lib/store";
import {
  applyChatDraft,
  type ChatDraft,
  type ChatMessage,
  type EvidenceSource,
} from "@/lib/cv-chat";
import { fieldSection, type ResumeDocument } from "@/lib/schema";
import type { GithubMatch } from "@/lib/github-projects";
import type { ReviewDecision } from "@/lib/ai-review";

type DraftReview = {
  draft: ChatDraft;
  baseline: ResumeDocument;
  sources: EvidenceSource[];
};

export function useCVChat({
  documentId,
  providerDestination,
  jd,
  configured,
  github,
  githubMcp,
  onSettings,
  onNotice,
}: {
  documentId: string;
  providerDestination: string | null;
  jd: string;
  configured: boolean | null;
  github: string;
  githubMcp: boolean;
  onSettings: () => void;
  onNotice: (message: string) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState("");
  const [requestError, setRequestError] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [review, setReview] = useState<DraftReview | null>(null);
  const [reviewed, setReviewed] = useState<
    Array<{ label: string; decision: ReviewDecision }>
  >([]);
  const [evidence, setEvidence] = useState<{
    contextKey: string;
    scope: string;
    matches: GithubMatch[];
    warnings: string[];
  } | null>(null);
  const [reportedModel, setReportedModel] = useState("");
  const controller = useRef<AbortController | null>(null);
  const session = useRef(0);
  const contextKey = JSON.stringify([githubMcp, github.trim()]);
  const currentEvidence = evidence?.contextKey === contextKey ? evidence : null;
  const githubScope = githubMcp ? "mcp" : github.trim().toLowerCase();
  const previousContext = useRef({ providerDestination, githubScope });

  function clearConversation(nextPrompt = "") {
    setMessages([]);
    setInput(nextPrompt);
    setReview(null);
    setReviewed([]);
    setRequestError("");
    setReviewError("");
    setEvidence(null);
  }

  useEffect(() => {
    clearConversation();
    setSending("");
    return () => {
      session.current++;
      controller.current?.abort();
      controller.current = null;
    };
  }, [documentId]);

  useLayoutEffect(() => {
    const previous = previousContext.current;
    previousContext.current = { providerDestination, githubScope };
    const changedProvider =
      previous.providerDestination !== null &&
      previous.providerDestination !== providerDestination;
    const changedEvidence =
      previous.githubScope !== "" && previous.githubScope !== githubScope;
    if (!changedProvider && !changedEvidence) return;

    // Earlier replies and pending drafts can contain evidence from the previous scope.
    session.current++;
    controller.current?.abort();
    controller.current = null;
    clearConversation(input || sending);
    setSending("");
    if (changedProvider) setReportedModel("");
    if (messages.length || review || sending)
      onNotice(
        "Started a new chat to keep earlier messages and drafts out of the new context.",
      );
  }, [providerDestination, githubScope]);

  async function send() {
    if (controller.current || !input.trim()) return;
    if (configured === false) {
      onSettings();
      return;
    }
    const baseline = structuredClone(useEditor.getState().document!);
    const text = input;
    const next: ChatMessage[] = [
      ...messages,
      { role: "user", content: text.trim() },
    ];
    const requestSession = session.current;
    const abort = new AbortController();
    controller.current = abort;
    setSending(text.trim());
    setRequestError("");
    setInput("");
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          document: baseline,
          jd,
          github: githubMcp ? "" : github,
          githubMcp,
          messages: next.slice(-23),
          previousDraft: review?.draft,
        }),
      });
      const result = await response.json();
      if (
        session.current !== requestSession ||
        useEditor.getState().document?.id !== baseline.id
      )
        return;
      const catalog = result.catalog;
      const count = catalog
        ? `${catalog.repositoryCount}${catalog.truncated ? "+" : ""}`
        : "";
      setEvidence(
        catalog
          ? {
              contextKey,
              scope: githubMcp
                ? `GitHub MCP inspected ${catalog.inspected} of ${count} repositories. ${catalog.projects.length} candidates for this job.`
                : `Inspected ${catalog.projects.length} candidate projects from ${count} public repositories.`,
              matches: githubMcp ? (catalog.projects ?? []) : [],
              warnings: catalog.warnings ?? [],
            }
          : null,
      );
      if (!response.ok)
        throw Error(result.error ?? "Chat failed. Please try again.");
      setReportedModel(result.model || "");
      setMessages([
        ...next,
        { role: "assistant", content: result.draft.reply },
      ]);
      setReview(
        result.draft.edits.length || result.draft.projects.length
          ? { draft: result.draft, baseline, sources: result.sources }
          : null,
      );
      setReviewError("");
    } catch (e) {
      if (session.current !== requestSession) return;
      setInput(text);
      setRequestError(
        e instanceof Error && e.name === "AbortError"
          ? "Request stopped. Your resume is ready for your next message."
          : e instanceof Error
            ? e.message
            : "Chat failed.",
      );
    } finally {
      if (session.current === requestSession) {
        setSending("");
        controller.current = null;
      }
    }
  }

  function decide(id: string, accept: boolean) {
    if (!review || controller.current) return;
    try {
      const isEdit = review.draft.edits.some((edit) => edit.fieldId === id);
      if (accept) {
        const next = applyChatDraft(
          useEditor.getState().document!,
          review.baseline,
          {
            ...review.draft,
            edits: review.draft.edits.filter((item) => item.fieldId === id),
            projects: review.draft.projects.filter(
              (item) => item.repositoryId === id,
            ),
          },
          review.sources,
          "merge",
        );
        useEditor
          .getState()
          .change("Accept CV chat suggestion", (doc) =>
            Object.assign(doc, next),
          );
        onNotice(
          "Suggestion accepted. Use Undo to restore the previous version.",
        );
      }
      const edits = review.draft.edits.filter((item) => item.fieldId !== id);
      const projects = review.draft.projects.filter(
        (item) => item.repositoryId !== id,
      );
      setReview(
        edits.length || projects.length
          ? {
              ...review,
              draft: { ...review.draft, edits, projects },
              baseline: accept
                ? structuredClone(useEditor.getState().document!)
                : review.baseline,
            }
          : null,
      );
      setReviewed((current) => [
        ...current,
        {
          label: isEdit
            ? (fieldSection(review.baseline, id)?.title.text ?? "Resume text")
            : id,
          decision: accept ? "accepted" : "rejected",
        },
      ]);
      setReviewError("");
    } catch (e) {
      setReviewError(
        e instanceof Error ? e.message : "Could not apply this draft.",
      );
    }
  }

  function updateDraft(update: (draft: ChatDraft) => ChatDraft) {
    setReview(
      (current) => current && { ...current, draft: update(current.draft) },
    );
    setReviewError("");
  }

  return {
    messages,
    input,
    setInput,
    sending,
    requestError,
    reviewError,
    review,
    reviewed,
    scope: currentEvidence?.scope ?? "",
    matches: currentEvidence?.matches ?? [],
    warnings: currentEvidence?.warnings ?? [],
    reportedModel,
    send,
    stop: () => controller.current?.abort(),
    clearConversation: () => clearConversation(),
    decide,
    updateDraft,
  };
}

export type CVChatSession = ReturnType<typeof useCVChat>;
