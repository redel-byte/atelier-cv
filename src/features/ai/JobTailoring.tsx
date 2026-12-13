import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Github,
  LoaderCircle,
  ScanText,
  Sparkles,
} from "lucide-react";
import AssistantAssessment from "@/components/AssistantAssessment";
import type { ReviewDecision } from "@/lib/ai-review";
import type { PublicAISettings } from "@/lib/ai-settings-types";
import { evidenceLabel, type EvidenceContext } from "./GitHubContext";
import type { JobAnalysis, TailoringSession } from "./useJobTailoring";

function KeywordEvidence({ analysis }: { analysis: JobAnalysis }) {
  return (
    <details className="analysis-summary">
      <summary>Keyword evidence</summary>
      <div className="coverage-row">
        <strong>{analysis.coverage}%</strong>
        <span>
          Documented keyword coverage{" "}
          <small>Based on recognized keywords in the job description</small>
        </span>
      </div>
      <div className="coverage-track" aria-hidden="true">
        <i style={{ width: `${analysis.coverage}%` }} />
      </div>
      <ul className="keyword-list">
        {analysis.keywords.map((keyword) => (
          <li
            key={keyword.term}
            className={`keyword ${keyword.matched ? "match" : keyword.related ? "related" : "gap"}`}
          >
            {keyword.matched && <Check size={12} />}
            <strong>{keyword.term}</strong>
            <span>
              {keyword.matched
                ? "Documented"
                : keyword.related
                  ? "Related"
                  : "Missing"}
            </span>
            {keyword.evidence && <small>{keyword.evidence}</small>}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function JobTailoring({
  tailoring,
  evidence,
  engine,
  configured,
  active,
  applying,
  decisions,
  onEvidence,
  onReview,
  onFocusProposal,
}: {
  tailoring: TailoringSession;
  evidence: EvidenceContext;
  engine: PublicAISettings | null;
  configured: boolean | null;
  active: boolean;
  applying: boolean;
  decisions: Record<string, ReviewDecision>;
  onEvidence: () => void;
  onReview: () => void;
  onFocusProposal?: (id: string) => void;
}) {
  const { jd, setJd, busy, elapsed, error, result, analyze } = tailoring;
  const [editing, setEditing] = useState(false);
  const [useModel, setUseModel] = useState(true);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const description = useRef<HTMLTextAreaElement>(null);
  const analysis = result?.analysis;
  const useProvider = configured !== false && useModel;
  const reviewedCount = analysis
    ? analysis.proposals.length + (analysis.projects?.suggestions.length ?? 0)
    : 0;
  useEffect(() => {
    if (analysis && active) resultsHeading.current?.focus();
  }, [analysis]);

  return (
    <section className="ai-form-stack" aria-label="Job tailoring workflow">
      {analysis && !editing ? (
        <>
          <header className="ai-block-header">
            <div>
              <h2 ref={resultsHeading} tabIndex={-1}>
                Analysis results
              </h2>
              <p className="help-text">
                {analysis.role} ·{" "}
                {analysis.provider === "local"
                  ? "Resume evidence"
                  : `Analyzed with ${analysis.provider}`}
              </p>
            </div>
            <button
              className="subtle-button"
              onClick={() => {
                setEditing(true);
                requestAnimationFrame(() => description.current?.focus());
              }}
            >
              Edit job description
            </button>
          </header>
          {reviewedCount > 0 && (
            <button className="primary-button" onClick={onReview}>
              Review suggestions <ArrowRight size={15} />
            </button>
          )}
          {analysis.assessment && (
            <AssistantAssessment
              assessment={analysis.assessment}
              decisions={decisions}
              onFocus={onFocusProposal}
            />
          )}
          <KeywordEvidence analysis={analysis} />
          {!analysis.assessment && analysis.gaps.length > 0 && (
            <div className="ai-context-block">
              <h3>Gaps to verify</h3>
              <ul>
                {analysis.gaps.slice(0, 10).map((gap) => (
                  <li key={gap}>{gap}</li>
                ))}
              </ul>
            </div>
          )}
          {analysis.warnings?.map((warning, index) => (
            <p className="help-text" key={index}>
              {warning}
            </p>
          ))}
        </>
      ) : (
        <form
          className="ai-form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            const githubMcp = evidence.useInTailoring && evidence.githubMcp;
            setEditing(false);
            void analyze({
              useProvider,
              githubMcp,
              github:
                evidence.useInTailoring && !githubMcp ? evidence.github : "",
            });
          }}
        >
          <header className="ai-block-header">
            <h2>Job Tailoring</h2>
            {analysis && (
              <button
                type="button"
                className="subtle-button"
                onClick={() => setEditing(false)}
              >
                View previous results
              </button>
            )}
          </header>
          <label className="control-label" htmlFor="job-description">
            Job description
          </label>
          <textarea
            ref={description}
            id="job-description"
            className="jd-input"
            rows={8}
            maxLength={30000}
            placeholder="Paste the role, responsibilities and requirements…"
            value={jd}
            disabled={busy}
            onChange={(event) => setJd(event.target.value)}
          />
          <button
            type="button"
            className="text-button example-job-button"
            disabled={busy}
            onClick={() =>
              setJd(
                "Full Stack Developer\nWe are looking for React, Node.js, Python, SQL and Docker experience. Build accessible web interfaces and maintain reliable APIs. AWS is preferred.",
              )
            }
          >
            <ScanText size={14} /> Try an example job description
          </button>
          <div className="ai-context-block">
            <header className="ai-block-header">
              <div className="ai-section-heading">
                <Github size={17} />
                <h3>Evidence for this analysis</h3>
              </div>
              <button
                type="button"
                className="text-button"
                onClick={onEvidence}
              >
                Choose evidence
              </button>
            </header>
            <p className="help-text">
              Source resume · GitHub evidence{" "}
              {evidenceLabel(evidence, "tailoring")}
            </p>
            {configured !== false && (
              <label className="confirm-claim">
                <input
                  type="checkbox"
                  checked={useModel}
                  disabled={busy}
                  onChange={(event) => setUseModel(event.target.checked)}
                />{" "}
                Use the configured model
              </label>
            )}
            <p className="help-text">
              {useProvider && engine?.provider !== "ollama"
                ? "Your configured provider receives resume content with contact fields excluded."
                : useProvider
                  ? "Uses Ollama on this device. Contact fields are excluded."
                  : "Uses documented resume evidence and recognized job requirements."}
            </p>
          </div>
          <button
            type="submit"
            className="primary-button"
            disabled={busy || applying || jd.trim().length < 30}
          >
            {busy ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <Sparkles size={16} />
            )}
            {busy ? `Analyzing… ${elapsed}s` : "Analyze job description"}
          </button>
          {error && (
            <p className="alert error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
