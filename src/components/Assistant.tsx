"use client";
import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Check,
  X,
  ShieldCheck,
  ScanText,
  GitCompareArrows,
  LoaderCircle,
  CheckCheck,
  Settings2,
  ChevronDown,
  Cpu,
  Cloud,
  Github,
} from "lucide-react";
import { useEditor } from "@/lib/store";
import type { Analysis, Proposal } from "@/lib/ai";
import type { ResumeDocument } from "@/lib/schema";
import type { ProjectDiscovery, ProjectSuggestion } from "@/lib/job-projects";
import { isAPIProvider, type PublicAISettings } from "@/lib/ai-settings-types";
import { providerPresets } from "../../desktop/ai-providers.cjs";
import AssistantAssessment from "./AssistantAssessment";
import CVChat from "./CVChat";

export type JobAnalysis = Analysis & { projects?: ProjectDiscovery };

export default function Assistant({
  onAccept,
  onAcceptProject,
  onCompare,
  onNotice,
  onSettings,
  onAnalysis,
  onDecision,
  externalDecisions,
  onAnalysisStart,
  acceptingSuggestion,
}: {
  onAccept: (
    p: Proposal,
    role: string,
    baseline: ResumeDocument,
  ) => Promise<void>;
  onAcceptProject: (
    project: ProjectSuggestion,
    role: string,
    baseline: ResumeDocument,
  ) => Promise<void>;
  onCompare: (baseline: ResumeDocument) => void;
  onNotice: (s: string) => void;
  onSettings: (mode?: "local" | "api") => void;
  onAnalysis?: (
    analysis: JobAnalysis,
    baseline: ResumeDocument,
    jobDescription: string,
  ) => void;
  onDecision?: (id: string, decision: "accepted" | "rejected") => void;
  externalDecisions?: Record<string, "accepted" | "rejected">;
  onAnalysisStart?: () => void;
  acceptingSuggestion?: boolean;
}) {
  const doc = useEditor((s) => s.document)!;
  const [jd, setJd] = useState("");
  const [github, setGithub] = useState(() => {
    const contacts = doc.header.contacts
      .map((field) => `${field.url ?? ""} ${field.text}`)
      .join(" ");
    return contacts.match(/github\.com\/([a-z\d-]+)/i)?.[1] ?? "";
  });
  const [githubChoice, setGithubChoice] = useState<boolean | null>(null);

  const [configured, setConfigured] = useState<boolean | null>(null);
  const [engine, setEngine] = useState<PublicAISettings | null>(null);
  useEffect(() => {
    let active = true;
    void window.atelierDesktop?.ai
      .get()
      .then((settings) => {
        if (active) {
          setConfigured(settings.configured);
          setEngine(settings);
        }
      })
      .catch(() => {
        if (active) setConfigured(false);
      });
    const listener = (event: Event) => {
      const settings = (event as CustomEvent<PublicAISettings>).detail;
      setConfigured(settings.configured);
      setEngine(settings);
    };
    window.addEventListener("atelier:ai-settings-updated", listener);
    return () => {
      active = false;
      window.removeEventListener("atelier:ai-settings-updated", listener);
    };
  }, []);
  const mode = isAPIProvider(engine?.provider) ? "api" : "local";
  const githubMcp =
    mode === "local" && (githubChoice ?? engine?.provider === "ollama");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    setElapsed(0);
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [busy]);
  const applying = !!acceptingSuggestion;
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState<JobAnalysis | null>(null);
  const results = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!analysis) return;
    const timer = setTimeout(
      () =>
        results.current?.scrollIntoView({
          block: "start",
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "auto"
            : "smooth",
        }),
      100,
    );
    return () => clearTimeout(timer);
  }, [analysis]);
  const [baseline, setBaseline] = useState<ResumeDocument | null>(null);
  const [localDecisions, setDecisions] = useState<
    Record<string, "accepted" | "rejected">
  >({});
  const decisions = { ...localDecisions, ...externalDecisions };
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  async function analyze() {
    if (configured === false) {
      onSettings(mode);
      return;
    }
    if (jd.trim().length < 30) {
      setError("Paste a job description with at least 30 characters.");
      return;
    }
    setBusy(true);
    setAnalysis(null);
    onAnalysisStart?.();
    setError("");
    setDecisions({});
    const snapshot = structuredClone(doc);
    const jobDescription = jd.trim();
    setBaseline(snapshot);
    try {
      const r = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document: snapshot,
          jd: jobDescription,
          useProvider: true,
          githubMcp,
          github: githubMcp ? "" : github,
        }),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error ?? "Analysis failed.");
      if (useEditor.getState().document?.id !== snapshot.id)
        throw Error(
          "The open resume changed. Analyze the current resume again.",
        );
      setAnalysis(result);
      onAnalysis?.(result, snapshot, jobDescription);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not analyze this job description.",
      );
    } finally {
      setBusy(false);
    }
  }
  function decide(id: string, decision: "accepted" | "rejected") {
    setDecisions((current) => ({ ...current, [id]: decision }));
    onDecision?.(id, decision);
  }
  async function accept(item: Proposal | ProjectSuggestion) {
    if (!baseline || !analysis || applying) return;
    setError("");
    try {
      if ("fieldId" in item) await onAccept(item, analysis.role, baseline);
      else await onAcceptProject(item, analysis.role, baseline);
      decide(item.id, "accepted");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not apply proposal.");
    }
  }
  return (
    <div className="assistant-panel">
      <div className="assistant-settings-row">
        <span>Career assistant</span>
        <button
          className="text-button"
          disabled={busy}
          onClick={() => onSettings()}
        >
          <Settings2 size={14} />
          AI settings
        </button>
      </div>
      {engine?.configured && (
        <button
          className="assistant-engine"
          disabled={busy}
          onClick={() => onSettings()}
        >
          <Settings2 size={13} />
          <span>
            {providerPresets[engine.provider].label}
            <strong>{engine.model}</strong>
          </span>
          <ChevronDown size={13} />
        </button>
      )}
      <div className="assistant-intro">
        <span className="assistant-mark">
          <Sparkles size={21} />
        </span>
        <h2>Tailor your resume to the role.</h2>
        <p>
          Chat through professional revisions and find GitHub projects that
          demonstrate the skills this role needs.
        </p>
      </div>
      {doc.source?.enabled && (
        <div className="help-card">
          Suggestions use your structured resume content. Custom LaTeX is kept
          separately and is not rewritten by the assistant.
        </div>
      )}
      <div className="property-group">
        <label className="control-label" htmlFor="job-description">
          Job description
        </label>
        <textarea
          id="job-description"
          aria-label="Job description"
          className="jd-input"
          rows={8}
          placeholder="Paste the role, responsibilities and requirements here…"
          value={jd}
          disabled={busy}
          onChange={(e) => setJd(e.target.value)}
        />
        <button
          className="text-button example-job-button"
          disabled={busy}
          onClick={() =>
            setJd(
              "Full Stack Developer\nWe are looking for React, Node.js, Python, SQL and Docker experience. Build accessible web interfaces and maintain reliable APIs. AWS is preferred.",
            )
          }
        >
          <ScanText size={13} />
          Try an example job description
        </button>
        <div className="assistant-github">
          {mode === "local" && (
            <label className="confirm-claim">
              <input
                type="checkbox"
                checked={githubMcp}
                disabled={busy}
                onChange={(event) => {
                  setGithubChoice(event.target.checked);
                  setAnalysis(null);
                  onAnalysisStart?.();
                }}
              />
              Use my GitHub repositories via local MCP
            </label>
          )}
          {githubMcp ? (
            <p className="help-text">
              Matches public and private repositories from your signed-in GitHub
              account.
            </p>
          ) : (
            <label className="control-label">
              <Github size={14} /> GitHub profile (optional)
              <input
                aria-label="GitHub profile"
                className="cv-chat-github"
                placeholder="Username or GitHub profile URL"
                maxLength={200}
                value={github}
                disabled={busy}
                onChange={(event) => setGithub(event.target.value)}
              />
            </label>
          )}
        </div>
        <div
          className="assistant-model-modes"
          role="group"
          aria-label="AI model mode"
        >
          <button
            type="button"
            aria-label="Local model"
            disabled={busy}
            aria-pressed={mode === "local"}
            onClick={() => {
              if (mode !== "local" || !configured) onSettings("local");
            }}
          >
            <Cpu size={15} />
            Local model
          </button>
          <button
            type="button"
            aria-label="API model"
            disabled={busy}
            aria-pressed={mode === "api"}
            onClick={() => {
              if (mode !== "api" || !configured) onSettings("api");
            }}
          >
            <Cloud size={15} />
            API model
          </button>
        </div>
        {configured && (
          <p className="assistant-processing-note">
            {mode === "local"
              ? "Uses your selected Ollama model on this PC."
              : "Sends resume content to your selected API provider; provider charges may apply."}{" "}
            Contact fields are excluded.
          </p>
        )}
        {configured === false && (
          <p className="help-text">
            Choose and save a local model or API model in AI settings before
            analyzing.
          </p>
        )}
        <button
          className="primary-button full"
          disabled={busy || applying || jd.trim().length < 30}
          onClick={() => void analyze()}
        >
          {busy ? (
            <LoaderCircle className="spin" size={16} />
          ) : (
            <Sparkles size={16} />
          )}{" "}
          {busy
            ? `Analyzing with ${engine?.model || "your model"}… ${elapsed}s`
            : configured === false
              ? `Configure ${mode === "local" ? "local" : "API"} model`
              : "Analyze job description"}
        </button>
        <div className="privacy-line">
          <ShieldCheck size={13} />
          {configured
            ? `Analysis uses ${engine?.model || "your configured model"}. Nothing changes until you accept.`
            : "Your resume stays unchanged until you accept a suggestion."}
        </div>
      </div>
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      {analysis && (
        <div ref={results} className="assistant-results">
          <div className="proposal-heading">
            <h3>
              Suggested edits{" "}
              <span>
                {analysis.proposals.length +
                  (analysis.projects?.suggestions.length ?? 0)}
              </span>
            </h3>
            {baseline && (
              <button
                className="text-button"
                onClick={() => onCompare(baseline)}
              >
                <GitCompareArrows size={14} /> Compare PDF
              </button>
            )}
          </div>
          {analysis.proposals.length === 0 &&
            !analysis.projects?.suggestions.length && (
              <p className="help-text">
                No supported changes were found for this job.
              </p>
            )}
          {analysis.proposals.map((p) => (
            <article
              key={p.id}
              className={`proposal-card inline-suggestion ${decisions[p.id] ?? ""}`}
            >
              <div className="proposal-top">
                <ScanText size={14} />
                <strong>
                  {p.axis === "profile"
                    ? "Profile"
                    : p.axis === "technical"
                      ? "Technical skills"
                      : p.axis === "transversal"
                        ? "Transferable skills"
                        : "Experience or project"}
                </strong>
                {decisions[p.id] && (
                  <b>
                    {decisions[p.id] === "accepted" ? "Accepted" : "Refused"}
                  </b>
                )}
              </div>
              <div className="diff-after">
                <p>{p.after}</p>
              </div>
              <details className="evidence">
                <summary>Current wording and evidence</summary>
                <p>{p.before}</p>
                <p>{p.reason}</p>
                <p>{p.resumeEvidence}</p>
              </details>
              {p.requiresUserConfirmation && !decisions[p.id] && (
                <label className="confirm-claim">
                  <input
                    type="checkbox"
                    checked={!!confirmed[p.id]}
                    onChange={(event) =>
                      setConfirmed((current) => ({
                        ...current,
                        [p.id]: event.target.checked,
                      }))
                    }
                  />
                  I have verified this wording is accurate.
                </label>
              )}
              {!decisions[p.id] && (
                <div className="proposal-actions">
                  <button
                    className="subtle-button"
                    disabled={applying}
                    aria-label="Refuse suggestion"
                    onClick={() => decide(p.id, "rejected")}
                  >
                    <X size={14} /> Refuse
                  </button>
                  <button
                    className="accept-button"
                    aria-label="Accept suggestion"
                    disabled={
                      applying ||
                      (p.requiresUserConfirmation && !confirmed[p.id])
                    }
                    onClick={() => void accept(p)}
                  >
                    <Check size={14} /> Accept
                  </button>
                </div>
              )}
            </article>
          ))}
          {analysis.projects && (
            <section
              className="project-suggestions"
              aria-label="GitHub project suggestions"
            >
              <h3>GitHub projects</h3>
              {analysis.projects.repositoryCount !== undefined && (
                <p className="help-text">
                  {analysis.projects.source === "mcp"
                    ? "GitHub MCP"
                    : "Public GitHub"}{" "}
                  inspected {analysis.projects.inspected} of{" "}
                  {analysis.projects.repositoryCount}
                  {analysis.projects.truncated ? "+" : ""} repositories.
                  {analysis.projects.suggestions.length === 0 &&
                    " No new project suggestions for this job."}
                </p>
              )}
              {analysis.projects.suggestions.map((project) => (
                <article
                  key={project.id}
                  className={`proposal-card inline-suggestion ${decisions[project.id] ?? ""}`}
                >
                  <div className="proposal-top">
                    <Github size={14} />
                    <strong>{project.name}</strong>
                    {decisions[project.id] && (
                      <b>
                        {decisions[project.id] === "accepted"
                          ? "Accepted"
                          : "Refused"}
                      </b>
                    )}
                  </div>
                  <div className="diff-after">
                    <p>{project.description}</p>
                  </div>
                  {project.private && (
                    <p className="help-text">
                      Private repository. Its link stays in the Assistant.
                    </p>
                  )}
                  <details className="evidence">
                    <summary>Repository evidence</summary>
                    <a href={project.url} target="_blank" rel="noreferrer">
                      Open on GitHub
                    </a>
                    {project.evidence.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </details>
                  {!decisions[project.id] && (
                    <div className="proposal-actions">
                      <button
                        className="subtle-button"
                        disabled={applying}
                        aria-label={`Refuse ${project.name}`}
                        onClick={() => decide(project.id, "rejected")}
                      >
                        <X size={14} /> Refuse
                      </button>
                      <button
                        className="accept-button"
                        disabled={applying}
                        aria-label={`Accept ${project.name}`}
                        onClick={() => void accept(project)}
                      >
                        <Check size={14} /> Accept
                      </button>
                    </div>
                  )}
                </article>
              ))}
              {analysis.projects.warnings.map((warning) => (
                <p className="help-text" key={warning}>
                  {warning}
                </p>
              ))}
            </section>
          )}
          {analysis.assessment && (
            <details className="analysis-summary">
              <summary>Resume assessment</summary>
              <AssistantAssessment
                assessment={analysis.assessment}
                decisions={decisions}
              />
            </details>
          )}
          <details className="analysis-summary">
            <summary>Keyword evidence</summary>
            <span className="small-caption">
              {analysis.provider === "local"
                ? "Evidence summary"
                : `Analyzed with ${analysis.provider}`}
            </span>
            <h3>{analysis.role}</h3>
            <div className="coverage-row">
              <strong>{analysis.coverage}%</strong>
              <span>
                documented keyword coverage
                <small>A heuristic, not an ATS prediction</small>
              </span>
            </div>
            <div className="coverage-track">
              <i style={{ width: `${analysis.coverage}%` }} />
            </div>
            <div className="keyword-list">
              {analysis.keywords.map((k) => (
                <span
                  key={k.term}
                  className={
                    k.matched
                      ? "keyword match"
                      : k.related
                        ? "keyword related"
                        : "keyword gap"
                  }
                  title={k.evidence}
                >
                  {k.matched ? <Check size={11} /> : <span>+</span>}
                  {k.term}
                </span>
              ))}
            </div>
          </details>
          {!analysis.assessment && analysis.gaps.length > 0 && (
            <div className="analysis-gaps">
              <h3>Gaps to verify</h3>
              <p>
                These requirements are not established by your resume. They will
                not be added as facts.
              </p>
              <ul>
                {analysis.gaps.slice(0, 10).map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          )}
          {analysis.warnings?.map((w, i) => (
            <p className="help-text" key={i}>
              {w}
            </p>
          ))}
          <div className="assistant-disclosure">
            <ShieldCheck size={16} />
            <p>
              Accepted edits are saved in a separate tailored variant. Your
              original stays available in My resumes. Every change can be
              undone.
            </p>
          </div>
        </div>
      )}
      {!analysis && (
        <div className="assistant-empty">
          <div>
            <ScanText size={24} />
          </div>
          <h3>Built on your experience</h3>
          <p>
            Review matches and gaps, inspect the evidence, then accept only the
            edits you want.
          </p>
          <span>
            <CheckCheck size={14} />
            No invented skills or achievements
          </span>
        </div>
      )}
      <CVChat
        key={`${doc.id}:${mode}:${githubMcp}`}
        jd={jd}
        github={githubMcp ? "" : github}
        githubMcp={githubMcp}
        configured={configured}
        onSettings={() => onSettings(mode)}
        onNotice={onNotice}
      />
    </div>
  );
}
