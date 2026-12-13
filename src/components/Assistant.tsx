"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ClipboardCheck,
  FilePenLine,
  GitFork,
  MessageCircle,
  Settings2,
} from "lucide-react";
import type { Proposal } from "@/lib/ai";
import type { ReviewDecision } from "@/lib/ai-review";
import type { PublicAISettings } from "@/lib/ai-settings-types";
import type { ProjectSuggestion } from "@/lib/job-projects";
import type { ResumeDocument } from "@/lib/schema";
import { useEditor } from "@/lib/store";
import {
  EvidenceSettings,
  evidenceLabel,
  type EvidenceContext,
} from "@/features/ai/GitHubContext";
import { JobTailoring } from "@/features/ai/JobTailoring";
import { ChatSuggestions } from "@/features/ai/SuggestionReview";
import {
  ProjectDiscoveryStatus,
  TailoringSuggestions,
} from "@/features/ai/TailoringSuggestions";
import { useCVChat } from "@/features/ai/useCVChat";
import {
  useJobTailoring,
  type JobAnalysis,
} from "@/features/ai/useJobTailoring";
import { providerPresets } from "../../desktop/ai-providers.cjs";
import CVChat from "./CVChat";
import "@/features/ai/ai-workspace.css";

export type { JobAnalysis } from "@/features/ai/useJobTailoring";

const tabs = [
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "tailoring", label: "Job Tailoring", icon: FilePenLine },
  { id: "evidence", label: "Evidence & Context", icon: GitFork },
  { id: "review", label: "Suggestion Review", icon: ClipboardCheck },
] as const;
type AITab = (typeof tabs)[number]["id"];

