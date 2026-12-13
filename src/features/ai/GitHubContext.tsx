"use client";

import { useEffect, useState } from "react";
import { GitFork, Github, Save, Settings2 } from "lucide-react";
import { githubUsername } from "@/lib/github-projects";
import {
  loadGitHubPreferences,
  saveGitHubPreferences,
  type GitHubPreferences,
} from "@/lib/persistence";

export function useGitHubPreferences() {
  const [preferences, setPreferences] = useState<GitHubPreferences>({
    profile: "",
    preferMcp: false,
  });
  useEffect(() => {
    let active = true;
    void loadGitHubPreferences()
      .then((saved) => {
        if (active && saved) setPreferences(saved);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  async function update(preferences: GitHubPreferences) {
    await saveGitHubPreferences(preferences);
    setPreferences(preferences);
  }
  return [
    preferences,
    update,
    () => setPreferences({ profile: "", preferMcp: false }),
  ] as const;
}

export function GitHubIntegrationSettings({
  preferences,
  onChange,
}: {
  preferences: GitHubPreferences;
  onChange: (preferences: GitHubPreferences) => Promise<void>;
}) {
  const [profile, setProfile] = useState<string | null>(null);
  const [preferMcp, setPreferMcp] = useState<boolean | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const publicProfile = profile ?? preferences.profile;
  const useMcp = preferMcp ?? preferences.preferMcp;
  const changed =
    publicProfile !== preferences.profile || useMcp !== preferences.preferMcp;

  async function save() {
    setSaving(true);
    setError("");
    setStatus("");
    try {
      await onChange({
        profile: publicProfile.trim() ? githubUsername(publicProfile) : "",
        preferMcp: useMcp,
      });
      setProfile(null);
      setPreferMcp(null);
      setStatus("GitHub preferences saved on this device.");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not save GitHub preferences.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="github-preferences"
      aria-label="GitHub integration"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && !saving) void save();
      }}
    >
      <div className="ai-section-heading">
        <Github size={19} />
        <h3>GitHub</h3>
      </div>
      <p className="help-text">
        Reuse a public profile or prefer read-only GitHub MCP with local Ollama.
        Choose when to include repository evidence in the AI workspace.
      </p>
      <label className="control-label">
        GitHub profile
        <input
          className="text-input"
          maxLength={200}
          value={publicProfile}
          onChange={(event) => {
            setProfile(event.target.value);
            setStatus("");
          }}
          placeholder="Username or GitHub profile URL"
          disabled={saving}
        />
      </label>
      <label className="confirm-claim">
        <input
          type="checkbox"
          checked={useMcp}
          disabled={saving}
          onChange={(event) => {
            setPreferMcp(event.target.checked);
            setStatus("");
          }}
        />
        Prefer local GitHub MCP when available
      </label>
      <p className="help-text">
        MCP uses the GitHub account configured on this computer. Atelier CV
        saves the public username and source preference here.
      </p>
      <button
        type="submit"
        className="primary-button"
        disabled={saving || !changed}
      >
        <Save size={15} /> {saving ? "Saving…" : "Save GitHub preferences"}
      </button>
      {status && (
        <p className="help-text" role="status">
          {status}
        </p>
      )}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export type EvidenceContext = {
  github: string;
  githubMcp: boolean;
  useInChat: boolean;
  useInTailoring: boolean;
  includeJobInChat: boolean;
};

export function evidenceLabel(
  context: EvidenceContext,
  workflow: "chat" | "tailoring",
) {
  if (!(workflow === "chat" ? context.useInChat : context.useInTailoring))
    return "Off";
  if (context.githubMcp) return "Local GitHub MCP";
  return context.github.trim()
    ? `GitHub · ${context.github.trim()}`
    : "Profile required";
}

export function EvidenceSettings({
  context,
  canUseMcp,
  hasJob,
  onProfile,
  onMcp,
  onChat,
  onTailoring,
  onJobInChat,
  onSettings,
}: {
  context: EvidenceContext;
  canUseMcp: boolean;
  hasJob: boolean;
  onProfile: (profile: string) => void;
  onMcp: (enabled: boolean) => void;
  onChat: (enabled: boolean) => void;
  onTailoring: (enabled: boolean) => void;
  onJobInChat: (enabled: boolean) => void;
  onSettings?: () => void;
}) {
  return (
    <section className="ai-form-stack" aria-label="AI evidence controls">
      <h2>Evidence &amp; context</h2>
      <div className="ai-context-block">
        <div className="ai-section-heading">
          <GitFork size={17} />
          <h3>Resume and target role</h3>
        </div>
        <p className="help-text">
          Chat and analysis use the structured resume. AI provider requests
          exclude contact fields.
        </p>
        <label className="confirm-claim">
          <input
            type="checkbox"
            checked={context.includeJobInChat}
            onChange={(event) => onJobInChat(event.target.checked)}
          />
          Include the job description in chat
        </label>
        {!hasJob && (
          <p className="help-text">
            Add a target role in Job Tailoring to share it with chat.
          </p>
        )}
      </div>
      <div className="ai-context-block">
        <header className="ai-block-header">
          <div className="ai-section-heading">
            <Github size={18} />
            <h3>GitHub evidence</h3>
          </div>
          {onSettings && (
            <button className="text-button" onClick={onSettings}>
              <Settings2 size={14} /> Integration settings
            </button>
          )}
        </header>
        {canUseMcp && (
          <label className="confirm-claim">
            <input
              type="checkbox"
              checked={context.githubMcp}
              onChange={(event) => onMcp(event.target.checked)}
            />
            Use my GitHub repositories via local MCP
          </label>
        )}
        {context.githubMcp ? (
          <p className="help-text">
            Looks up public and private repositories through your signed-in
            GitHub account. Repository evidence is sent to the local Ollama
            model when included in chat.
          </p>
        ) : (
          <label className="control-label">
            GitHub profile
            <input
              className="text-input"
              placeholder="Username or GitHub profile URL"
              maxLength={200}
              value={context.github}
              onChange={(event) => onProfile(event.target.value)}
            />
          </label>
        )}
        <label className="confirm-claim">
          <input
            type="checkbox"
            checked={context.useInChat}
            onChange={(event) => onChat(event.target.checked)}
          />
          Include GitHub evidence in chat
        </label>
        <label className="confirm-claim">
          <input
            type="checkbox"
            checked={context.useInTailoring}
            onChange={(event) => onTailoring(event.target.checked)}
          />
          Include GitHub evidence in job analysis
        </label>
        {(context.useInChat || context.useInTailoring) &&
          !context.githubMcp &&
          !context.github.trim() && (
            <p className="help-text">
              Enter a GitHub profile to look up public repositories.
            </p>
          )}
        <p className="help-text">
          GitHub is queried when you run a selected workflow. Chat shares
          matching repository evidence with its configured provider.
        </p>
      </div>
    </section>
  );
}
