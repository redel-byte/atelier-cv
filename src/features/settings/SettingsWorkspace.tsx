import type { ReactNode } from "react";
import {
  ArrowLeft,
  Download,
  Keyboard,
  Monitor,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import AISettings from "@/components/AISettings";
import type { PublicAISettings } from "@/lib/ai-settings-types";

const categories = [
  { id: "general", name: "General and appearance", icon: Monitor },
  { id: "ai", name: "Artificial intelligence", icon: Sparkles },
  { id: "integrations", name: "Integrations", icon: Workflow },
  { id: "privacy", name: "Privacy and local data", icon: ShieldCheck },
] as const;
export type SettingsSection = (typeof categories)[number]["id"];

export function SettingsWorkspace({
  section,
  onSection,
  onBack,
  dark,
  onAppearance,
  onShortcuts,
  integration,
  modelMode,
  onAISaved,
  desktop,
  onBackup,
  onClear,
  clearing,
}: {
  section: SettingsSection;
  onSection: (section: SettingsSection) => void;
  onBack: () => void;
  dark: boolean;
  onAppearance: (dark: boolean) => void;
  onShortcuts: () => void;
  integration: ReactNode;
  modelMode?: "local" | "api";
  onAISaved: (settings: PublicAISettings) => void;
  desktop: boolean;
  onBackup: () => void;
  onClear: () => void;
  clearing: boolean;
}) {
  return (
    <main
      className="app-workspace-page settings-workspace"
      aria-labelledby="settings-title"
    >
      <header className="app-workspace-header">
        <h1 id="settings-title">Settings</h1>
        <button type="button" className="subtle-button" onClick={onBack}>
          <ArrowLeft size={16} /> Back to workspace
        </button>
      </header>
      <div className="app-workspace-content settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {categories.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={section === id ? "true" : undefined}
              onClick={() => onSection(id)}
            >
              <Icon size={17} aria-hidden="true" /> {name}
            </button>
          ))}
        </nav>
        <div className="settings-content">
          {section === "general" && (
            <section
              className="settings-section"
              aria-labelledby="appearance-heading"
            >
              <h2 id="appearance-heading">General and appearance</h2>
              <label className="control-label">
                Interface theme
                <select
                  value={dark ? "dark" : "light"}
                  onChange={(event) =>
                    onAppearance(event.target.value === "dark")
                  }
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>
              <button
                type="button"
                className="subtle-button"
                onClick={onShortcuts}
              >
                <Keyboard size={16} /> Keyboard shortcuts
              </button>
            </section>
          )}
          {section === "ai" && (
            <AISettings initialMode={modelMode} onSaved={onAISaved} />
          )}
          {section === "integrations" && (
            <section
              className="settings-section"
              aria-labelledby="integrations-heading"
            >
              <h2 id="integrations-heading">Integrations</h2>
              {integration}
            </section>
          )}
          {section === "privacy" && (
            <section
              className="settings-section privacy-content"
              aria-labelledby="privacy-heading"
            >
              <h2 id="privacy-heading">Privacy and local data</h2>
              <p>
                {desktop
                  ? "Atelier CV saves resumes, photos and named versions in Windows app data on this PC."
                  : "Atelier CV saves resumes, photos and named versions in this browser’s IndexedDB."}{" "}
                PDF compilation and extraction use your local worker.
              </p>
              <p>
                AI provider use requires opt-in. Provider requests exclude
                resume contact fields.
              </p>
              <button
                type="button"
                className="subtle-button"
                onClick={onBackup}
              >
                <Download size={16} /> Back up current project
              </button>
              <details>
                <summary>Delete all local workspace data</summary>
                <p>
                  This deletes all locally saved resumes, photos, named versions
                  and GitHub preferences. Export any projects you want to keep
                  first.
                </p>
                <button
                  type="button"
                  className="subtle-button danger"
                  onClick={onClear}
                  disabled={clearing}
                >
                  {clearing ? "Clearing local data…" : "Delete all local data"}
                </button>
              </details>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