function useProviderStatus() {
  const [engine, setEngine] = useState<PublicAISettings | null>(null);
  useEffect(() => {
    let active = true;
    let updated = false;
    void window.atelierDesktop?.ai
      .get()
      .then((settings) => {
        if (active && !updated) setEngine(settings);
      })
      .catch(() => {});
    const listener = (event: Event) => {
      updated = true;
      setEngine((event as CustomEvent<PublicAISettings>).detail);
    };
    window.addEventListener("atelier:ai-settings-updated", listener);
    return () => {
      active = false;
      window.removeEventListener("atelier:ai-settings-updated", listener);
    };
  }, []);
  return engine;
}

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
  onFocusProposal,
  onIntegrationSettings,
  onOpenEditor,
  requestedTab,
  githubProfile = "",
  githubDefaultMcp = false,
}: {
  onAccept: (
    proposal: Proposal,
    role: string,
    baseline: ResumeDocument,
  ) => Promise<void>;
  onAcceptProject: (
    project: ProjectSuggestion,
    role: string,
    baseline: ResumeDocument,
  ) => Promise<void>;
  onCompare: (baseline: ResumeDocument) => void;
  onNotice: (message: string) => void;
  onSettings: (mode?: "local" | "api") => void;
  onAnalysis?: (
    analysis: JobAnalysis,
    baseline: ResumeDocument,
    jobDescription: string,
  ) => void;
  onDecision?: (id: string, decision: ReviewDecision) => void;
  externalDecisions?: Record<string, ReviewDecision>;
  onAnalysisStart?: () => void;
  acceptingSuggestion?: boolean;
  onFocusProposal?: (id: string) => void;
  onIntegrationSettings?: () => void;
  onOpenEditor?: () => void;
  requestedTab?: { tab: AITab; revision: number };
  githubProfile?: string;
  githubDefaultMcp?: boolean;
}) {
  const doc = useEditor((state) => state.document)!;
  const engine = useProviderStatus();
  const configured = engine?.configured ?? null;
  const canUseMcp = !engine || engine.provider === "ollama";
  const destination = engine ? `${engine.provider}\n${engine.baseUrl}` : null;
  const previousDestination = useRef<string | null>(null);
  const [activeTab, setActiveTab] = useState<AITab>(
    requestedTab?.tab ?? "chat",
  );
  const tabButtons = useRef<Partial<Record<AITab, HTMLButtonElement>>>({});
  const [enteredProfile, setEnteredProfile] = useState<string | null>(null);
  const [useMcp, setUseMcp] = useState<boolean | null>(null);
  const [useInChat, setUseInChat] = useState(false);
  const [useInTailoring, setUseInTailoring] = useState(false);
  const [includeJobInChat, setIncludeJobInChat] = useState(true);
  const [localDecisions, setLocalDecisions] = useState<
    Record<string, ReviewDecision>
  >({});
  const decisions = { ...localDecisions, ...externalDecisions };
  const profileInResume =
    doc.header.contacts
      .map((field) => `${field.url ?? ""} ${field.text}`)
      .join(" ")
      .match(/github\.com\/([a-z\d-]+)/i)?.[1] ?? "";
  const evidence: EvidenceContext = {
    github: enteredProfile ?? (githubProfile || profileInResume),
    githubMcp: canUseMcp && (useMcp ?? githubDefaultMcp),
    useInChat,
    useInTailoring,
    includeJobInChat,
  };
  const tailoring = useJobTailoring({
    onAnalysis,
    onAnalysisStart: () => {
      setLocalDecisions({});
      onAnalysisStart?.();
    },
  });
  const githubMcp = useInChat && evidence.githubMcp;
  const chat = useCVChat({
    documentId: doc.id,
    providerDestination: destination,
    jd: includeJobInChat ? tailoring.jd.trim() : "",
    configured,
    github: useInChat && !githubMcp ? evidence.github : "",
    githubMcp,
    onSettings: () => onSettings(),
    onNotice,
  });
  const result = tailoring.result;
  const applying = !!acceptingSuggestion || !!chat.sending;
  const provider = engine?.configured
    ? providerPresets[engine.provider].label
    : "";
  const analysisModel = result?.analysis.provider;
  const model = engine?.configured
    ? engine.model
    : chat.reportedModel || (analysisModel !== "local" ? analysisModel : "");

  useEffect(() => {
    if (requestedTab) setActiveTab(requestedTab.tab);
  }, [requestedTab]);
  useEffect(() => {
    if (
      previousDestination.current &&
      previousDestination.current !== destination
    ) {
      setUseInChat(false);
      setUseInTailoring(false);
    }
    previousDestination.current = destination;
  }, [destination]);
  useEffect(() => setEnteredProfile(null), [githubProfile]);
  useEffect(() => setUseMcp(null), [githubDefaultMcp]);

  function openTab(tab: AITab) {
    setActiveTab(tab);
    tabButtons.current[tab]?.focus();
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const shortcuts: Record<string, number> = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = shortcuts[event.key];
    if (next === undefined) return;
    event.preventDefault();
    openTab(tabs[next].id);
  }

  function decide(id: string, decision: ReviewDecision) {
    setLocalDecisions((current) => ({ ...current, [id]: decision }));
    onDecision?.(id, decision);
  }

  async function accept(item: Proposal | ProjectSuggestion) {
    if (!result || applying) return;
    const { analysis, baseline } = result;
    if ("fieldId" in item) await onAccept(item, analysis.role, baseline);
    else await onAcceptProject(item, analysis.role, baseline);
    decide(item.id, "accepted");
  }

  return (
    <div className="ai-workbench">
      <header className="ai-workspace-header">
        <h1>AI Workspace</h1>
        <button
          className="subtle-button ai-provider-status"
          aria-label="AI settings"
          aria-describedby="ai-provider-status"
          onClick={() => onSettings()}
        >
          <Settings2 size={15} />
          <span id="ai-provider-status">
            {configured === false
              ? "No model configured"
              : [provider, model].filter(Boolean).join(" · ") ||
                "Server configuration"}
          </span>
          <strong>AI settings</strong>
        </button>
      </header>
      <div
        className="ai-workspace-tabs"
        role="tablist"
        aria-label="AI workflows"
      >
        {tabs.map(({ id, label, icon: Icon }, index) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`ai-tab-${id}`}
            aria-controls={`ai-view-${id}`}
            aria-selected={activeTab === id}
            tabIndex={activeTab === id ? 0 : -1}
            ref={(node) => {
              if (node) tabButtons.current[id] = node;
            }}
            onClick={() => setActiveTab(id)}
            onKeyDown={(event) => onTabKey(event, index)}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>
      <div
        className="ai-workspace-view ai-view-chat"
        id="ai-view-chat"
        role="tabpanel"
        aria-labelledby="ai-tab-chat"
        hidden={activeTab !== "chat"}
      >
        <CVChat
          chat={chat}
          visible={activeTab === "chat"}
          documentTitle={doc.metadata.title}
          jobIncluded={includeJobInChat && !!tailoring.jd.trim()}
          evidenceLabel={evidenceLabel(evidence, "chat")}
          hosted={
            !engine || (engine.configured && engine.provider !== "ollama")
          }
          onEvidence={() => openTab("evidence")}
          onReview={() => openTab("review")}
        />
      </div>
      <div
        className="ai-workspace-view"
        id="ai-view-tailoring"
        role="tabpanel"
        aria-labelledby="ai-tab-tailoring"
        hidden={activeTab !== "tailoring"}
      >
        <JobTailoring
          tailoring={tailoring}
          evidence={evidence}
          engine={engine}
          configured={configured}
          active={activeTab === "tailoring"}
          applying={applying}
          decisions={decisions}
          onEvidence={() => openTab("evidence")}
          onReview={() => openTab("review")}
          onFocusProposal={onFocusProposal}
        />
      </div>
      <div
        className="ai-workspace-view"
        id="ai-view-evidence"
        role="tabpanel"
        aria-labelledby="ai-tab-evidence"
        hidden={activeTab !== "evidence"}
      >
        <div className="ai-form-stack">
          <EvidenceSettings
            context={evidence}
            canUseMcp={canUseMcp}
            hasJob={!!tailoring.jd.trim()}
            onProfile={setEnteredProfile}
            onMcp={setUseMcp}
            onChat={setUseInChat}
            onTailoring={setUseInTailoring}
            onJobInChat={setIncludeJobInChat}
            onSettings={onIntegrationSettings}
          />
          {(chat.scope || chat.warnings.length > 0) && (
            <section
              className="ai-context-block"
              aria-label="GitHub lookup in chat"
            >
              <h3>GitHub lookup in chat</h3>
              {chat.scope && <p className="help-text">{chat.scope}</p>}
              {chat.matches.length > 0 && (
                <details className="suggestion-evidence">
                  <summary>GitHub repository candidates</summary>
                  <ul>
                    {chat.matches.map((project) => (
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
              {chat.warnings.map((warning, index) => (
                <p className="help-text" key={index}>
                  {warning}
                </p>
              ))}
            </section>
          )}
          {result?.analysis.projects && (
            <section
              className="ai-context-block"
              aria-label="GitHub lookup for job tailoring"
            >
              <h3>GitHub lookup for job tailoring</h3>
              <ProjectDiscoveryStatus projects={result.analysis.projects} />
              {!!result.analysis.projects.suggestions.length && (
                <button
                  className="text-button"
                  onClick={() => openTab("review")}
                >
                  Review GitHub suggestions
                </button>
              )}
            </section>
          )}
        </div>
      </div>
      <div
        className="ai-workspace-view"
        id="ai-view-review"
        role="tabpanel"
        aria-labelledby="ai-tab-review"
        hidden={activeTab !== "review"}
      >
        <section className="ai-form-stack" aria-label="Suggestion review">
          <header className="ai-block-header">
            <h2>Suggestion Review</h2>
            {onOpenEditor &&
              (Object.values(decisions).includes("accepted") ||
                chat.reviewed.some((item) => item.decision === "accepted")) && (
                <button className="subtle-button" onClick={onOpenEditor}>
                  Continue in Editor
                </button>
              )}
          </header>
          {doc.source?.enabled && (result || chat.review) && (
            <p className="help-card">
              Suggestions edit the structured resume. Your custom LaTeX stays
              available in the LaTeX workspace.
            </p>
          )}
          {!result && !chat.review && !chat.reviewed.length && (
            <p className="help-text">
              Run job analysis or ask for revisions in Chat to collect
              suggestions here.
            </p>
          )}
          {result && (
            <TailoringSuggestions
              analysis={result.analysis}
              baseline={result.baseline}
              decisions={decisions}
              applying={applying}
              onFocusProposal={onFocusProposal}
              onCompare={() => onCompare(result.baseline)}
              onAccept={accept}
              onReject={(id) => decide(id, "rejected")}
            />
          )}
          <ChatSuggestions chat={chat} />
        </section>
      </div>
    </div>
  );
}
