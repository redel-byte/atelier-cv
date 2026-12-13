import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Braces,
  Check,
  ChevronDown,
  Code2,
  Download,
  FileJson,
  FileText,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";

export type ExportKind =
  "pdf" | "docx" | "docx-visual" | "tex" | "zip" | "json";

export function DocumentHeader({
  title,
  saveStatus,
  onRename,
  source,
  onExport,
  tools,
}: {
  title: string;
  saveStatus: string;
  onRename: (title: string) => void;
  source: boolean;
  onExport: (kind: ExportKind) => void;
  tools?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function closeOutside(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", closeOutside);
    return () => document.removeEventListener("mousedown", closeOutside);
  }, [open]);

  const formats = [
    {
      id: "pdf",
      name: "PDF document",
      note: "Typeset with LaTeX · selectable text",
      icon: FileText,
      tag: "PDF",
    },
    {
      id: "docx",
      name: "Word document",
      note: source
        ? "From the active LaTeX draft where supported"
        : "Editable text and headings",
      icon: FileText,
      tag: "DOCX",
    },
    {
      id: "docx-visual",
      name: "Word from visual resume",
      note: "Export the separate Editor draft",
      icon: FileText,
    },
    { id: "tex", name: "LaTeX source", note: "Editable .tex", icon: Code2 },
    {
      id: "zip",
      name: "LaTeX + assets",
      note: "Complete source ZIP package",
      icon: Braces,
    },
    {
      id: "json",
      name: "Editable project",
      note: "JSON document + image assets",
      icon: FileJson,
    },
  ] as const;
  const SaveIcon =
    saveStatus === "Saving…"
      ? LoaderCircle
      : /failed|Could not/.test(saveStatus)
        ? TriangleAlert
        : Check;

  return (
    <>
      <div className="document-title-wrap">
        <input
          aria-label="Document title"
          maxLength={200}
          className="document-title"
          value={title}
          onChange={(event) => onRename(event.target.value)}
        />
        <span className="save-state" role="status" title={saveStatus}>
          <SaveIcon
            size={13}
            className={SaveIcon === LoaderCircle ? "spin" : undefined}
            aria-hidden="true"
          />
          <span>{saveStatus}</span>
        </span>
      </div>
      <div className="topbar-tools">
        {tools}
        <div
          className="export-wrap"
          ref={ref}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              setOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !open) return;
            event.preventDefault();
            setOpen(false);
            trigger.current?.focus();
          }}
        >
          <button
            type="button"
            className="primary-button export-button"
            aria-label="Export resume"
            aria-expanded={open}
            aria-controls="resume-export-formats"
            ref={trigger}
            onClick={() => setOpen((value) => !value)}
          >
            <Download size={16} />
            <span>Export</span>
            <ChevronDown size={14} />
          </button>
          {open && (
            <div
              className="export-menu"
              id="resume-export-formats"
              aria-label="Export formats"
            >
              {formats
                .filter(({ id }) => source || id !== "docx-visual")
                .map(({ id, name, note, icon: Icon, ...format }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      trigger.current?.focus();
                      onExport(id);
                    }}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>
                      <strong>{name}</strong>
                      <small>{note}</small>
                    </span>
                    {"tag" in format && (
                      <span className="menu-tag">{format.tag}</span>
                    )}
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
