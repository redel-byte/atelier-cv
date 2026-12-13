"use client";
import { useEffect, useRef, useState } from "react";
import {
  FileCode2,
  Image,
  Play,
  LoaderCircle,
  Check,
  AlertCircle,
  RefreshCw,
  Download,
  ChevronDown,
  Terminal,
  Maximize2,
  Columns2,
  Code2,
  PanelLeft,
  PanelRight,
  X,
} from "lucide-react";
import type { ResumeDocument } from "@/lib/schema";
import type { CompileDiagnostic, CompileResult } from "@/lib/compile-client";
import { visualFingerprint } from "@/lib/source-document";
import { getAsset } from "@/lib/persistence";
import LatexEditor from "./LatexEditor";
import PdfPreview from "./PdfPreview";

export default function SourceWorkspace({
  document: doc,
  compile,
  status,
  error,
  diagnostics,
  onChange,
  onCompile,
  onAutoCompile,
  onReset,
  onExport,
  onOpenPdf,
  onHistoryChange,
}: {
  document: ResumeDocument;
  compile: CompileResult | null;
  status: string;
  error: string;
  diagnostics: CompileDiagnostic[];
  onChange: (code: string) => void;
  onCompile: () => void;
  onAutoCompile: (enabled: boolean) => void;
  onReset: () => void;
  onExport: (type: "pdf" | "tex" | "zip" | "json") => void;
  onOpenPdf: () => void;
  onHistoryChange: (history: { undo: boolean; redo: boolean }) => void;
}) {
  const previewRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [showLogs, setShowLogs] = useState(false);
  const [stacked, setStacked] = useState(false);
  const [desktopFilesOpen, setDesktopFilesOpen] = useState(true);
  const [compactFilesOpen, setCompactFilesOpen] = useState(false);
  const filesOpen = stacked ? compactFilesOpen : desktopFilesOpen;
  const setFilesOpen = stacked ? setCompactFilesOpen : setDesktopFilesOpen;
  const [codeOpen, setCodeOpen] = useState(true);
  const [pdfOpen, setPdfOpen] = useState(true);
  function toggleCode() {
    if (codeOpen && !pdfOpen) setPdfOpen(true);
    setCodeOpen((value) => !value);
  }
  function togglePdf() {
    if (pdfOpen && !codeOpen) setCodeOpen(true);
    setPdfOpen((value) => !value);
  }
  const [jump, setJump] = useState<{ number: number; serial: number }>();
  const [activeFile, setActiveFile] = useState<"tex" | "photo">("tex");
  const [photo, setPhoto] = useState("");
  const [ratio, setRatio] = useState(0.49);
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 680px)");
    const update = () => setStacked(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!previewRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0)
        setWidth(Math.max(160, Math.min(900, entry.contentRect.width - 12)));
    });
    observer.observe(previewRef.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    setPhoto("");
    if (doc.header.photoAssetId)
      void getAsset(doc.header.photoAssetId)
        .then((asset) => {
          if (active && asset)
            setPhoto(`data:${asset.mime};base64,${asset.data}`);
        })
        .catch(() => {
          if (active) setPhoto("");
        });
    return () => {
      active = false;
    };
  }, [doc.header.photoAssetId]);
  useEffect(() => {
    if (error) setShowLogs(true);
  }, [error]);
  const stale = doc.source?.baseFingerprint !== visualFingerprint(doc);
  const split = codeOpen && pdfOpen;
  const tracks = split
    ? `minmax(0,${ratio}fr) 7px minmax(0,${1 - ratio}fr)`
    : "minmax(0,1fr)";

  function clampRatio(value: number) {
    return Math.min(0.72, Math.max(0.28, value));
  }

  function dragDivider(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      const bounds = gridRef.current?.getBoundingClientRect();
      if (bounds) {
        const offset = stacked ? e.clientY - bounds.top : e.clientX - bounds.left;
        const size = stacked ? bounds.height : bounds.width;
        if (size > 0) setRatio(clampRatio(offset / size));
      }
    };
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  }
  return (
    <section
      className="source-workspace"
      data-stacked={stacked}
      aria-label="LaTeX compilation workspace"
    >
      <div className="source-workspace-toolbar">
        <div className="source-project-title">
          <FileCode2 size={17} />
          <strong>LaTeX workspace</strong>
          <span>main.tex</span>
        </div>
        <div
          className="source-panel-toggles"
          aria-label="Source workspace panels"
        >
          <button
            className="icon-button"
            aria-label="Toggle project files"
            title="Toggle project files"
            aria-expanded={filesOpen}
            aria-controls="source-project-files"
            onClick={() => setFilesOpen((value) => !value)}
          >
            <PanelLeft size={15} />
          </button>
          <button
            className="icon-button"
            aria-label="Toggle source editor"
            title="Toggle source editor"
            aria-expanded={codeOpen}
            aria-controls="source-code-pane"
            onClick={toggleCode}
          >
            <Code2 size={15} />
          </button>
          <button
            className="icon-button"
            aria-label="Toggle source PDF preview"
            title="Toggle source PDF preview"
            aria-expanded={pdfOpen}
            aria-controls="source-preview-pane"
            onClick={togglePdf}
          >
            <PanelRight size={15} />
          </button>
        </div>
        <label className="source-auto">
          <input
            type="checkbox"
            aria-label="Auto compile LaTeX"
            checked={doc.source?.autoCompile ?? true}
            onChange={(e) => onAutoCompile(e.target.checked)}
          />
          Auto compile
        </label>
        <button
          className="primary-button source-compile"
          onClick={onCompile}
          disabled={status === "compiling"}
          aria-label="Recompile LaTeX"
        >
          {status === "compiling" ? (
            <LoaderCircle className="spin" size={15} />
          ) : (
            <Play size={14} />
          )}{" "}
          {status === "compiling" ? "Compiling…" : "Recompile"}
          <kbd>Ctrl ↵</kbd>
        </button>
        <button
          className="subtle-button"
          onClick={onOpenPdf}
          aria-label="PDF preview"
          title="Open full-size PDF preview"
        >
          <Maximize2 size={15} />
          PDF preview
        </button>
        <button
          className="subtle-button"
          onClick={() => setShowLogs(!showLogs)}
          aria-expanded={showLogs}
          aria-controls="source-compiler-logs"
        >
          <Terminal size={15} />
          Logs {error && <span className="source-error-count">1</span>}
        </button>
      </div>
      <div className="source-mode-note">
        <Code2 size={14} />
        <span>
          Source mode is active. Your custom LaTeX is used for PDF and source
          exports. Visual content stays separate.
        </span>
        <button
          onClick={onReset}
          title="Replace main.tex with the current visual resume; undo is available"
        >
          <RefreshCw size={12} />
          Generate from visual
        </button>
      </div>
      {stale && (
        <div className="source-drift-note">
          Visual content has changed since this source copy was created. Your
          source edits are preserved. Generate from visual only when you want to
          replace them.
        </div>
      )}
      <div className="source-body">
        <aside className="source-files" id="source-project-files" hidden={!filesOpen}>
          <div className="source-files-heading">
            <h3>Project files</h3>
            <button
              className="icon-button"
              aria-label="Close project files"
              onClick={() => setFilesOpen(false)}
            >
              <X size={12} />
            </button>
          </div>
          <button
            className={activeFile === "tex" ? "active" : ""}
            onClick={() => {
              setCodeOpen(true);
              setActiveFile("tex");
              setCompactFilesOpen(false);
              requestAnimationFrame(() =>
                window.dispatchEvent(
                  new CustomEvent("atelier:source-command", {
                    detail: "focus",
                  }),
                ),
              );
            }}
          >
            <FileCode2 size={15} />
            main.tex
          </button>
          {photo && (
            <button
              className={activeFile === "photo" ? "active" : ""}
              onClick={() => {
                setCodeOpen(true);
                setActiveFile("photo");
                setCompactFilesOpen(false);
              }}
            >
              <Image size={15} />
              photo.png
            </button>
          )}
          <div className="source-file-note">
            Single-file project
            <br />
            pdfLaTeX
            <br />
            <span>
              Text, macros and supported packages. File access and shell
              commands are disabled.
            </span>
          </div>
          <button
            className="source-file-export"
            onClick={() => onExport("zip")}
          >
            <Download size={13} />
            Save project ZIP
          </button>
        </aside>
        <div
          className="source-split"
          ref={gridRef}
          style={{
            gridTemplateColumns: stacked ? "minmax(0,1fr)" : tracks,
            gridTemplateRows: stacked ? tracks : "minmax(0,1fr)",
          }}
        >
          <div className="source-code-pane" id="source-code-pane" hidden={!codeOpen}>
            <div className="source-pane-heading">
              <span>
                <FileCode2 size={14} />
                main.tex
              </span>
              <span>
                Editable source
                <button
                  className="icon-button"
                  aria-label="Close source editor"
                  onClick={toggleCode}
                >
                  <X size={12} />
                </button>
              </span>
            </div>
            <div className="source-editor-host" hidden={activeFile !== "tex"}>
              <LatexEditor
                value={doc.source?.code ?? ""}
                onChange={onChange}
                onCompile={onCompile}
                onHistoryChange={onHistoryChange}
                line={jump}
              />
            </div>
            {activeFile === "photo" && (
              <div className="source-asset-preview">
                <img src={photo} alt="Project photo" />
                <p>photo.png · Used by the compiler</p>
                <button
                  className="subtle-button"
                  onClick={() => setActiveFile("tex")}
                >
                  Back to main.tex
                </button>
              </div>
            )}
          </div>
          <div
            className="source-divider"
            hidden={!split}
            role="separator"
            aria-label="Resize source and PDF panes"
            aria-orientation={stacked ? "horizontal" : "vertical"}
            aria-controls="source-code-pane"
            aria-valuemin={28}
            aria-valuemax={72}
            aria-valuenow={Math.round(ratio * 100)}
            tabIndex={0}
            onPointerDown={dragDivider}
            onKeyDown={(e) => {
              const previous = stacked ? "ArrowUp" : "ArrowLeft";
              const next = stacked ? "ArrowDown" : "ArrowRight";
              if (e.key !== previous && e.key !== next) return;
              e.preventDefault();
              setRatio((value) => clampRatio(value + (e.key === previous ? -0.025 : 0.025)));
            }}
          />
          <div className="source-pdf-pane" id="source-preview-pane" hidden={!pdfOpen}>
            <div className="source-pane-heading">
              <span>
                <Columns2 size={14} />
                PDF preview
              </span>
              <span>
                {compile
                  ? `${compile.pages} ${compile.pages === 1 ? "page" : "pages"}`
                  : "Waiting for compilation"}
                <button
                  className="icon-button"
                  aria-label="Close source PDF preview"
                  onClick={togglePdf}
                >
                  <X size={12} />
                </button>
              </span>
            </div>
            <div className="source-preview-scroll" ref={previewRef}>
              {compile ? (
                <PdfPreview data={compile.pdf} width={width} />
              ) : (
                <div className="source-preview-empty">
                  {status === "compiling" ? (
                    <LoaderCircle size={27} className="spin" />
                  ) : (
                    <FileCode2 size={29} />
                  )}
                  <h3>
                    {error
                      ? "Compilation needs attention"
                      : "Your compiled PDF appears here"}
                  </h3>
                  <p>
                    {error
                      ? "Correct the reported source error and recompile."
                      : "Edit main.tex and recompile, or leave Auto compile enabled."}
                  </p>
                </div>
              )}
            </div>
            {error && compile && (
              <div className="source-last-good">
                <AlertCircle size={13} />
                Last successful PDF shown. The current source has errors.
              </div>
            )}
          </div>
        </div>
      </div>
      {showLogs && (
        <section
          className="source-logs"
          id="source-compiler-logs"
          aria-label="LaTeX compiler diagnostics"
        >
          <header>
            <strong>
              <Terminal size={14} />
              Compiler output
            </strong>
            <span>
              {error
                ? "Compilation failed"
                : status === "compiling"
                  ? "Compiling…"
                  : compile
                    ? "Compilation completed"
                    : "No compilation yet"}
            </span>
            <button
              aria-label="Close compiler logs"
              onClick={() => setShowLogs(false)}
            >
              Hide
            </button>
          </header>
          <div className="source-log-scroll">
            {diagnostics.length ? (
              diagnostics.map((item, index) => (
                <button
                  key={index}
                  className={`source-diagnostic ${item.severity}`}
                  disabled={!item.line}
                  onClick={() => {
                    setCodeOpen(true);
                    setActiveFile("tex");
                    setJump({ number: item.line!, serial: Date.now() });
                  }}
                >
                  <span>
                    {item.severity === "error" ? (
                      <AlertCircle size={14} />
                    ) : (
                      <Check size={14} />
                    )}
                  </span>
                  <code>
                    {item.line ? `main.tex:${item.line}` : item.severity}
                  </code>
                  <span>{item.message}</span>
                </button>
              ))
            ) : error ? (
              <p role="alert">{error}</p>
            ) : (
              <p>
                {compile
                  ? "PDF compiled successfully. No errors."
                  : "Compile the project to view errors and warnings."}
              </p>
            )}
            {compile?.warnings.map((warning, index) => (
              <p className="source-log-warning" key={index}>
                {warning}
              </p>
            ))}
          </div>
        </section>
      )}
      <footer className="source-status">
        <span
          className={
            error ? "failed" : status === "compiling" ? "working" : "success"
          }
        >
          {status === "compiling" ? (
            <LoaderCircle size={12} className="spin" />
          ) : error ? (
            <AlertCircle size={12} />
          ) : (
            <Check size={12} />
          )}{" "}
          {error
            ? "Source needs correction"
            : status === "compiling"
              ? "Running pdfLaTeX…"
              : status === "pending"
                ? "Changes waiting to compile"
                : compile
                  ? "PDF compiled with pdfLaTeX"
                  : "Ready to compile"}
        </span>
        <span>UTF-8 · LaTeX · Local compilation</span>
      </footer>
    </section>
  );
}
