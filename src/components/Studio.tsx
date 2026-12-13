"use client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlignLeft,
  Check,
  Eye,
  LoaderCircle,
  PanelLeft,
  PanelLeftClose,
  PanelRight,
  PanelRightClose,
  Redo2,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { useEditor } from "@/lib/store";
import {
  ResumeDocumentSchema,
  cloneDocument,
  findField,
  fieldSection,
  uid,
  type ResumeDocument,
} from "@/lib/schema";
import { exportLatex, sourceFromVisual } from "@/lib/source-document";
import SourceWorkspace from "./SourceWorkspace";
import type { CompileResult } from "@/lib/compile-client";
import {
  loadActive,
  saveDocument,
  putAsset,
  getAsset,
  clearLocalData,
} from "@/lib/persistence";
import {
  download,
  pdfBlob,
  exportProject,
  exportSource,
  exportWord,
} from "@/lib/exports";
import { validateProposal, type Proposal } from "@/lib/ai";
import { createReviewDocument, reviewSourceProblem } from "@/lib/ai-review";
import {
  checkProjectSuggestion,
  updateSuggestedProject,
  type ProjectSuggestion,
} from "@/lib/job-projects";
import AISuggestions from "./AISuggestions";
import Inspector from "./Inspector";
import { useCanvasNavigation } from "./useCanvasNavigation";
import Assistant, { type JobAnalysis } from "./Assistant";
import { IconButton } from "./Controls";
import { AppShell, type Workspace } from "./layout/AppShell";
import {
  DocumentHeader,
  type ExportKind,
} from "@/features/documents/DocumentHeader";
import { DocumentsWorkspace } from "@/features/documents/DocumentsWorkspace";
import {
  EditorToolBar,
  EditorTools,
  type EditorPanel,
  type EditorTool,
} from "@/features/editor/EditorTools";
import {
  PX_MM,
  VisualWorkspace,
  type DocumentView,
} from "@/features/editor/VisualWorkspace";
import {
  GitHubIntegrationSettings,
  useGitHubPreferences,
} from "@/features/ai/GitHubContext";
import {
  SettingsWorkspace,
  type SettingsSection,
} from "@/features/settings/SettingsWorkspace";

import {
  useDocumentCompilation,
  useSuggestedPdf,
} from "@/features/latex/useDocumentCompilation";

import { StudioDialogs, type StudioModal } from "./layout/StudioDialogs";

type AppWorkspace = "studio" | "documents" | "ai" | "settings";
const compactPanels = "(max-width: 760px)";

