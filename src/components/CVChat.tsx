"use client";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Send, Square, Check, X } from "lucide-react";
import { useEditor } from "@/lib/store";
import {
  applyChatDraft,
  type ChatDraft,
  type ChatMessage,
  type EvidenceSource,
} from "@/lib/cv-chat";
import { findField, type ResumeDocument } from "@/lib/schema";
import type { GithubMatch } from "@/lib/github-projects";

type DraftReview = {
  draft: ChatDraft;
  baseline: ResumeDocument;
  sources: EvidenceSource[];
};
export default function CVChat({
  jd,
  configured,
  github,
  githubMcp,
  onSettings,
  onNotice,
}: {
  jd: string;
  configured: boolean | null;
  github: string;
  githubMcp: boolean;
  onSettings: () => void;
  onNotice: (message: string) => void;
}) {
  const doc = useEditor((s) => s.document)!;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<DraftReview | null>(null);
  const [scope, setScope] = useState("");
  const [matches, setMatches] = useState<GithubMatch[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const controller = useRef<AbortController | null>(null);
  const session = useRef(0);
  const conversation = useRef<HTMLDivElement>(null);
  useEffect(() => {
    session.current++;
    controller.current?.abort();
    setMessages([]);
    setReview(null);
    setError("");
    setScope("");
    setMatches([]);
    setWarnings([]);
    setBusy(false);
    return () => {
      session.current++;
      controller.current?.abort();
    };
  }, [doc.id]);
  useEffect(() => {
    conversation.current?.scrollTo({
      top: conversation.current.scrollHeight,
      behavior: "instant",
    });
  }, [messages, busy]);

  function clearConversation() {
    setMessages([]);
    setReview(null);
    setError("");
    setScope("");
    setMatches([]);
    setWarnings([]);
  }

  async function send(text = input) {
    if (busy || !text.trim()) return;
    if (configured === false) {
      onSettings();
      return;
    }
    const baseline = structuredClone(useEditor.getState().document!);
    const next: ChatMessage[] = [
      ...messages,
      { role: "user", content: text.trim() },
    ];
    const requestSession = session.current;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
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
      if (session.current !== requestSession) return;
      const catalog = result.catalog;
      const count = catalog
        ? `${catalog.repositoryCount}${catalog.truncated ? "+" : ""}`
        : "";
      setScope(
        catalog
          ? githubMcp
            ? `GitHub MCP inspected ${catalog.inspected} of ${count} repositories. ${catalog.projects.length} candidates for this job.`
            : `Inspected ${catalog.projects.length} candidate projects from ${count} public repositories.`
          : "",
      );
      if (githubMcp) setMatches(catalog?.projects ?? []);
      setWarnings(result.catalog?.warnings ?? []);
      if (!response.ok)
        throw Error(result.error ?? "Chat failed. Please try again.");
      setMessages([
        ...next,
        { role: "assistant", content: result.draft.reply },
      ]);
      if (result.draft.edits.length || result.draft.projects.length)
        setReview({ draft: result.draft, baseline, sources: result.sources });
      else setReview(null);
    } catch (e) {
      if (session.current !== requestSession) return;
      setInput(text);
      setError(
        e instanceof Error && e.name === "AbortError"
          ? "Request stopped. Your resume has not changed."
          : e instanceof Error
            ? e.message
            : "Chat failed.",
      );
    } finally {
      if (session.current === requestSession) setBusy(false);
    }
  }
  function decide(id: string, accept: boolean) {
    if (!review) return;
    try {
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
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not apply this draft.");
    }
  }
  return (
    <section className="cv-chat" aria-label="Chat with your CV assistant">
      <div className="cv-chat-heading">
        <strong>Let’s work on your CV</strong>
        {messages.length > 0 && (
          <button
            className="text-button"
            disabled={busy}
            onClick={clearConversation}
          >
            New chat
          </button>
        )}
      </div>
      <p className="help-text">
        Discuss improvements, add facts, or ask for a complete rewrite for the
        job description. Your current CV and conversation guide every reply.
      </p>
      <div
        ref={conversation}
        className="cv-chat-messages"
        role="log"
        aria-label="CV conversation"
        aria-live="polite"
        aria-busy={busy}
      >
        {messages.map((message, index) => (
          <div className={`cv-chat-message ${message.role}`} key={index}>
            <small>{message.role === "user" ? "You" : "CV assistant"}</small>
            <p>{message.content}</p>
          </div>
        ))}
        {busy && (
          <p className="cv-chat-working" role="status">
            <LoaderCircle size={15} className="spin" /> Reading evidence and
            preparing your response…
          </p>
        )}
      </div>
      {scope && <p className="help-text">{scope}</p>}
      {matches.length > 0 && (
        <details className="evidence">
          <summary>GitHub repository candidates</summary>
          <ul>
            {matches.map((project) => (
              <li key={project.id}>
                <a href={project.url} target="_blank" rel="noreferrer">
                  {project.name}
                </a>
                {project.private && " (private)"}
                {project.technologies.length > 0 &&
                  ` · ${project.technologies.join(", ")}`}
              </li>
            ))}
          </ul>
        </details>
      )}
      {warnings.length > 0 && (
        <details className="evidence">
          <summary>GitHub evidence availability</summary>
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </details>
      )}
      {review && (
        <div className="cv-chat-review">
          <strong>Review your CV revision</strong>
          <p>
            {review.draft.edits.length} rewritten fields ·{" "}
            {review.draft.projects.length} selected projects
          </p>
          <p className="help-text">
            Check wording, factual accuracy and your own contributions. You can
            edit the draft below or request refinements in chat.
          </p>
          {review.draft.edits.map((edit, index) => (
            <details key={edit.fieldId} open>
              <summary>
                {review.baseline.sections.find((s) =>
                  s.entries.some((e) =>
                    [e.body, ...(e.bullets ?? [])].some(
                      (f) => f?.id === edit.fieldId,
                    ),
                  ),
                )?.title.text ?? "CV text"}
              </summary>
              <div className="diff-before">
                <small>Current</small>
                <p>{findField(review.baseline, edit.fieldId)?.text}</p>
              </div>
              <label className="control-label" htmlFor={`chat-edit-${index}`}>
                Proposed wording
              </label>
              <textarea
                id={`chat-edit-${index}`}
                value={edit.after}
                rows={4}
                maxLength={6000}
                onChange={(event) =>
                  setReview(
                    (previous) =>
                      previous && {
                        ...previous,
                        draft: {
                          ...previous.draft,
                          edits: previous.draft.edits.map((item, i) =>
                            i === index
                              ? { ...item, after: event.target.value }
                              : item,
                          ),
                        },
                      },
                  )
                }
              />
              <p>{edit.reason}</p>
              <details className="evidence">
                <summary>Supporting evidence</summary>
                {edit.evidence.map((citation, i) => (
                  <blockquote key={i}>{citation.quote}</blockquote>
                ))}
              </details>
              <div className="proposal-actions">
                <button
                  className="subtle-button"
                  disabled={busy}
                  onClick={() => decide(edit.fieldId, false)}
                >
                  <X size={14} /> Refuse
                </button>
                <button
                  className="accept-button"
                  disabled={busy}
                  onClick={() => decide(edit.fieldId, true)}
                >
                  <Check size={14} /> Accept
                </button>
              </div>
            </details>
          ))}
          {review.draft.projects.map((project, index) => {
            const source = review.sources.find(
              (s) => s.id === project.repositoryId,
            );
            return (
              <div className="cv-chat-project" key={project.repositoryId}>
                <a href={source?.url} target="_blank" rel="noreferrer">
                  {project.repositoryId}
                </a>
                {source?.private && (
                  <p className="help-text">
                    Private repository. Applying adds the project title and
                    description without its GitHub link.
                  </p>
                )}
                {source?.fork && (
                  <p className="help-text">
                    Fork: verify your contribution before including it.
                  </p>
                )}
                <p>{project.reason}</p>
                {project.bullets.map((bullet, bulletIndex) => (
                  <textarea
                    key={bulletIndex}
                    aria-label={`${project.repositoryId} bullet ${bulletIndex + 1}`}
                    value={bullet}
                    rows={3}
                    maxLength={1200}
                    onChange={(event) =>
                      setReview(
                        (previous) =>
                          previous && {
                            ...previous,
                            draft: {
                              ...previous.draft,
                              projects: previous.draft.projects.map(
                                (item, i) =>
                                  i === index
                                    ? {
                                        ...item,
                                        bullets: item.bullets.map((text, j) =>
                                          j === bulletIndex
                                            ? event.target.value
                                            : text,
                                        ),
                                      }
                                    : item,
                              ),
                            },
                          },
                      )
                    }
                  />
                ))}
                <details className="evidence">
                  <summary>Repository evidence</summary>
                  {project.evidence.map((citation, i) => (
                    <blockquote key={i}>{citation.quote}</blockquote>
                  ))}
                </details>
                <div className="proposal-actions">
                  <button
                    className="subtle-button"
                    disabled={busy}
                    onClick={() => decide(project.repositoryId, false)}
                  >
                    <X size={14} /> Refuse
                  </button>
                  <button
                    className="accept-button"
                    disabled={busy}
                    onClick={() => decide(project.repositoryId, true)}
                  >
                    <Check size={14} /> Accept
                  </button>
                </div>
              </div>
            );
          })}
          {review.baseline.source?.enabled && (
            <p className="help-card">
              Applying activates the visual resume for PDF export. Your custom
              LaTeX is preserved separately.
            </p>
          )}
        </div>
      )}
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label className="control-label" htmlFor="cv-chat-message">
          Message your CV assistant
        </label>
        <textarea
          id="cv-chat-message"
          placeholder="Find my strongest projects for this job and rewrite my profile and experience professionally…"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          rows={4}
          maxLength={12000}
          disabled={busy}
        />
        <div className="cv-chat-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={busy || !input.trim()}
          >
            <Send size={14} /> Send message
          </button>
          {busy && (
            <button
              type="button"
              className="subtle-button"
              onClick={() => controller.current?.abort()}
            >
              <Square size={13} /> Stop
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
