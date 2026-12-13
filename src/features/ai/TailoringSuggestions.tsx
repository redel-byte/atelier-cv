import { useState } from "react";
import { GitCompareArrows, PencilLine } from "lucide-react";
import type { Proposal } from "@/lib/ai";
import { reviewTargetLabel, type ReviewDecision } from "@/lib/ai-review";
import {
  findSuggestedProjectEntry,
  type ProjectDiscovery,
  type ProjectSuggestion,
} from "@/lib/job-projects";
import type { ResumeDocument } from "@/lib/schema";
import {
  SuggestionActions,
  SuggestionCard,
  SuggestionEvidence,
} from "./SuggestionReview";
import type { JobAnalysis } from "./useJobTailoring";

export function ProjectDiscoveryStatus({
  projects,
}: {
  projects: ProjectDiscovery;
}) {
  return (
    <>
      {projects.repositoryCount !== undefined && (
        <p className="help-text">
          {projects.source === "mcp" ? "GitHub MCP" : "Public GitHub"} inspected{" "}
          {projects.inspected} of {projects.repositoryCount}
          {projects.truncated ? "+" : ""} repositories.
          {projects.suggestions.length === 0 &&
            " No new project suggestions for this job."}
        </p>
      )}
      {projects.warnings.map((warning) => (
        <p className="help-text" key={warning}>
          {warning}
        </p>
      ))}
    </>
  );
}

export function TailoringSuggestions({
  analysis,
  baseline,
  decisions,
  applying,
  onCompare,
  onFocusProposal,
  onAccept,
  onReject,
}: {
  analysis: JobAnalysis;
  baseline: ResumeDocument;
  decisions: Record<string, ReviewDecision>;
  applying: boolean;
  onCompare: () => void;
  onFocusProposal?: (id: string) => void;
  onAccept: (item: Proposal | ProjectSuggestion) => Promise<void>;
  onReject: (id: string) => void;
}) {
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<{ id: string; message: string } | null>(
    null,
  );
  async function accept(item: Proposal | ProjectSuggestion) {
    setError(null);
    try {
      await onAccept(item);
    } catch (e) {
      setError({
        id: item.id,
        message:
          e instanceof Error ? e.message : "Could not apply this suggestion.",
      });
    }
  }

  return (
    <section
      className="suggestion-group"
      aria-label="Job tailoring suggestions"
    >
      <header className="ai-block-header">
        <h3>Job tailoring suggestions</h3>
        <button className="subtle-button" onClick={onCompare}>
          <GitCompareArrows size={15} /> Compare PDF
        </button>
      </header>
      <p className="help-text">
        Accepting a job tailoring suggestion creates or updates a separate
        tailored resume. Find the original in Documents.
      </p>
      {analysis.proposals.length === 0 &&
        !analysis.projects?.suggestions.length && (
          <p className="help-text">
            No supported changes were found for this job.
          </p>
        )}
      {analysis.proposals.map((proposal) => (
        <SuggestionCard
          key={proposal.id}
          title={reviewTargetLabel(baseline, proposal)}
          decision={decisions[proposal.id]}
        >
          <div className="suggestion-wording-pair">
            <div className="suggestion-wording">
              <h5>Current wording</h5>
              <p>{proposal.before}</p>
            </div>
            <div className="suggestion-wording" data-proposed>
              <h5>Proposed wording</h5>
              <p>{proposal.after}</p>
            </div>
          </div>
          <p>{proposal.reason}</p>
          <SuggestionEvidence>
            <h5>Job description</h5>
            <blockquote>{proposal.jdEvidence}</blockquote>
            <h5>Resume</h5>
            <blockquote>{proposal.resumeEvidence}</blockquote>
          </SuggestionEvidence>
          {proposal.requiresUserConfirmation && !decisions[proposal.id] && (
            <label className="confirm-claim">
              <input
                type="checkbox"
                checked={!!confirmed[proposal.id]}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setConfirmed((current) => ({
                    ...current,
                    [proposal.id]: checked,
                  }));
                }}
              />
              I have verified this wording is accurate.
            </label>
          )}
          {error?.id === proposal.id && (
            <p className="alert error" role="alert">
              {error.message}
            </p>
          )}
          {!decisions[proposal.id] && (
            <SuggestionActions
              disabled={applying}
              acceptDisabled={
                proposal.requiresUserConfirmation && !confirmed[proposal.id]
              }
              onAccept={() => void accept(proposal)}
              onReject={() => onReject(proposal.id)}
            >
              {onFocusProposal && (
                <button
                  className="text-button"
                  disabled={applying}
                  onClick={() => onFocusProposal(proposal.id)}
                >
                  <PencilLine size={14} /> Edit on resume
                </button>
              )}
            </SuggestionActions>
          )}
        </SuggestionCard>
      ))}
      {analysis.projects && (
        <section
          className="suggestion-group"
          aria-label="GitHub project suggestions"
        >
          <h3>GitHub projects</h3>
          <ProjectDiscoveryStatus projects={analysis.projects} />
          {analysis.projects.suggestions.map((project) => {
            const current = findSuggestedProjectEntry(baseline, project);
            return (
              <SuggestionCard
                key={project.id}
                title={project.name}
                repository
                decision={decisions[project.id]}
              >
                <div className="suggestion-wording-pair">
                  <div className="suggestion-wording">
                    <h5>Current project description</h5>
                    <p>
                      {current?.body?.text ||
                        (current
                          ? "This project has no description."
                          : "New project")}
                    </p>
                  </div>
                  <div className="suggestion-wording" data-proposed>
                    <h5>Proposed project description</h5>
                    <p>{project.description}</p>
                  </div>
                </div>
                {(project.technologies.length > 0 || project.subtitle) && (
                  <p>
                    Documented technologies:{" "}
                    {project.subtitle ?? project.technologies.join(", ")}
                  </p>
                )}
                {project.private && (
                  <p className="help-text">
                    Private repository. The resume will include its title and
                    description.
                  </p>
                )}
                <SuggestionEvidence label="Repository evidence">
                  <a href={project.url} target="_blank" rel="noreferrer">
                    Open on GitHub
                  </a>
                  {project.evidence.map((line, index) => (
                    <blockquote key={index}>{line}</blockquote>
                  ))}
                </SuggestionEvidence>
                {error?.id === project.id && (
                  <p className="alert error" role="alert">
                    {error.message}
                  </p>
                )}
                {!decisions[project.id] && (
                  <SuggestionActions
                    disabled={applying}
                    target={project.name}
                    onReject={() => onReject(project.id)}
                    onAccept={() => void accept(project)}
                  />
                )}
              </SuggestionCard>
            );
          })}
        </section>
      )}
    </section>
  );
}