function editHistory(action: "undo" | "redo", sourceMode: boolean) {
  const focused = document.activeElement as HTMLElement | null;
  if (
    focused?.closest('.ai-suggestions, [data-ai-proposal="true"]') &&
    (focused.isContentEditable || focused.matches("input,textarea"))
  ) {
    document.execCommand(action);
    return;
  }
  if (sourceMode) {
    window.dispatchEvent(
      new CustomEvent("atelier:source-command", { detail: action }),
    );
  } else useEditor.getState()[action]();
}
export default function Studio({ seed }: { seed: ResumeDocument }) {
  const doc = useEditor((s) => s.document);
  const revision = useEditor((s) => s.revision);
  const selected = useEditor((s) => s.selected);
  const past = useEditor((s) => s.past);
  const future = useEditor((s) => s.future);
  const change = useEditor((s) => s.change);
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState<EditorPanel>("content");
  const [workspace, setWorkspace] = useState<AppWorkspace>("studio");
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>("general");
  const returnWorkspace = useRef<Exclude<AppWorkspace, "settings">>("studio");
  const [requestedAITab, setRequestedAITab] = useState<{
    tab: "review";
    revision: number;
  }>();
  const [githubPreferences, setGitHubPreferences, resetGitHubPreferences] =
    useGitHubPreferences();
  const [clearing, setClearing] = useState(false);
  const documentOperation = useRef(false);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autosaveWrite = useRef<Promise<void>>(Promise.resolve());
  const leftToggleRef = useRef<HTMLButtonElement>(null);
  const rightToggleRef = useRef<HTMLButtonElement>(null);
  const [modal, setModal] = useState<StudioModal>(null);
  const [aiSettingsMode, setAISettingsMode] = useState<
    "local" | "api" | undefined
  >();
  const [view, setView] = useState<DocumentView>("edit");
  const [railOpen, setRailOpen] = useState(true);
  const [panels, setPanels] = useState({
    edit: { left: true, right: true },
    source: { left: false, right: false },
    pdf: { left: false, right: false },
  });
  const [aiSession, setAISession] = useState<{
    analysis: JobAnalysis;
    baseline: ResumeDocument;
    jobDescription: string;
    decisions: Record<string, "accepted" | "rejected">;
  } | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [aiDrafts, setAIDrafts] = useState<Record<string, string>>({});
  const [aiPdfPreview, setAIPdfPreview] = useState(false);
  const [assistantReset, setAssistantReset] = useState(0);
  const [acceptingSuggestion, setAcceptingSuggestion] = useState(false);
  const acceptingSuggestionRef = useRef(false);
  const [marginTop, setMarginTop] = useState(0);
  const marginSuggestion =
    view === "edit" && panel !== "suggestions" && aiSession
      ? (aiSession.analysis.proposals.find(
          (proposal) => !aiSession.decisions[proposal.id],
        ) ??
        aiSession.analysis.projects?.suggestions.find(
          (project) => !aiSession.decisions[project.id],
        ))
      : undefined;
  const leftOpen = panels[view].left;
  const rightOpen = panels[view].right;
  const activeProposal = aiSession?.analysis.proposals.find(
    (p) => p.id === reviewId && !aiSession.decisions[p.id],
  );
  const proposedText = activeProposal
    ? (aiDrafts[activeProposal.id] ?? activeProposal.after)
    : "";
  const proposalSourceProblem = useMemo(() => {
    if (!doc || !activeProposal || !aiSession) return null;
    return (
      reviewSourceProblem(doc, activeProposal) ??
      validateProposal(activeProposal, doc, aiSession.jobDescription).error ??
      null
    );
  }, [doc, activeProposal, aiSession]);
  const previewProposal =
    activeProposal && !proposalSourceProblem && view !== "source"
      ? activeProposal
      : undefined;
  const previewDocument = useMemo(
    () =>
      doc && previewProposal
        ? createReviewDocument(doc, previewProposal, proposedText)
        : doc,
    [doc, previewProposal, proposedText],
  );
  const {
    compile,
    compileStatus,
    compileError,
    diagnostics,
    sourceDiagnostics,
    compileNow,
    requestCompile,
    compiledRevision,
    resetCompilation,
  } = useDocumentCompilation(doc, revision, ready);
  const {
    suggestionPdf,
    suggestionPdfError,
    suggestionPdfBusy,
    retrySuggestion,
  } = useSuggestedPdf(
    previewDocument,
    aiPdfPreview && view === "pdf" && !!previewProposal,
  );
  function setSide(side: "left" | "right", open: boolean) {
    const compact = window.matchMedia(compactPanels).matches;
    setPanels((current) => ({
      ...current,
      [view]: {
        ...(compact && open ? { left: false, right: false } : current[view]),
        [side]: open,
      },
    }));
    if (!open)
      (side === "left" ? leftToggleRef : rightToggleRef).current?.focus();
  }
  function openEditorTool(tool: EditorTool) {
    setPanel(tool);
    if (tool === "history" && view === "source") {
      openPdf();
      setPanels((current) => ({
        ...current,
        pdf: { ...current.pdf, left: true },
      }));
    } else {
      setSide("left", true);
    }
    setWorkspace("studio");
  }
  function showSuggestionControls() {
    setPanel("suggestions");
    setSide("left", true);
  }
  function openSettings(section: SettingsSection, mode?: "local" | "api") {
    if (workspace !== "settings") returnWorkspace.current = workspace;
    setAISettingsMode(mode);
    setSettingsSection(section);
    setWorkspace("settings");
  }
  function navigate(destination: Workspace) {
    if (destination === "settings") {
      if (workspace !== "settings") openSettings(settingsSection);
    } else if (destination === "editor") {
      if (view === "source" || (workspace === "studio" && view === "pdf"))
        useVisualEditor();
      setWorkspace("studio");
    } else if (destination === "latex") {
      openSource();
    } else {
      setWorkspace(destination);
    }
  }
  function setDecision(id: string, decision: "accepted" | "rejected") {
    setAISession((current) =>
      current
        ? { ...current, decisions: { ...current.decisions, [id]: decision } }
        : current,
    );
    if (reviewId === id)
      setReviewId(
        aiSession?.analysis.proposals.find(
          (p) => p.id !== id && !aiSession.decisions[p.id],
        )?.id ?? null,
      );
    setAIPdfPreview(false);
  }
  function setProposalText(text: string) {
    if (activeProposal)
      setAIDrafts((current) => ({
        ...current,
        [activeProposal.id]: text.slice(0, 18000),
      }));
  }
  function focusSuggestion(id: string) {
    setReviewId(id);
    setPanel("suggestions");
    setPanels((current) => ({
      ...current,
      edit: {
        ...current.edit,
        left: true,
        right: window.matchMedia(compactPanels).matches
          ? false
          : current.edit.right,
      },
    }));
    setAIPdfPreview(false);
    setView("edit");
    setWorkspace("studio");
  }
  function openReviewWorkspace() {
    setRequestedAITab((selection) => ({
      tab: "review",
      revision: (selection?.revision ?? 0) + 1,
    }));
    setWorkspace("ai");
  }
  async function acceptMarginSuggestion() {
    if (!marginSuggestion || !aiSession || acceptingSuggestionRef.current)
      return;
    try {
      if ("fieldId" in marginSuggestion)
        await acceptProposal(
          marginSuggestion,
          aiSession.analysis.role,
          aiSession.baseline,
        );
      else
        await acceptProject(
          marginSuggestion,
          aiSession.analysis.role,
          aiSession.baseline,
        );
      setDecision(marginSuggestion.id, "accepted");
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "Could not accept this suggestion.",
      );
    }
  }
  const [sourceHistory, setSourceHistory] = useState({
    undo: false,
    redo: false,
  });
  useEffect(() => {
    if (view === "source" && !doc?.source?.enabled) setView("edit");
    if (view === "edit" && doc?.source?.enabled && !aiSession)
      setView("source");
  }, [view, doc?.source?.enabled, !!aiSession]);
  const [zoom, setZoom] = useState(0.68);
  const [dark, setDark] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Opening workspace…");
  const [notice, setNotice] = useState("");
  const wordExportPending = useRef(false);
  const [assetUrl, setAssetUrl] = useState("");
  const [compare, setCompare] = useState<{
    before: CompileResult;
    after: CompileResult;
  } | null>(null);
  const [compareBusy, setCompareBusy] = useState(false);
  const [fatal, setFatal] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const paper = stage?.querySelector("#resume-paper");
    if (!stage || !paper || !marginSuggestion || !doc) return;
    const target =
      "fieldId" in marginSuggestion
        ? paper.querySelector(
            `[data-field="${CSS.escape(marginSuggestion.fieldId)}"]`,
          )
        : paper.querySelector(
            `[data-section="${CSS.escape(doc.sections.find((section) => section.visible && section.type === "projects")?.id ?? "")}"]`,
          );
    const measure = () => {
      const page = stage.getBoundingClientRect();
      const anchor =
        target?.getBoundingClientRect().top ??
        Math.min(paper.getBoundingClientRect().bottom - 92, page.top + 200);
      setMarginTop(Math.max(0, Math.min(anchor - page.top, page.height - 115)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(paper);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [doc, marginSuggestion, workspace, zoom]);
  useCanvasNavigation(
    workspaceRef,
    stageRef,
    zoom,
    setZoom,
    ready && workspace === "studio" && view !== "source",
  );
  const scrollPositions = useRef<Record<DocumentView, number>>({
    edit: 0,
    pdf: 0,
    source: 0,
  });
  useLayoutEffect(() => {
    const surface = workspaceRef.current;
    if (!surface) return;
    surface.scrollTop = scrollPositions.current[view];
    return () => {
      scrollPositions.current[view] = surface.scrollTop;
    };
  }, [view, ready]);
  const variantOf = useRef<string | null>(null);
  const acceptanceQueue = useRef<Promise<void>>(Promise.resolve());
  const desktopActions = useRef<
    Partial<Record<DesktopAction, () => void | Promise<void>>>
  >({});
  const isDesktop = typeof window !== "undefined" && !!window.atelierDesktop;
  const toast = useCallback((message: string) => {
    setNotice(message);
  }, []);
  useEffect(() => {
    const native = window.atelierDesktop;
    if (!native) return;
    const offMenu = native.onMenuAction((action) => {
      void Promise.resolve(desktopActions.current[action]?.()).catch((e) =>
        toast(
          e instanceof Error ? e.message : "The action could not be completed.",
        ),
      );
    });
    const offClose = native.onBeforeClose(async () => {
      const current = useEditor.getState().document;
      if (current && !documentOperation.current) await saveDocument(current);
    });
    return () => {
      offMenu();
      offClose();
    };
  }, [toast]);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await loadActive();
        if (!active) return;
        useEditor
          .getState()
          .load(
            saved ? ResumeDocumentSchema.parse(saved) : structuredClone(seed),
          );
        setSaveStatus(saved ? "All changes saved" : "Saved on this device");
        setView(saved?.source?.enabled ? "source" : "edit");
      } catch {
        if (active) {
          useEditor.getState().load(structuredClone(seed));
          setSaveStatus("Draft recovery failed — starter opened");
          setFatal(
            "Your stored draft could not be read. Export your project regularly.",
          );
        }
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [seed]);
  useEffect(() => {
    if (!ready) return;
    const media = window.matchMedia(compactPanels);
    function collapseForCompactCanvas() {
      if (media.matches)
        setPanels((current) => ({
          ...current,
          edit: { left: false, right: false },
          pdf: { left: false, right: false },
        }));
    }
    collapseForCompactCanvas();
    media.addEventListener("change", collapseForCompactCanvas);
    if (window.innerWidth <= 1280) {
      const width = workspaceRef.current?.clientWidth || window.innerWidth - 65;
      setZoom(Math.max(0.3, Math.min(0.68, (width - 76) / 794)));
    }
    return () => media.removeEventListener("change", collapseForCompactCanvas);
  }, [ready]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4300);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!doc || !ready) return;
    setSaveStatus("Saving…");
    autosaveTimer.current = setTimeout(() => {
      autosaveTimer.current = null;
      if (documentOperation.current) return;
      autosaveWrite.current = autosaveWrite.current
        .then(() => saveDocument(doc))
        .then(() => {
          if (doc === useEditor.getState().document)
            setSaveStatus("All changes saved");
        })
        .catch(() => {
          setSaveStatus("Could not save");
          setFatal(
            "Device storage is unavailable or full. Download a JSON project to keep your work.",
          );
        });
    }, 350);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [doc, ready]);
  useEffect(() => {
    const flush = () => {
      const d = useEditor.getState().document;
      if (d && !documentOperation.current) void saveDocument(d);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);
  useEffect(() => {
    let alive = true;
    setAssetUrl("");
    if (doc?.header.photoAssetId)
      void getAsset(doc.header.photoAssetId).then((a) => {
        if (a && alive) setAssetUrl(`data:${a.mime};base64,${a.data}`);
      });
    return () => {
      alive = false;
    };
  }, [doc?.header.photoAssetId]);
  useEffect(() => {
    if (workspace !== "studio" || view !== "edit" || !previewProposal) return;
    const timer = setTimeout(() => {
      const surface = workspaceRef.current;
      const currentDocument = useEditor.getState().document;
      if (surface && currentDocument) {
        const width =
          (currentDocument.page.format === "A4" ? 210 : 215.9) * PX_MM;
        setZoom((value) =>
          Math.min(value, Math.max(0.3, (surface.clientWidth - 110) / width)),
        );
      }
      const fields = document.querySelectorAll<HTMLElement>(
        "#resume-paper [data-field]",
      );
      Array.from(fields)
        .find((node) => node.dataset.field === previewProposal.fieldId)
        ?.scrollIntoView({
          block: "center",
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "auto"
            : "smooth",
        });
    }, 80);
    return () => clearTimeout(timer);
  }, [workspace, view, previewProposal?.id]);
  useEffect(() => {
    if (!ready) return;
    const listener = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const editing =
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      const mod = e.ctrlKey || e.metaKey;
      if (
        editing &&
        target.closest('.ai-suggestions, [data-ai-proposal="true"]')
      ) {
        if (
          mod &&
          (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")
        ) {
          e.preventDefault();
          document.execCommand(
            e.key.toLowerCase() === "y" || e.shiftKey ? "redo" : "undo",
          );
        }
        return;
      }
      if (target.closest(".cm-editor") || e.defaultPrevented) return;
      if (
        editing &&
        workspace !== "studio" &&
        !target.matches(".document-title") &&
        e.key !== "Escape"
      )
        return;
      if (modal && e.key !== "Escape") return;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        editHistory(
          e.shiftKey ? "redo" : "undo",
          view !== "edit" && !!useEditor.getState().document?.source?.enabled,
        );
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        editHistory(
          "redo",
          view !== "edit" && !!useEditor.getState().document?.source?.enabled,
        );
        return;
      }
      if (e.key === "Escape") {
        setModal(null);
        if (workspace === "studio" && !modal && !editing)
          useEditor.getState().select(null);
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        const d = useEditor.getState().document;
        if (d && !documentOperation.current)
          void saveDocument(d).then(() =>
            toast("Resume saved on this device."),
          );
        return;
      }
      if (editing || modal) return;
      if (e.key === "?" || e.key === "F1") {
        e.preventDefault();
        setModal("shortcuts");
        return;
      }
      if (workspace !== "studio" || view === "source") return;
      if (mod && ["+", "=", "-"].includes(e.key)) {
        e.preventDefault();
        setZoom((z) =>
          e.key === "-"
            ? Math.max(Math.min(z, 0.3), z - 0.1)
            : Math.min(1.5, z + 0.1),
        );
      }
      if (view !== "edit") return;
      if (e.key === "Delete" || e.key === "Backspace") {
        const s = useEditor.getState();
        const section = s.document?.sections.find((s) => s.id === selected);
        if (section) {
          e.preventDefault();
          s.change("Delete section", (d) => {
            d.sections = d.sections.filter((x) => x.id !== section.id);
          });
        }
      }
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        const s = useEditor.getState();
        const section =
          s.document && selected
            ? fieldSection(s.document, selected)
            : undefined;
        const node = s.document?.layout.nodes.find((n) => n.id === section?.id);
        if (s.document?.layout.mode === "freeform" && node && !node.locked) {
          e.preventDefault();
          s.change(
            "Nudge section",
            (d) => {
              const n = d.layout.nodes.find((n) => n.id === node.id)!;
              const step = e.shiftKey ? 5 : 0.5;
              if (e.key === "ArrowLeft") n.xMm = Math.max(0, n.xMm - step);
              if (e.key === "ArrowRight")
                n.xMm = Math.min(210 - n.widthMm, n.xMm + step);
              if (e.key === "ArrowUp") n.yMm = Math.max(0, n.yMm - step);
              if (e.key === "ArrowDown") n.yMm = Math.min(285, n.yMm + step);
            },
            "nudge",
          );
        }
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [ready, selected, modal, toast, view, workspace]);
  async function handleExport(kind: ExportKind) {
    if (!doc) return;
    try {
      if (kind === "docx" || kind === "docx-visual") {
        if (wordExportPending.current) return;
        wordExportPending.current = true;
        try {
          const saved = await exportWord(doc, kind === "docx-visual");
          toast(
            saved
              ? isDesktop
                ? "Word document saved."
                : "Word document downloaded."
              : "Export canceled.",
          );
        } finally {
          wordExportPending.current = false;
        }
        return;
      }
      if (kind === "json") {
        const saved = await exportProject(doc);
        toast(
          saved
            ? isDesktop
              ? "Editable project saved."
              : "Editable project downloaded."
            : "Export canceled.",
        );
        return;
      }
      if (kind === "tex") {
        const saved = await download(
          exportLatex(doc),
          `${doc.metadata.title}.tex`,
          "application/x-tex",
        );
        toast(
          saved
            ? isDesktop
              ? "LaTeX source saved."
              : "LaTeX source downloaded."
            : "Export canceled.",
        );
        return;
      }
      if (kind === "zip") {
        const saved = await exportSource(doc, exportLatex(doc));
        toast(
          saved
            ? isDesktop
              ? "LaTeX source package saved."
              : "LaTeX source package downloaded."
            : "Export canceled.",
        );
        return;
      }
      const result =
        compiledRevision.current === revision && compile
          ? compile
          : await compileNow(false);
      if (!result)
        throw Error(
          "The PDF could not be compiled. Check the compiler diagnostics.",
        );
      const saved = await download(
        pdfBlob(result.pdf),
        `${doc.metadata.title}.pdf`,
      );
      if (!saved) {
        toast("Export canceled.");
        return;
      }
      toast(
        `PDF exported · ${result.pages} ${result.pages === 1 ? "page" : "pages"} · selectable text`,
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Export failed.");
    }
  }
  function openDocument(next: ResumeDocument) {
    resetCompilation();
    useEditor.getState().load(next);
    variantOf.current = null;
    setAISession(null);
    setReviewId(null);
    setAIDrafts({});
    setAIPdfPreview(false);
    setRequestedAITab(undefined);
    setAssistantReset((value) => value + 1);
    setModal(null);
    setView(next.source?.enabled ? "source" : "edit");
    setWorkspace("studio");
  }
  async function switchDocument(next: ResumeDocument) {
    if (documentOperation.current || acceptingSuggestionRef.current)
      throw Error(
        "Wait for the current change to finish before opening another resume.",
      );
    const current = useEditor.getState().document;
    if (current?.id === next.id) {
      setWorkspace("studio");
      setModal(null);
      return;
    }
    documentOperation.current = true;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    try {
      await autosaveWrite.current;
      const latest = useEditor.getState().document;
      if (latest) await saveDocument(latest);
      await saveDocument(next);
      openDocument(next);
      toast(`Opened ${next.metadata.title}`);
    } finally {
      documentOperation.current = false;
    }
  }
  async function resetWorkspace() {
    if (documentOperation.current || acceptingSuggestionRef.current) return;
    documentOperation.current = true;
    setClearing(true);
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    try {
      await autosaveWrite.current;
      await clearLocalData();
      resetGitHubPreferences();
      openDocument(structuredClone(seed));
      toast("Local workspace cleared. Starter template reopened.");
    } catch {
      setFatal("Local workspace data could not be cleared.");
    } finally {
      setClearing(false);
      documentOperation.current = false;
    }
  }
  function fitPage() {
    const rect = workspaceRef.current?.getBoundingClientRect();
    const current = useEditor.getState().document;
    if (!rect?.width || !current) return;
    const a4 = current.page.format === "A4";
    setZoom(
      Math.max(
        0.05,
        Math.min(
          1,
          (rect.width - 110) / ((a4 ? 210 : 215.9) * PX_MM),
          (rect.height - 110) / ((a4 ? 297 : 279.4) * PX_MM),
        ),
      ),
    );
  }
  async function uploadPhoto(file?: File) {
    if (!file || !doc) return;
    try {
      if (file.size > 6 * 1024 * 1024)
        throw Error("Choose a PNG or JPEG under 6 MB.");
      if (!["image/png", "image/jpeg"].includes(file.type))
        throw Error("Use a PNG or JPEG photo.");
      const bitmap = await createImageBitmap(file);
      if (bitmap.width * bitmap.height > 30_000_000) {
        bitmap.close();
        throw Error(
          "Image dimensions are too large. Choose an image under 30 megapixels.",
        );
      }
      const canvas = document.createElement("canvas");
      const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(bitmap.width * ratio);
      canvas.height = Math.round(bitmap.height * ratio);
      canvas
        .getContext("2d")!
        .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const data = canvas.toDataURL("image/png").split(",")[1];
      const id = uid();
      await putAsset({ id, mime: "image/png", data });
      if (useEditor.getState().document?.id !== doc.id)
        throw Error(
          "The active resume changed. Upload the photo again to add it here.",
        );
      change("Upload photo", (d) => {
        d.assets = [
          {
            id,
            name: file.name.slice(0, 200),
            mime: "image/png",
            width: canvas.width,
            height: canvas.height,
          },
        ];
        d.header.photoAssetId = id;
        d.header.photoVisible = true;
      });
      toast("Photo added.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not read this image.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  function mode(value: "structured" | "freeform") {
    if (!doc) return;
    if (value === "structured") {
      change("Use structured layout", (d) => {
        d.layout.mode = "structured";
      });
      return;
    }
    const paper = document.getElementById("resume-paper");
    if (!paper) return;
    const r = paper.getBoundingClientRect();
    const ratio = r.width / (doc.page.format === "A4" ? 210 : 215.9);
    const nodes = doc.sections.map((s) => {
      const el = paper.querySelector(`[data-section="${s.id}"]`);
      const box = el?.getBoundingClientRect();
      return {
        id: s.id,
        xMm: box ? Math.max(0, Math.min(190, (box.left - r.left) / ratio)) : 8,
        yMm: box ? Math.max(0, Math.min(285, (box.top - r.top) / ratio)) : 40,
        widthMm: box ? Math.max(20, Math.min(210, box.width / ratio)) : 194,
        locked: s.locked,
      };
    });
    change("Use free canvas", (d) => {
      d.layout = { mode: "freeform", nodes };
    });
    toast(
      "Free canvas enabled. Unlock a section in Properties to move it. Check PDF preview for overlaps.",
    );
  }
  function commitSuggestion(
    role: string,
    baseline: ResumeDocument,
    label: string,
    validate: (document: ResumeDocument) => void,
    apply: (document: ResumeDocument) => void,
  ): Promise<void> {
    if (acceptingSuggestionRef.current)
      return Promise.reject(
        Error("Wait for the current suggestion to finish applying."),
      );
    acceptingSuggestionRef.current = true;
    setAcceptingSuggestion(true);
    const operation = acceptanceQueue.current.then(async () => {
      const current = useEditor.getState().document!;
      if (current.id !== baseline.id && variantOf.current !== baseline.id)
        throw Error(
          "Open the analyzed resume or run a new analysis before applying this suggestion.",
        );
      validate(current);
      if (variantOf.current !== baseline.id) {
        const acceptingRevision = useEditor.getState().revision;
        await saveDocument(current);
        if (
          useEditor.getState().document?.id !== current.id ||
          useEditor.getState().revision !== acceptingRevision
        )
          throw Error(
            "The active resume changed. Re-open the analyzed resume before accepting.",
          );
        const variant = cloneDocument(
          current,
          `Resume Variant — ${role}`.slice(0, 200),
        );
        useEditor.getState().load(variant);
        variantOf.current = baseline.id;
        toast("A separate tailored variant was created.");
      }
      useEditor.getState().change(label, (d) => {
        apply(d);
        if (d.source) d.source.enabled = false;
      });
    });
    operation
      .then(() => {
        setView("edit");
        setPanels((current) => ({
          ...current,
          edit: { ...current.edit, right: true },
        }));
      })
      .catch(() => {});
    const completion = operation.finally(() => {
      acceptingSuggestionRef.current = false;
      setAcceptingSuggestion(false);
    });
    acceptanceQueue.current = completion.catch(() => {});
    return completion;
  }
  function acceptProposal(
    p: Proposal,
    role: string,
    baseline: ResumeDocument,
    editedText?: string,
  ): Promise<void> {
    return commitSuggestion(
      role,
      baseline,
      "Accept career suggestion",
      (current) => {
        const validation = validateProposal(
          p,
          current,
          aiSession?.jobDescription ?? p.jdEvidence,
        );
        if (!validation.proposal)
          throw Error(
            validation.error ??
              "The evidence for this suggestion has changed. Analyze again.",
          );
        if (
          editedText !== undefined &&
          (!editedText.trim() || editedText.length > 18000)
        )
          throw Error(
            "Enter between 1 and 18,000 characters for your wording.",
          );
      },
      (doc) => {
        findField(doc, p.fieldId)!.text = editedText ?? p.after;
      },
    );
  }
  function acceptProject(
    project: ProjectSuggestion,
    role: string,
    baseline: ResumeDocument,
  ) {
    return commitSuggestion(
      role,
      baseline,
      "Accept GitHub project suggestion",
      (doc) => checkProjectSuggestion(doc, baseline, project),
      (doc) => updateSuggestedProject(doc, project),
    );
  }
  async function comparePdf(baseline: ResumeDocument) {
    setModal("compare");
    setCompareBusy(true);
    setCompare(null);
    try {
      const current = useEditor.getState().document!;
      const before = await requestCompile(baseline);
      const after = await requestCompile(current);
      setCompare({ before, after });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Comparison failed.");
    } finally {
      setCompareBusy(false);
    }
  }
  function openPdf() {
    setAIPdfPreview(false);
    setView("pdf");
    if (compiledRevision.current !== revision) void compileNow();
  }
  function openSource() {
    const current = useEditor.getState().document;
    if (!current) return;
    change("Open LaTeX workspace", (d) => {
      if (!d.source) d.source = sourceFromVisual(d);
      else d.source.enabled = true;
    });
    setView("source");
    setWorkspace("studio");
  }
  function useVisualEditor() {
    change("Use visual resume", (d) => {
      if (d.source) d.source.enabled = false;
    });
    setAIPdfPreview(false);
    setView("edit");
    setWorkspace("studio");
  }
  function setSourceCode(code: string) {
    const current = useEditor.getState().document;
    if (current?.source?.code === code) return;
    change(
      "Edit LaTeX source",
      (d) => {
        if (d.source) {
          d.source.code = code;
          d.source.updatedAt = new Date().toISOString();
        }
      },
      "latex-source",
    );
  }
  if (!ready || !doc)
    return (
      <div className="loading-studio">
        <div className="brand-mark">
          a<span>⌁</span>
        </div>
        <h1>Opening your studio</h1>
        <p>Preparing your resume and local workspace…</p>
        <LoaderCircle className="spin" />
      </div>
    );
  const showingSuggestedPdf =
    aiPdfPreview && view === "pdf" && !!previewProposal;
  const displayedPdf = showingSuggestedPdf ? suggestionPdf : compile;
  desktopActions.current = {
    new: () =>
      switchDocument(
        cloneDocument(seed, `${seed.header.name.text} — CV exemple`),
      ),
    import: () => setModal("import"),
    "save-project": () => handleExport("json"),
    "export-pdf": () => handleExport("pdf"),
    "export-docx": () => handleExport("docx"),
    undo: () => {
      const active = document.activeElement as HTMLElement | null;
      if (
        active?.closest('.ai-suggestions, [data-ai-proposal="true"]') &&
        (active.isContentEditable || active.matches("textarea,input"))
      ) {
        document.execCommand("undo");
        return;
      }
      if (
        view !== "edit" &&
        useEditor.getState().document?.source?.enabled &&
        !modal
      ) {
        window.dispatchEvent(
          new CustomEvent("atelier:source-command", { detail: "undo" }),
        );
        return;
      }
      if (modal) {
        if (modal === "import") document.execCommand("undo");
        return;
      }
      useEditor.getState().undo();
    },
    redo: () => {
      const active = document.activeElement as HTMLElement | null;
      if (
        active?.closest('.ai-suggestions, [data-ai-proposal="true"]') &&
        (active.isContentEditable || active.matches("textarea,input"))
      ) {
        document.execCommand("redo");
        return;
      }
      if (
        view !== "edit" &&
        useEditor.getState().document?.source?.enabled &&
        !modal
      ) {
        window.dispatchEvent(
          new CustomEvent("atelier:source-command", { detail: "redo" }),
        );
        return;
      }
      if (modal) {
        if (modal === "import") document.execCommand("redo");
        return;
      }
      useEditor.getState().redo();
    },
    fit: fitPage,
    "zoom-in": () => setZoom((z) => Math.min(1.5, z + 0.1)),
    "zoom-out": () => setZoom((z) => Math.max(Math.min(z, 0.3), z - 0.1)),
    assistant: () => setWorkspace("ai"),
    shortcuts: () => setModal("shortcuts"),
    source: openSource,
    "ai-settings": () => openSettings("ai"),
  };
  const activeWorkspace =
    workspace === "studio"
      ? view === "source"
        ? "latex"
        : "editor"
      : workspace;
  const customHistory = doc.source?.enabled && view !== "edit";
  const hasSuggestions =
    !!aiSession?.analysis.proposals.length ||
    !!aiSession?.analysis.projects?.suggestions.length;

  return (
    <AppShell
      workspace={activeWorkspace}
      navigate={navigate}
      railOpen={railOpen}
      onToggleRail={() => setRailOpen((value) => !value)}
      dark={dark}
      header={
        <DocumentHeader
          title={doc.metadata.title}
          saveStatus={saveStatus}
          source={!!doc.source?.enabled}
          onRename={(title) =>
            change(
              "Rename resume",
              (draft) => {
                draft.metadata.title = title;
              },
              "title",
            )
          }
          onExport={(kind) => void handleExport(kind)}
          tools={
            workspace === "studio" && (
              <div className="undo-group">
                <IconButton
                  icon={Undo2}
                  label="Undo (Ctrl+Z)"
                  disabled={customHistory ? !sourceHistory.undo : !past.length}
                  onClick={() => editHistory("undo", !!customHistory)}
                />
                <IconButton
                  icon={Redo2}
                  label="Redo (Ctrl+Shift+Z)"
                  disabled={
                    customHistory ? !sourceHistory.redo : !future.length
                  }
                  onClick={() => editHistory("redo", !!customHistory)}
                />
              </div>
            )
          }
        />
      }
      overlays={
        <>
          <input
            ref={fileRef}
            className="hidden-input"
            type="file"
            aria-label="Profile photo file"
            accept="image/png,image/jpeg"
            onChange={(e) => void uploadPhoto(e.target.files?.[0])}
          />
          {notice && (
            <div className="toast" role="status">
              <Check size={16} />
              <span>{notice}</span>
              <button
                aria-label="Dismiss notification"
                onClick={() => setNotice("")}
              >
                <X size={14} />
              </button>
            </div>
          )}
          {fatal && (
            <div className="fatal-banner" role="alert">
              {fatal}
              <button
                onClick={() => setFatal("")}
                aria-label="Dismiss storage warning"
              >
                <X size={14} />
              </button>
            </div>
          )}
          <StudioDialogs
            modal={modal}
            doc={doc}
            onClose={() => setModal(null)}
            onImport={switchDocument}
            comparison={compare}
            comparing={compareBusy}
          />
        </>
      }
    >
      <div
        className={`studio-body studio-workspace layout-grid ${view === "source" ? "source-mode" : ""}`}
        hidden={workspace !== "studio"}
        data-left-open={leftOpen && view !== "source"}
        data-right-open={rightOpen && view !== "source"}
      >
        <aside
          id="editor-tools-panel"
          aria-label="Editor tools panel"
          className={`left-sidebar ${panel === "suggestions" ? "suggestions-sidebar" : ""}`}
          hidden={!leftOpen || view === "source"}
        >
          <div className="panel-dismiss-row">
            <span>Editor tools</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Close left sidebar"
              onClick={() => setSide("left", false)}
            >
              <PanelLeftClose size={15} />
            </button>
          </div>
          <EditorToolBar panel={panel} onSelect={openEditorTool} />
          {panel === "suggestions" && aiSession ? (
            <AISuggestions
              key={
                aiSession.baseline.id +
                aiSession.analysis.proposals.map((p) => p.id).join("")
              }
              document={doc}
              analysis={aiSession.analysis}
              decisions={aiSession.decisions}
              activeId={reviewId}
              text={proposedText}
              sourceProblem={proposalSourceProblem}
              pdfPreview={showingSuggestedPdf}
              onSelect={focusSuggestion}
              onText={setProposalText}
              onAccept={async (proposal, text) => {
                await acceptProposal(
                  proposal,
                  aiSession.analysis.role,
                  aiSession.baseline,
                  text,
                );
                setDecision(proposal.id, "accepted");
              }}
              onReject={(id) => setDecision(id, "rejected")}
              onPreview={() => {
                setAIPdfPreview(true);
                setPanels((current) => ({
                  ...current,
                  pdf: { ...current.pdf, left: true },
                }));
                setView("pdf");
              }}
              onEdit={() => {
                setView("edit");
                setAIPdfPreview(false);
              }}
            />
          ) : (
            <EditorTools
              key={doc.id}
              doc={doc}
              seed={seed}
              panel={panel === "suggestions" ? "content" : panel}
              assetUrl={assetUrl}
              onAdd={() => setModal("add")}
              onChoosePhoto={() => fileRef.current?.click()}
              onUploadPhoto={uploadPhoto}
              onNotice={toast}
            />
          )}
          {panel === "suggestions" && hasSuggestions && (
            <button
              type="button"
              className="subtle-button review-workspace-link"
              onClick={openReviewWorkspace}
            >
              <Sparkles size={15} /> All AI suggestions
            </button>
          )}
        </aside>
        <main
          className="workspace"
          aria-label={
            view === "source" ? "LaTeX source and PDF" : "Editor studio"
          }
        >
          <div className="workspace-heading" hidden={view === "source"}>
            <div
              className="workspace-panel-controls"
              aria-label="Workspace panels"
            >
              <button
                type="button"
                className="icon-button"
                title="Toggle left sidebar"
                aria-label="Toggle left sidebar"
                aria-expanded={leftOpen}
                aria-controls="editor-tools-panel"
                ref={leftToggleRef}
                onClick={() => setSide("left", !leftOpen)}
              >
                <PanelLeft size={16} />
              </button>
              <button
                type="button"
                className="icon-button"
                title="Toggle right sidebar"
                aria-label="Toggle right sidebar"
                aria-expanded={rightOpen}
                aria-controls="editor-properties-panel"
                ref={rightToggleRef}
                onClick={() => setSide("right", !rightOpen)}
              >
                <PanelRight size={16} />
              </button>
            </div>
            <div className="workspace-view" aria-label="Editor view">
              {hasSuggestions && (
                <button
                  aria-label="Show AI suggestions"
                  onClick={() => {
                    const next =
                      reviewId ??
                      aiSession?.analysis.proposals.find(
                        (proposal) => !aiSession.decisions[proposal.id],
                      )?.id;
                    if (next) focusSuggestion(next);
                    else openReviewWorkspace();
                  }}
                >
                  <Sparkles size={14} /> Suggestions
                </button>
              )}
              <button
                type="button"
                aria-pressed={view === "edit"}
                className={view === "edit" ? "active" : ""}
                onClick={useVisualEditor}
              >
                <AlignLeft size={14} /> Visual canvas
              </button>
              <button
                type="button"
                aria-pressed={view === "pdf"}
                className={view === "pdf" ? "active" : ""}
                onClick={openPdf}
              >
                <Eye size={14} /> PDF preview
              </button>
            </div>
          </div>
          <div className="workspace-surface-stack">
            {doc.source && (
              <div className="source-workspace-host" hidden={view !== "source"}>
                <SourceWorkspace
                  key={doc.id}
                  document={doc}
                  compile={compile}
                  status={compileStatus}
                  error={compileError}
                  diagnostics={sourceDiagnostics}
                  onChange={setSourceCode}
                  onHistoryChange={setSourceHistory}
                  onCompile={() => void compileNow()}
                  onOpenPdf={openPdf}
                  onAutoCompile={(enabled) =>
                    change("Change source auto compilation", (d) => {
                      if (d.source) d.source.autoCompile = enabled;
                    })
                  }
                  onReset={() => {
                    change("Generate source from visual", (d) => {
                      d.source = sourceFromVisual(d);
                    });
                    toast(
                      "Source regenerated from visual content. Undo can restore your previous source.",
                    );
                  }}
                  onExport={(kind) => void handleExport(kind)}
                />
              </div>
            )}
            <VisualWorkspace
              doc={doc}
              view={view}
              zoom={zoom}
              setZoom={setZoom}
              stageRef={stageRef}
              workspaceRef={workspaceRef}
              onChoosePhoto={() => {
                openEditorTool("assets");
                fileRef.current?.click();
              }}
              onFit={fitPage}
              mode={mode}
              compilation={{
                displayedPdf,
                compile,
                compileStatus,
                compileError,
                diagnostics,
                compileNow,
              }}
              review={{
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
                onShowControls: showSuggestionControls,
              }}
            />
          </div>
        </main>
        <aside
          id="editor-properties-panel"
          className="right-sidebar"
          aria-label="Properties panel"
          hidden={!rightOpen || view === "source"}
        >
          <div className="panel-dismiss-row">
            <span>Inspector</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Close right sidebar"
              onClick={() => setSide("right", false)}
            >
              <PanelRightClose size={15} />
            </button>
          </div>
          <Inspector
            onStyles={() => openEditorTool("styles")}
            textOverride={
              previewProposal
                ? {
                    fieldId: previewProposal.fieldId,
                    text: proposedText,
                    onChange: setProposalText,
                  }
                : undefined
            }
          />
        </aside>
      </div>
      {workspace === "documents" && (
        <DocumentsWorkspace
          current={doc}
          onOpen={switchDocument}
          onCreate={() =>
            switchDocument(
              cloneDocument(seed, `${seed.header.name.text} — CV exemple`),
            )
          }
          onImport={() => setModal("import")}
          onDuplicate={() =>
            switchDocument(cloneDocument(doc, `${doc.metadata.title} — Copy`))
          }
          onHistory={() => openEditorTool("history")}
        />
      )}
      <main
        className="app-workspace-page ai-workspace"
        aria-label="AI workspace"
        hidden={workspace !== "ai"}
      >
        <Assistant
          key={assistantReset}
          onAccept={acceptProposal}
          onAcceptProject={acceptProject}
          acceptingSuggestion={acceptingSuggestion}
          externalDecisions={aiSession?.decisions}
          onAnalysisStart={() => {
            setAISession(null);
            setReviewId(null);
            setAIDrafts({});
            setAIPdfPreview(false);
          }}
          onDecision={setDecision}
          onAnalysis={(analysis, baseline, jobDescription) => {
            setAISession({ analysis, baseline, jobDescription, decisions: {} });
            setAIDrafts({});
            setAIPdfPreview(false);
            setReviewId(null);
          }}
          onCompare={(baseline) => void comparePdf(baseline)}
          onNotice={toast}
          onSettings={(mode) => openSettings("ai", mode)}
          onFocusProposal={focusSuggestion}
          onOpenEditor={() => {
            if (view === "source") useVisualEditor();
            else setWorkspace("studio");
          }}
          githubProfile={githubPreferences.profile}
          githubDefaultMcp={githubPreferences.preferMcp}
          onIntegrationSettings={() => openSettings("integrations")}
          requestedTab={requestedAITab}
        />
      </main>
      {workspace === "settings" && (
        <SettingsWorkspace
          section={settingsSection}
          onSection={setSettingsSection}
          onBack={() => setWorkspace(returnWorkspace.current)}
          dark={dark}
          onAppearance={setDark}
          onShortcuts={() => setModal("shortcuts")}
          integration={
            <GitHubIntegrationSettings
              preferences={githubPreferences}
              onChange={setGitHubPreferences}
            />
          }
          modelMode={aiSettingsMode}
          onAISaved={(settings) => {
            window.dispatchEvent(
              new CustomEvent("atelier:ai-settings-updated", {
                detail: settings,
              }),
            );
            toast("AI provider settings saved.");
          }}
          desktop={isDesktop}
          onBackup={() => void handleExport("json")}
          onClear={() => void resetWorkspace()}
          clearing={clearing}
        />
      )}
    </AppShell>
  );
}
