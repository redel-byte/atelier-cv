import { useEffect, useRef, type ReactNode } from "react";
import {
  Code2,
  FolderOpen,
  Layers3,
  PanelLeft,
  Settings,
  Sparkles,
} from "lucide-react";

const workspaces = [
  { id: "documents", label: "Documents", icon: FolderOpen },
  { id: "editor", label: "Editor", icon: Layers3 },
  {
    id: "latex",
    label: "LaTeX",
    accessibleLabel: "LaTeX workspace",
    icon: Code2,
  },
  { id: "ai", label: "AI assistant", icon: Sparkles },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

export type Workspace = (typeof workspaces)[number]["id"];

export function AppShell({
  workspace,
  navigate,
  railOpen,
  onToggleRail,
  dark,
  header,
  children,
  overlays,
}: {
  workspace: Workspace;
  navigate: (workspace: Workspace) => void;
  railOpen: boolean;
  onToggleRail: () => void;
  dark: boolean;
  header: ReactNode;
  children: ReactNode;
  overlays: ReactNode;
}) {
  const previous = useRef(workspace);
  const nav = useRef<HTMLElement>(null);
  const navToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (previous.current === workspace) return;
    previous.current = workspace;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !focused.closest("[hidden]"))
      return;
    (railOpen
      ? nav.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')
      : navToggle.current
    )?.focus();
  }, [railOpen, workspace]);

  return (
    <div className={`studio ${dark ? "dark-ui" : ""}`}>
      <header className="topbar app-header">
        <button
          type="button"
          className="icon-button navigation-toggle"
          title="Toggle navigation rail"
          aria-label="Toggle navigation rail"
          aria-controls="app-workspaces"
          aria-expanded={railOpen}
          ref={navToggle}
          onClick={onToggleRail}
        >
          <PanelLeft size={17} />
        </button>
        <div className="brand" aria-label="Atelier CV">
          <span className="brand-mark" aria-hidden="true">
            a<span>⌁</span>
          </span>
          <span aria-hidden="true">
            atelier<span className="brand-cv">cv</span>
          </span>
        </div>
        <span className="top-divider" />
        {header}
      </header>
      <div className="studio-shell" data-nav-open={railOpen}>
        <nav
          className="app-rail"
          id="app-workspaces"
          aria-label="Workspaces"
          hidden={!railOpen}
          ref={nav}
        >
          {workspaces.map(({ id, label, icon: Icon, ...item }) => (
            <button
              type="button"
              key={id}
              className="app-rail-button"
              title={"accessibleLabel" in item ? item.accessibleLabel : label}
              aria-label={
                "accessibleLabel" in item ? item.accessibleLabel : label
              }
              aria-current={id === workspace ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="workspace-host">{children}</div>
      </div>
      {overlays}
    </div>
  );
}
