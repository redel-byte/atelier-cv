import { useEffect, useState } from "react";
import {
  Check,
  ChevronRight,
  Copy,
  FileText,
  History,
  LoaderCircle,
  Plus,
  Upload,
} from "lucide-react";
import { listDocuments } from "@/lib/persistence";
import type { ResumeDocument } from "@/lib/schema";

export function DocumentsWorkspace({
  current,
  onOpen,
  onCreate,
  onImport,
  onDuplicate,
  onHistory,
}: {
  current: ResumeDocument;
  onOpen: (resume: ResumeDocument) => Promise<void>;
  onCreate: () => Promise<void>;
  onImport: () => void;
  onDuplicate: () => Promise<void>;
  onHistory: () => void;
}) {
  const [documents, setDocuments] = useState<ResumeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void listDocuments()
      .then((items) => {
        if (active) setDocuments(items);
      })
      .catch(() => {
        if (active) setError("Saved resumes could not be read.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function open(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not open the resume.",
      );
    } finally {
      setBusy(false);
    }
  }

  const resumes = [
    current,
    ...documents.filter((resume) => resume.id !== current.id),
  ];
  return (
    <main
      className="app-workspace-page documents-workspace"
      aria-labelledby="documents-title"
    >
      <header className="app-workspace-header">
        <div>
          <h1 id="documents-title">Documents</h1>
          <p>Resumes and tailored variants saved on this device.</p>
        </div>
        <div className="app-workspace-actions">
          <button
            type="button"
            className="subtle-button"
            onClick={onImport}
            disabled={busy}
          >
            <Upload size={16} /> Import
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void open(onCreate)}
            disabled={busy}
          >
            <Plus size={16} /> New example resume
          </button>
        </div>
      </header>
      <div className="app-workspace-content">
        <div className="document-library-actions">
          <button
            type="button"
            className="subtle-button"
            onClick={() => void open(onDuplicate)}
            disabled={busy}
          >
            <Copy size={16} /> Duplicate current resume
          </button>
          <button
            type="button"
            className="subtle-button"
            onClick={onHistory}
            disabled={busy}
          >
            <History size={16} /> Version history
          </button>
        </div>
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        {loading && (
          <p className="empty-message" role="status">
            <LoaderCircle size={16} className="spin" /> Reading saved resumes…
          </p>
        )}
        <div className="documents-list">
          {resumes.map((resume) => {
            const active = resume.id === current.id;
            return (
              <button
                type="button"
                key={resume.id}
                className={active ? "current" : undefined}
                onClick={() => void open(() => onOpen(resume))}
                disabled={busy}
              >
                <FileText size={24} aria-hidden="true" />
                <span className="document-row-title">
                  <strong>{resume.metadata.title}</strong>
                  <small>
                    {resume.sections.length} sections · Updated{" "}
                    {new Date(resume.metadata.updatedAt).toLocaleDateString()}
                  </small>
                </span>
                {active ? (
                  <>
                    <span className="document-active-label">Current</span>
                    <Check size={16} aria-hidden="true" />
                  </>
                ) : (
                  <ChevronRight size={16} aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
}
