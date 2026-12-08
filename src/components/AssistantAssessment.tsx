import { ArrowUpRight, Check, CircleHelp, ScanText } from "lucide-react";
import type { ResumeAssessment as Assessment } from "@/lib/resume-assessment";

const verdictLabels: Record<Assessment["verdict"], string> = {
  strong: "Strong documented fit",
  partial: "Partial documented fit",
  limited: "Limited documented fit",
  "insufficient-evidence": "More evidence needed",
};
const statusLabels: Record<Assessment["axes"][number]["status"], string> = {
  suggested: "Updates available",
  aligned: "Already aligned",
  "needs-evidence": "Add supporting details",
  missing: "Section missing",
};

export default function AssistantAssessment({
  assessment,
  decisions,
  onFocus,
}: {
  assessment: Assessment;
  decisions: Record<string, "accepted" | "rejected">;
  onFocus?: (id: string) => void;
}) {
  const evidenceGroups = [
    { title: "Documented strengths", items: assessment.strengths },
    { title: "Transferable experience", items: assessment.transferable },
    { title: "Missing or unverified", items: assessment.gaps },
  ];
  return (
    <>
      <section
        className="assessment-overview"
        aria-label="Resume job compatibility"
      >
        <h3>Overall fit</h3>
        <p className="assessment-verdict" data-verdict={assessment.verdict}>
          <ScanText size={16} />
          <strong>{verdictLabels[assessment.verdict]}</strong>
        </p>
        <p className="assessment-summary">{assessment.summary}</p>
        <p className="help-text">
          Based on the facts in this resume. This is guidance, not an ATS score
          or a hiring prediction.
        </p>
        {assessment.modelPrioritized && (
          <p className="help-text">
            Your model prioritized the strengths and gaps below.
          </p>
        )}
        <div className="assessment-evidence">
          {evidenceGroups.map(
            (group) =>
              group.items.length > 0 && (
                <div key={group.title}>
                  <strong>{group.title}</strong>
                  <ul>
                    {group.items.map((item, index) => (
                      <li key={`${index}-${item}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              ),
          )}
        </div>
        {assessment.actions.length > 0 && (
          <div className="assessment-actions">
            <strong>What to improve</strong>
            <ol>
              {assessment.actions.map((action, index) => (
                <li key={`${index}-${action}`}>{action}</li>
              ))}
            </ol>
          </div>
        )}
      </section>
      <section className="tailoring-axes" aria-label="Resume section analysis">
        <h3>Tailoring by section</h3>
        {assessment.axes.map((axis) => {
          const pendingIds = axis.proposalIds.filter((id) => !decisions[id]);
          return (
            <div
              key={axis.key}
              className="tailoring-axis"
              data-status={axis.status}
            >
              <div className="tailoring-axis-heading">
                <strong>{axis.label}</strong>
                <span className="tailoring-axis-status">
                  {axis.status === "aligned" ? (
                    <Check size={13} />
                  ) : axis.status === "suggested" ? (
                    <ScanText size={13} />
                  ) : (
                    <CircleHelp size={13} />
                  )}
                  {axis.proposalIds.length > 0 && !pendingIds.length
                    ? "All updates reviewed"
                    : statusLabels[axis.status]}
                </span>
              </div>
              <p className="tailoring-axis-summary">{axis.summary}</p>
              {pendingIds.length > 0 && onFocus && (
                <button
                  type="button"
                  className="text-button tailoring-axis-action"
                  onClick={() => onFocus(pendingIds[0])}
                >
                  Edit {pendingIds.length}{" "}
                  {pendingIds.length === 1 ? "suggestion" : "suggestions"} on
                  resume
                  <ArrowUpRight size={14} />
                </button>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
