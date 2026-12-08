"use client";

import { useState } from "react";
import {
  Check,
  CheckCheck,
  Eye,
  LoaderCircle,
  PencilLine,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { Analysis, Proposal } from "@/lib/ai";
import type { ResumeDocument } from "@/lib/schema";
import {
  reviewTargetLabel,
  reviewTextProblem,
  type ReviewDecision,
} from "@/lib/ai-review";

export default function AISuggestions({
  document,
  analysis,
  decisions,
  activeId,
  text,
  sourceProblem,
  pdfPreview,
  onSelect,
  onText,
  onAccept,
  onReject,
  onPreview,
  onEdit,
}: {
  document: ResumeDocument;
  analysis: Analysis;
  decisions: Record<string, ReviewDecision>;
  activeId: string | null;
  text: string;
  sourceProblem: string | null;
  pdfPreview: boolean;
  onSelect: (id: string) => void;
  onText: (text: string) => void;
  onAccept: (proposal: Proposal, text?: string) => Promise<void>;
  onReject: (id: string) => void;
  onPreview: () => void;
  onEdit: () => void;
}) {
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const proposal = analysis.proposals.find(
    (p) => p.id === activeId && !decisions[p.id],
  );
  const edited = !!proposal && text !== proposal.after;
  const remaining = analysis.proposals.filter((p) => !decisions[p.id]);
  const problem = sourceProblem ?? reviewTextProblem(text);
  async function accept() {
    if (!proposal || applying || problem) return;
    setApplying(true);
    setError("");
    try {
      await onAccept(proposal, edited ? text : undefined);
    } catch (value) {
      setError(
        value instanceof Error ? value.message : "Could not accept this edit.",
      );
    } finally {
      setApplying(false);
    }
  }
  return (
    <section className="ai-suggestions" aria-label="AI suggestions">
      <header className="ai-suggestions-heading">
        <Sparkles size={18} />
        <div>
          <h2>Suggested changes</h2>
          <p>{remaining.length} pending · Your editor stays open</p>
        </div>
      </header>
      <div
        className="ai-suggestions-list"
        aria-label="Suggested resume changes"
      >
        {analysis.proposals.map((p) => (
          <button
            key={p.id}
            data-proposal-axis={
              p.axis ?? (p.profilePlan ? "profile" : "experience")
            }
            aria-pressed={activeId === p.id}
            disabled={applying || !!decisions[p.id]}
            onClick={() => {
              setError("");
              onSelect(p.id);
            }}
          >
            <span>{reviewTargetLabel(document, p)}</span>
            <small>{decisions[p.id] ?? "Suggested edit"}</small>
            {decisions[p.id] === "accepted" && <Check size={13} />}
          </button>
        ))}
      </div>
      <div className="ai-suggestions-body">
        {proposal ? (
          <>
            <p className="ai-suggestions-instruction">
              The highlighted wording is a draft. Edit it here or directly on
              the resume. You can keep editing the rest of your CV.
            </p>
            <label className="control-label" htmlFor="ai-proposed-text">
              Proposed text
            </label>
            <textarea
              id="ai-proposed-text"
              aria-label="Proposed text"
              value={text}
              maxLength={18000}
              rows={7}
              disabled={applying || !!sourceProblem}
              onChange={(e) => {
                setError("");
                onText(e.target.value);
              }}
            />
            <div className="ai-suggestions-meta">
              <span>{edited ? "Edited by you" : "Suggested wording"}</span>
              <button
                disabled={!edited || applying}
                onClick={() => onText(proposal.after)}
              >
                <RotateCcw size={11} />
                Reset wording
              </button>
            </div>
            <p className="ai-suggestions-reason">{proposal.reason}</p>
            <details>
              <summary>Current wording</summary>
              <p>{proposal.before}</p>
            </details>
            <details>
              <summary>Supporting evidence</summary>
              <h4>Job description</h4>
              <p>{proposal.jdEvidence}</p>
              <h4>Your CV</h4>
              <p>{proposal.resumeEvidence}</p>
            </details>
            {proposal.requiresUserConfirmation && (
              <label className="confirm-claim">
                <input
                  type="checkbox"
                  checked={!!confirmed[proposal.id]}
                  onChange={(e) =>
                    setConfirmed((current) => ({
                      ...current,
                      [proposal.id]: e.target.checked,
                    }))
                  }
                />
                I have checked that this wording is accurate.
              </label>
            )}
            {problem && (
              <p className="ai-suggestions-problem" role="status">
                {problem}
              </p>
            )}
            {error && (
              <p className="alert error" role="alert">
                {error}
              </p>
            )}
            <button
              className="subtle-button full"
              onClick={pdfPreview ? onEdit : onPreview}
              disabled={!!problem || applying}
            >
              {pdfPreview ? <PencilLine size={13} /> : <Eye size={13} />}
              {pdfPreview ? "Resume editing" : "Preview suggested PDF"}
            </button>
          </>
        ) : (
          <div className="ai-suggestions-complete">
            <CheckCheck size={25} />
            <h3>
              {remaining.length
                ? "Choose a suggestion"
                : "All changes reviewed"}
            </h3>
            <p>
              {remaining.length
                ? "Select a section above to see the proposed wording on your CV."
                : "Accepted changes are in your tailored variant. Keep editing your resume here."}
            </p>
          </div>
        )}
      </div>
      {proposal && (
        <footer className="ai-suggestions-actions">
          <p>
            <ShieldCheck size={12} />
            Draft text is saved only after you accept.
          </p>
          <div>
            <button
              className="subtle-button"
              aria-label="Reject suggestion"
              disabled={applying}
              onClick={() => {
                setError("");
                onReject(proposal.id);
              }}
            >
              <X size={14} />
              Reject
            </button>
            <button
              className="accept-button"
              aria-label={edited ? "Accept edited text" : "Accept suggestion"}
              disabled={
                applying ||
                !!problem ||
                (proposal.requiresUserConfirmation && !confirmed[proposal.id])
              }
              onClick={() => void accept()}
            >
              {applying ? (
                <LoaderCircle size={14} className="spin" />
              ) : (
                <Check size={14} />
              )}
              {edited ? "Accept edited text" : "Accept suggestion"}
            </button>
          </div>
        </footer>
      )}
    </section>
  );
}
