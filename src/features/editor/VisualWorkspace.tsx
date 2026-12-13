import type { CompilationStatus } from "@/features/latex/useDocumentCompilation";
import {
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import {
  Grid2X2,
  LoaderCircle,
  LockKeyhole,
  LockKeyholeOpen,
  Maximize,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { IconButton } from "@/components/Controls";
import Paper from "@/components/Paper";
import PdfPreview from "@/components/PdfPreview";
import type { Proposal } from "@/lib/ai";
import type { CompileResult } from "@/lib/compile-client";
import type { ProjectSuggestion } from "@/lib/job-projects";
import type { ResumeDocument } from "@/lib/schema";
import { useEditor } from "@/lib/store";

export type DocumentView = "edit" | "pdf" | "source";

export const PX_MM = 96 / 25.4;

type ReviewCanvas = {
  activeProposal?: Proposal;
  previewProposal?: Proposal;
  previewDocument: ResumeDocument | null;
  proposalSourceProblem: string | null;
  showingSuggestedPdf: boolean;
  suggestionPdfError: string;
  suggestionPdfBusy: boolean;
  marginSuggestion?: Proposal | ProjectSuggestion;
  marginTop: number;
  acceptingSuggestion: boolean;
  setProposalText: (text: string) => void;
  acceptMarginSuggestion: () => Promise<void>;
  setDecision: (id: string, decision: "accepted" | "rejected") => void;
  retrySuggestion: () => void;
  onShowControls: () => void;
};

type Compilation = {
  displayedPdf: CompileResult | null;
  compile: CompileResult | null;
  compileStatus: CompilationStatus;
  compileError: string;
  diagnostics: string[];
  compileNow: () => Promise<CompileResult | null>;
};

export function VisualWorkspace({
  doc,
  view,
  zoom,
  setZoom,
  stageRef,
  workspaceRef,
  onChoosePhoto,
  onFit,
  mode,
  compilation,
  review,
}: {
  doc: ResumeDocument;
  view: DocumentView;
  zoom: number;
  setZoom: Dispatch<SetStateAction<number>>;
  stageRef: RefObject<HTMLDivElement | null>;
  workspaceRef: RefObject<HTMLDivElement | null>;
  onChoosePhoto: () => void;
  onFit: () => void;
  mode: (value: "structured" | "freeform") => void;
  compilation: Compilation;
  review: ReviewCanvas;
}) {
  const [paperHeight, setPaperHeight] = useState(1123);
  const [grid, setGrid] = useState(false);
  const {
    activeProposal,
    previewProposal,
    previewDocument,
    proposalSourceProblem,
    showingSuggestedPdf,
    suggestionPdfError,
    suggestionPdfBusy,
    marginSuggestion,
    marginTop,
    acceptingSuggestion,
    setProposalText,
    acceptMarginSuggestion,
    setDecision,
    retrySuggestion,
    onShowControls,
  } = review;
  const {
    displayedPdf,
    compile,
    compileStatus,
    compileError,
    diagnostics,
    compileNow,
  } = compilation;
  const paperWidth = (doc.page.format === "A4" ? 210 : 215.9) * PX_MM;
  const pageHeight = (doc.page.format === "A4" ? 297 : 279.4) * PX_MM;
  const warnings = [
    ...diagnostics,
    ...(paperHeight > pageHeight + 10 && doc.layout.mode === "structured"
      ? [
          "The editing canvas exceeds one page. The compiled PDF flows onto additional pages; check PDF preview.",
        ]
      : []),
    ...(doc.layout.mode === "freeform"
      ? [
          "Free canvas: section positions are preserved on one page. Check for overlap and reading-order changes in PDF preview.",
        ]
      : []),
  ];

  return (
    <div
      className="visual-workspace"
      hidden={view === "source"}
      data-active-view={view}
    >
      {activeProposal && (
        <div className="inline-suggestion-banner" role="status">
          <Sparkles size={14} />
          <span>
            {proposalSourceProblem
              ? "The source evidence changed. Analyze again before accepting."
              : showingSuggestedPdf
                ? suggestionPdfBusy
                  ? "Compiling the suggested wording…"
                  : suggestionPdfError ||
                    "Suggested PDF · This draft is not saved or exported until accepted."
                : view === "edit"
                  ? "Highlighted text is a suggestion. Edit your CV here, then accept or reject on the left."
                  : "PDF of your saved resume. Preview the suggestion from the left sidebar."}
          </span>
          <button
            onClick={() => {
              onShowControls();
            }}
          >
            Show controls
          </button>
        </div>
      )}
      <div className="canvas-toolbar">
        <div className="mode-select">
          <select
            aria-label="Layout mode"
            value={doc.layout.mode}
            onChange={(e) => mode(e.target.value as "structured" | "freeform")}
          >
            <option value="structured">Structured layout</option>
            <option value="freeform">Free canvas</option>
          </select>
          {doc.layout.mode === "structured" ? (
            <LockKeyhole size={13} />
          ) : (
            <LockKeyholeOpen size={13} />
          )}
        </div>
        <span className="toolbar-divider" />
        <span className="paper-size-label">
          {doc.page.format}{" "}
          <span>{doc.page.format === "A4" ? "210 × 297" : "216 × 279"} mm</span>
        </span>
        <span className="canvas-gesture-hint">
          Scroll to zoom · Middle-drag to pan
        </span>
        <div className="canvas-toolbar-right">
          <IconButton
            icon={Grid2X2}
            label="Toggle alignment grid"
            active={grid}
            onClick={() => setGrid(!grid)}
          />
        </div>
      </div>
      <div
        ref={workspaceRef}
        className={`canvas-scroll ${grid ? "canvas-grid" : ""} ${marginSuggestion ? "with-margin-suggestion" : ""}`}
        aria-label="Resume canvas"
        title="Scroll to zoom. Hold the middle mouse button and drag to pan."
      >
        <div
          ref={stageRef}
          className="canvas-stage"
          style={{
            width: paperWidth * zoom,
            height:
              (view === "pdf" && displayedPdf
                ? displayedPdf.pages * pageHeight
                : Math.max(pageHeight, paperHeight)) * zoom,
          }}
        >
          <div className="ruler-top" aria-hidden="true">
            {Array.from({ length: 11 }, (_, i) => (
              <span key={i} style={{ left: `${((i * 20) / 210) * 100}%` }}>
                {i * 20}
                <i />
              </span>
            ))}
          </div>
          <div className="ruler-left" aria-hidden="true">
            {Array.from({ length: 15 }, (_, i) => (
              <span key={i} style={{ top: `${i * 20 * PX_MM * zoom}px` }}>
                {i * 20}
                <i />
              </span>
            ))}
          </div>
          <div className="canvas-page-label">
            <span>Page 1</span>
            <span>
              {view === "pdf" ? "Verified LaTeX output" : "Live editing canvas"}
            </span>
          </div>
          {marginSuggestion && (
            <aside
              className="canvas-suggestion"
              key={marginSuggestion.id}
              aria-label="Suggestion beside your resume"
              style={{ top: marginTop }}
            >
              <details>
                <summary>
                  {"fieldId" in marginSuggestion
                    ? marginSuggestion.axis === "profile"
                      ? "Profile"
                      : "Wording"
                    : "Project"}
                </summary>
                <div className="canvas-suggestion-text">
                  {"fieldId" in marginSuggestion ? (
                    marginSuggestion.after
                  ) : (
                    <>
                      <strong>{marginSuggestion.name}</strong>
                      <p>{marginSuggestion.description}</p>
                    </>
                  )}
                </div>
              </details>
              <button
                className="accept-button"
                disabled={
                  acceptingSuggestion ||
                  ("fieldId" in marginSuggestion &&
                    marginSuggestion.requiresUserConfirmation)
                }
                onClick={() => void acceptMarginSuggestion()}
              >
                Accept
              </button>
              <button
                className="subtle-button"
                disabled={acceptingSuggestion}
                onClick={() => setDecision(marginSuggestion.id, "rejected")}
              >
                Refuse
              </button>
            </aside>
          )}
          <div
            className="paper-transform"
            style={{ transform: `scale(${zoom})`, width: paperWidth }}
          >
            <div className="editor-canvas-layer" hidden={view !== "edit"}>
              <Paper
                doc={previewDocument ?? doc}
                paperId="resume-paper"
                proposedFieldId={previewProposal?.fieldId}
                onFieldChange={(id, text) => {
                  if (id === previewProposal?.fieldId) setProposalText(text);
                  else useEditor.getState().field(id, text);
                }}
                grid={grid}
                onPhoto={() => {
                  onChoosePhoto();
                }}
                onHeight={setPaperHeight}
              />
            </div>
            <div className="pdf-canvas-layer" hidden={view !== "pdf"}>
              {displayedPdf ? (
                <PdfPreview data={displayedPdf.pdf} width={paperWidth} />
              ) : (
                <div
                  className="empty-pdf"
                  style={{ width: paperWidth, height: pageHeight }}
                >
                  <LoaderCircle
                    size={30}
                    className={compileStatus === "error" ? "" : "spin"}
                  />
                  <h3>
                    {(
                      showingSuggestedPdf
                        ? suggestionPdfError
                        : compileStatus === "error"
                    )
                      ? "Compilation needs attention"
                      : "Typesetting your resume"}
                  </h3>
                  <p>
                    {(showingSuggestedPdf
                      ? suggestionPdfError
                      : compileError) ||
                      "Your genuine LaTeX PDF will appear here."}
                  </p>
                  <button
                    className="primary-button"
                    onClick={() =>
                      showingSuggestedPdf
                        ? retrySuggestion()
                        : void compileNow()
                    }
                  >
                    Compile again
                  </button>
                </div>
              )}
            </div>
          </div>
          <div
            className="page-under-label"
            style={{
              top: Math.max(pageHeight, paperHeight) * zoom + 16,
            }}
          >
            <ShieldCheck size={13} />
            <span>
              {view === "pdf"
                ? "Selectable text · Embedded fonts · Real hyperlinks"
                : "Your edits are local. Your export is LaTeX."}
            </span>
          </div>
        </div>
      </div>
      {(compileError || warnings.length > 0) && (
        <details
          className={`diagnostics ${compileError ? "has-error" : ""}`}
          open={!!compileError}
        >
          <summary>
            <TriangleAlert size={14} />
            {compileError
              ? "Compilation failed — last successful preview retained"
              : `${warnings.length} layout ${warnings.length === 1 ? "note" : "notes"}`}
            <span>Details</span>
          </summary>
          <div>
            {compileError && <p role="alert">{compileError}</p>}
            {warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
            <button className="text-button" onClick={() => void compileNow()}>
              <RefreshCw size={13} />
              Retry compilation
            </button>
          </div>
        </details>
      )}
      <footer className="workspace-footer">
        <div className={`compile-state ${compileStatus}`}>
          <span />
          {compileStatus === "compiling" ? (
            <>
              <LoaderCircle className="spin" size={12} />
              Compiling LaTeX…
            </>
          ) : compileStatus === "pending" ? (
            "Changes pending compilation"
          ) : compileStatus === "error" ? (
            "Check compiler diagnostics"
          ) : compile ? (
            `LaTeX ready · ${compile.pages} ${compile.pages === 1 ? "page" : "pages"}`
          ) : (
            "Connecting to compiler"
          )}
        </div>
        <div className="zoom-controls">
          <IconButton
            icon={Minus}
            label="Zoom out"
            onClick={() => setZoom((z) => Math.max(Math.min(z, 0.3), z - 0.1))}
          />
          <select
            aria-label="Zoom level"
            value={Math.round(zoom * 100)}
            onChange={(e) => setZoom(Number(e.target.value) / 100)}
          >
            {Array.from(
              new Set([30, 50, 68, 75, 100, 125, 150, Math.round(zoom * 100)]),
            )
              .sort((a, b) => a - b)
              .map((z) => (
                <option key={z} value={z}>
                  {z}%
                </option>
              ))}
          </select>
          <IconButton
            icon={Plus}
            label="Zoom in"
            onClick={() => setZoom((z) => Math.min(1.5, z + 0.1))}
          />
          <span />
          <IconButton
            icon={Maximize}
            label="Fit page"
            onClick={() => {
              onFit();
            }}
          />
        </div>
      </footer>
    </div>
  );
}
