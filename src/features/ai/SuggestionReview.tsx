import { Check, Github, LoaderCircle, ScanText, X } from "lucide-react";
import type { ReactNode } from "react";
import type { ReviewDecision } from "@/lib/ai-review";
import { fieldSection, findField } from "@/lib/schema";
import type { CVChatSession } from "./useCVChat";

export function SuggestionStatus({ decision }: { decision: ReviewDecision }) {
  return (
    <span className="suggestion-status" data-decision={decision}>
      {decision === "accepted" ? "Accepted" : "Rejected"}
    </span>
  );
}

export function SuggestionActions({
  disabled = false,
  acceptDisabled = false,
  target = "suggestion",
  acceptText = "Accept",
  acceptLabel,
  applying = false,
  onAccept,
  onReject,
  children,
}: {
  disabled?: boolean;
  acceptDisabled?: boolean;
  target?: string;
  acceptText?: string;
  acceptLabel?: string;
  applying?: boolean;
  onAccept: () => void;
  onReject: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="proposal-actions">
      {children}
      <button
        className="subtle-button"
        disabled={disabled}
        aria-label={`Reject ${target}`}
        onClick={onReject}
      >
        <X size={14} /> Reject
      </button>
      <button
        className="accept-button"
        disabled={disabled || acceptDisabled}
        aria-label={acceptLabel ?? `Accept ${target}`}
        onClick={onAccept}
      >
        {applying ? (
          <LoaderCircle size={14} className="spin" />
        ) : (
          <Check size={14} />
        )}{" "}
        {acceptText}
      </button>
    </div>
  );
}

export function SuggestionCard({
  title,
  repository = false,
  decision,
  children,
}: {
  title: string;
  repository?: boolean;
  decision?: ReviewDecision;
  children: ReactNode;
}) {
  return (
    <article className="suggestion-card">
      <header className="suggestion-card-header">
        {repository ? <Github size={16} /> : <ScanText size={16} />}
        <h4>{title}</h4>
        {decision && <SuggestionStatus decision={decision} />}
      </header>
      {children}
    </article>
  );
}

export function SuggestionEvidence({
  children,
  label = "Supporting evidence",
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <details className="suggestion-evidence">
      <summary>{label}</summary>
      {children}
    </details>
  );
}

export function ChatSuggestions({ chat }: { chat: CVChatSession }) {
  const { review, reviewed, sending, reviewError, updateDraft, decide } = chat;
  if (!review && !reviewed.length) return null;
  return (
    <section className="suggestion-group" aria-label="Chat suggestions">
      <h3>Chat suggestions</h3>
      {review?.draft.edits.map((edit) => (
        <SuggestionCard
          key={edit.fieldId}
          title={
            fieldSection(review.baseline, edit.fieldId)?.title.text ??
            "Resume text"
          }
        >
          <div className="suggestion-wording">
            <h5>Current wording</h5>
            <p>{findField(review.baseline, edit.fieldId)?.text}</p>
          </div>
          <label className="control-label">
            Proposed wording
            <textarea
              value={edit.after}
              rows={4}
              maxLength={6000}
              disabled={!!sending}
              onChange={(event) => {
                const after = event.target.value;
                updateDraft((draft) => ({
                  ...draft,
                  edits: draft.edits.map((item) =>
                    item.fieldId === edit.fieldId ? { ...item, after } : item,
                  ),
                }));
              }}
            />
          </label>
          <p>{edit.reason}</p>
          <SuggestionEvidence>
            {edit.evidence.map((citation, index) => (
              <blockquote key={index}>{citation.quote}</blockquote>
            ))}
          </SuggestionEvidence>
          <SuggestionActions
            disabled={!!sending}
            acceptDisabled={!edit.after.trim()}
            onAccept={() => decide(edit.fieldId, true)}
            onReject={() => decide(edit.fieldId, false)}
          />
        </SuggestionCard>
      ))}
      {review?.draft.projects.map((project) => {
        const source = review.sources.find(
          (item) => item.id === project.repositoryId,
        );
        return (
          <SuggestionCard
            key={project.repositoryId}
            title={project.repositoryId}
            repository
          >
            {source?.private && (
              <p className="help-text">
                Private repository. The resume will include its title and
                description.
              </p>
            )}
            {source?.fork && (
              <p className="help-text">
                Verify your contribution to this fork before including it.
              </p>
            )}
            <p>{project.reason}</p>
            {project.bullets.map((bullet, bulletIndex) => (
              <label className="control-label" key={bulletIndex}>
                {`Proposed bullet ${bulletIndex + 1}`}
                <textarea
                  aria-label={`${project.repositoryId} bullet ${bulletIndex + 1}`}
                  value={bullet}
                  rows={3}
                  maxLength={1200}
                  disabled={!!sending}
                  onChange={(event) => {
                    const text = event.target.value;
                    updateDraft((draft) => ({
                      ...draft,
                      projects: draft.projects.map((item) =>
                        item.repositoryId === project.repositoryId
                          ? {
                              ...item,
                              bullets: item.bullets.map((value, index) =>
                                index === bulletIndex ? text : value,
                              ),
                            }
                          : item,
                      ),
                    }));
                  }}
                />
              </label>
            ))}
            <SuggestionEvidence label="Repository evidence">
              {project.evidence.map((citation, index) => (
                <blockquote key={index}>{citation.quote}</blockquote>
              ))}
              {source?.url && (
                <a href={source.url} target="_blank" rel="noreferrer">
                  Open on GitHub
                </a>
              )}
            </SuggestionEvidence>
            <SuggestionActions
              disabled={!!sending}
              acceptDisabled={project.bullets.some((bullet) => !bullet.trim())}
              target={project.repositoryId}
              onAccept={() => decide(project.repositoryId, true)}
              onReject={() => decide(project.repositoryId, false)}
            />
          </SuggestionCard>
        );
      })}
      {review?.baseline.source?.enabled && (
        <p className="help-text">
          Accepting a change activates the visual resume for PDF export and
          keeps the custom LaTeX draft.
        </p>
      )}
      {reviewError && (
        <p className="alert error" role="alert">
          {reviewError}
        </p>
      )}
      {reviewed.length > 0 && (
        <ul
          className="suggestion-reviewed"
          aria-label="Reviewed chat suggestions"
        >
          {reviewed.map(({ label, decision }, index) => (
            <li key={index}>
              {label}
              <SuggestionStatus decision={decision} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
