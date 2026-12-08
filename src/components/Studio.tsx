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
  Layers3,
  LayoutTemplate,
  ImagePlus,
  Palette,
  Upload,
  History,
  Undo2,
  Redo2,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Braces,
  FileJson,
  Check,
  X,
  Sparkles,
  ShieldCheck,
  LockKeyhole,
  LockKeyholeOpen,
  Grid2X2,
  Maximize,
  Minus,
  Plus,
  Eye,
  Code2,
  FolderOpen,
  Copy,
  LoaderCircle,
  TriangleAlert,
  CircleHelp,
  Moon,
  Sun,
  Save,
  PanelRightClose,
  PanelLeftClose,
  PanelLeft,
  PanelRight,
  PanelTopClose,
  PanelTopOpen,
  ExternalLink,
  RefreshCw,
  ArrowLeft,
} from "lucide-react";
import { useEditor } from "@/lib/store";
import {
  ResumeDocumentSchema,
  cloneDocument,
  findField,
  fieldSection,
  newField,
  uid,
  type ResumeDocument,
  type Section,
} from "@/lib/schema";
import { exportLatex, sourceFromVisual } from "@/lib/source-document";
import SourceWorkspace from "./SourceWorkspace";
import AISettings from "./AISettings";
import {
  compileDocument,
  CompileFailure,
  type CompileDiagnostic,
  type CompileResult,
} from "@/lib/compile-client";
import {
  loadActive,
  saveDocument,
  listDocuments,
  documentAssets,
  putAsset,
  getAsset,
  saveSnapshot,
  listSnapshots,
  clearLocalData,
  type Snapshot,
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
import Layers from "./Layers";
import Inspector, { ThemeControls } from "./Inspector";
import Paper from "./Paper";
import PdfPreview from "./PdfPreview";
import { useCanvasNavigation } from "./useCanvasNavigation";
import Assistant, { type JobAnalysis } from "./Assistant";
import ImportDialog from "./ImportDialog";
import { IconButton, Toggle, NumberControl } from "./Controls";

type Panel =
  "content" | "templates" | "assets" | "styles" | "history" | "suggestions";
type WorkspaceView = "edit" | "pdf" | "source";
type Modal =
  | "import"
  | "add"
  | "documents"
  | "shortcuts"
  | "compare"
  | "privacy"
  | "ai-settings"
  | null;
const PX_MM = 96 / 25.4;
const tools = [
  { id: "content", label: "Content", icon: Layers3 },
  { id: "templates", label: "Templates", icon: LayoutTemplate },
  { id: "assets", label: "Assets", icon: ImagePlus },
  { id: "styles", label: "Styles", icon: Palette },
  { id: "import", label: "Import", icon: Upload },
  { id: "history", label: "History", icon: History },
] as const;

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
function compilationKey(document: ResumeDocument) {
  return JSON.stringify([
    !!document.source?.enabled,
    exportLatex(document),
    document.header.photoAssetId,
    document.header.photoFit,
  ]);
}

export default function Studio({ seed }: { seed: ResumeDocument }) {
  const doc = useEditor((s) => s.document);
  const revision = useEditor((s) => s.revision);
  const selected = useEditor((s) => s.selected);
  const past = useEditor((s) => s.past);
  const future = useEditor((s) => s.future);
  const change = useEditor((s) => s.change);
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState<Panel>("content");
  const [right, setRight] = useState<"properties" | "assistant">("properties");
  const [modal, setModal] = useState<Modal>(null);
  const [aiSettingsMode, setAISettingsMode] = useState<
    "local" | "api" | undefined
  >();
  const [view, setView] = useState<WorkspaceView>("edit");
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
  const [suggestionPdf, setSuggestionPdf] = useState<CompileResult | null>(
    null,
  );
  const [suggestionPdfError, setSuggestionPdfError] = useState("");
  const [suggestionPdfBusy, setSuggestionPdfBusy] = useState(false);
  const [suggestionCompileAttempt, setSuggestionCompileAttempt] = useState(0);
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
  function setSide(side: "left" | "right", open: boolean) {
    setPanels((current) => ({
      ...current,
      [view]: { ...current[view], [side]: open },
    }));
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
      edit: { ...current.edit, left: true },
    }));
    setAIPdfPreview(false);
    setView("edit");
  }
  function showAssistant() {
    setRight("assistant");
    setSide("right", true);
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
  const [grid, setGrid] = useState(false);
  const [dark, setDark] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Opening workspace…");
  const [compileStatus, setCompileStatus] = useState<
    "idle" | "pending" | "compiling" | "ready" | "error"
  >("idle");
  const [compile, setCompile] = useState<CompileResult | null>(null);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  const [compileError, setCompileError] = useState("");
  const [sourceDiagnostics, setSourceDiagnostics] = useState<
    CompileDiagnostic[]
  >([]);
  const [notice, setNotice] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const wordExportPending = useRef(false);
  const [documents, setDocuments] = useState<ResumeDocument[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [snapshotName, setSnapshotName] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<Section["type"]>("custom");
  const [assetUrl, setAssetUrl] = useState("");
  const [paperHeight, setPaperHeight] = useState(1123);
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
  }, [doc, marginSuggestion, zoom]);
  useCanvasNavigation(
    workspaceRef,
    stageRef,
    zoom,
    setZoom,
    ready && view !== "source",
  );
  const scrollPositions = useRef<Record<WorkspaceView, number>>({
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
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compiledRevision = useRef(-1);
  const compileSerial = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  const compileCache = useRef(new Map<string, CompileResult>());
  const variantOf = useRef<string | null>(null);
  const acceptanceQueue = useRef<Promise<void>>(Promise.resolve());
  const exportRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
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
      if (current) await saveDocument(current);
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
    if (ready && window.innerWidth < 860)
      setZoom(Math.max(0.3, Math.min(0.68, (window.innerWidth - 135) / 794)));
  }, [ready]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4300);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!doc || !ready) return;
    setSaveStatus("Saving…");
    const t = setTimeout(() => {
      void saveDocument(doc)
        .then(() => setSaveStatus("All changes saved"))
        .catch(() => {
          setSaveStatus("Could not save");
          setFatal(
            "Device storage is unavailable or full. Download a JSON project to keep your work.",
          );
        });
    }, 350);
    return () => clearTimeout(t);
  }, [doc, ready]);
  useEffect(() => {
    const flush = () => {
      const d = useEditor.getState().document;
      if (d) void saveDocument(d);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);
  useEffect(() => {
    if (doc && panel === "history")
      void listSnapshots(doc.id).then(setSnapshots);
  }, [doc?.id, panel, doc]);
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
  const requestCompile = useCallback(
    async (
      document: ResumeDocument,
      signal?: AbortSignal,
      force = false,
    ): Promise<CompileResult> => {
      const key = compilationKey(document);
      const cached = compileCache.current.get(key);
      if (cached && !force) return cached;
      const assets = await documentAssets(document);
      const result = await compileDocument(document, assets, signal);
      if (!signal?.aborted) {
        compileCache.current.set(key, result);
        if (compileCache.current.size > 6)
          compileCache.current.delete(
            compileCache.current.keys().next().value!,
          );
      }
      return result;
    },
    [],
  );
  const compileNow = useCallback(
    async (force = true) => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
        debounceTimer.current = null;
      }
      const state = useEditor.getState();
      if (!state.document) return null;
      const seq = ++compileSerial.current;
      activeRequest.current?.abort();
      const controller = new AbortController();
      activeRequest.current = controller;
      setCompileStatus("compiling");
      try {
        const result = await requestCompile(
          state.document,
          controller.signal,
          force,
        );
        if (seq !== compileSerial.current) return null;
        setCompile(result);
        setDiagnostics(result.warnings);
        setCompileError("");
        setSourceDiagnostics(result.diagnostics ?? []);
        setCompileStatus("ready");
        compiledRevision.current = state.revision;
        return result;
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return null;
        if (seq === compileSerial.current) {
          setCompileStatus("error");
          setCompileError(
            e instanceof Error ? e.message : "Compilation failed.",
          );
          setSourceDiagnostics(
            e instanceof CompileFailure ? e.diagnostics : [],
          );
        }
        return null;
      }
    },
    [requestCompile],
  );
  useEffect(() => {
    if (!ready || !doc) return;
    const cached = compileCache.current.get(compilationKey(doc));
    if (cached) {
      setCompile(cached);
      setCompileStatus("ready");
      setCompileError("");
      setDiagnostics(cached.warnings);
      setSourceDiagnostics(cached.diagnostics ?? []);
      compiledRevision.current = revision;
      return;
    }
    if (doc.source?.enabled && !doc.source.autoCompile) {
      setCompileStatus("idle");
      return;
    }
    setCompileStatus("pending");
    debounceTimer.current = setTimeout(() => {
      debounceTimer.current = null;
      void compileNow(false);
    }, 1100);
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      activeRequest.current?.abort();
    };
  }, [revision, ready, compileNow, !!doc]);
  useEffect(() => {
    if (!aiPdfPreview || view !== "pdf" || !previewProposal || !previewDocument)
      return;
    const controller = new AbortController();
    setSuggestionPdf(null);
    setSuggestionPdfError("");
    setSuggestionPdfBusy(true);
    const timer = setTimeout(() => {
      void documentAssets(previewDocument)
        .then((assets) =>
          compileDocument(previewDocument, assets, controller.signal),
        )
        .then((result) => {
          if (!controller.signal.aborted) setSuggestionPdf(result);
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setSuggestionPdfError(
              error instanceof Error
                ? error.message
                : "Could not compile this suggestion.",
            );
        })
        .finally(() => {
          if (!controller.signal.aborted) setSuggestionPdfBusy(false);
        });
    }, 700);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    aiPdfPreview,
    view,
    previewProposal,
    previewDocument,
    suggestionCompileAttempt,
  ]);
  useEffect(() => {
    if (view !== "edit" || !previewProposal) return;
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
  }, [view, previewProposal?.id]);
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
        setExportOpen(false);
        if (!editing || modal) useEditor.getState().select(null);
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        const d = useEditor.getState().document;
        if (d)
          void saveDocument(d).then(() =>
            toast("Resume saved on this device."),
          );
        return;
      }
      if (editing || modal) return;
      if (e.key === "?" || e.key === "F1") {
        e.preventDefault();
        setModal("shortcuts");
      }
      if (mod && ["+", "=", "-"].includes(e.key)) {
        e.preventDefault();
        setZoom((z) =>
          Math.min(1.5, Math.max(0.3, z + (e.key === "-" ? -0.1 : 0.1))),
        );
      }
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
  }, [ready, selected, modal, toast, view]);
  useEffect(() => {
    if (!exportOpen) return;
    const close = (e: MouseEvent) => {
      if (!exportRef.current?.contains(e.target as Node)) setExportOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [exportOpen]);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement;
    requestAnimationFrame(() =>
      modalRef.current
        ?.querySelector<HTMLElement>(
          'button,input,textarea,select,[tabindex="0"]',
        )
        ?.focus(),
    );
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const root = modalRef.current;
      if (!root) return;
      const items = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input,textarea,select,[tabindex="0"]',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0],
        last = items.at(-1)!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, [modal]);
  async function handleExport(
    kind: "pdf" | "tex" | "zip" | "json" | "docx" | "docx-visual",
  ) {
    if (!doc) return;
    setExportOpen(false);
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
  async function switchDocument(next: ResumeDocument) {
    const current = useEditor.getState().document;
    if (current) await saveDocument(current);
    compileCache.current.clear();
    useEditor.getState().load(next);
    await saveDocument(next);
    variantOf.current = null;
    setAISession(null);
    setReviewId(null);
    setAssistantReset((value) => value + 1);
    setModal(null);
    setCompile(null);
    setSourceDiagnostics([]);
    setCompileError("");
    setView(next.source?.enabled ? "source" : "edit");
    compiledRevision.current = -1;
    toast(`Opened ${next.metadata.title}`);
  }
  async function openDocuments() {
    setDocuments(await listDocuments());
    setModal("documents");
  }
  async function addSnapshot() {
    if (!doc) return;
    const name =
      snapshotName.trim() ||
      `Version ${new Date().toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}`;
    await saveSnapshot({
      id: uid(),
      documentId: doc.id,
      name,
      createdAt: new Date().toISOString(),
      document: structuredClone(doc),
    });
    setSnapshots(await listSnapshots(doc.id));
    setSnapshotName("");
    toast("Named version saved.");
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
  function openSource() {
    setReviewId(null);
    const current = useEditor.getState().document;
    if (!current) return;
    change("Open LaTeX workspace", (d) => {
      if (!d.source) d.source = sourceFromVisual(d);
      else d.source.enabled = true;
    });
    setView("source");
  }
  function useVisualEditor() {
    change("Use visual resume", (d) => {
      if (d.source) d.source.enabled = false;
    });
    setView("edit");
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
  function addSection() {
    if (!newTitle.trim()) return;
    change("Add section", (d) => {
      d.sections.push({
        id: uid(),
        type: newType,
        title: newField(newTitle.trim()),
        visible: true,
        locked: true,
        entries: [
          {
            id: uid(),
            kind: newType === "skills" ? "skill" : "paragraph",
            ...(newType === "skills" ? { title: newField("Category") } : {}),
            body: newField("Your experience, in your own words."),
          },
        ],
      });
    });
    setNewTitle("");
    setModal(null);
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
  const paperWidth = (doc.page.format === "A4" ? 210 : 215.9) * PX_MM;
  const pageHeight = (doc.page.format === "A4" ? 297 : 279.4) * PX_MM;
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
    fit: () => {
      const rect = workspaceRef.current?.getBoundingClientRect();
      if (rect)
        setZoom(
          Math.min(
            1,
            (rect.width - 110) / paperWidth,
            (rect.height - 110) / pageHeight,
          ),
        );
    },
    "zoom-in": () => setZoom((z) => Math.min(1.5, z + 0.1)),
    "zoom-out": () => setZoom((z) => Math.max(0.3, z - 0.1)),
    assistant: () => showAssistant(),
    shortcuts: () => setModal("shortcuts"),
    source: () => openSource(),
    "ai-settings": () => {
      setAISettingsMode(undefined);
      setModal("ai-settings");
    },
  };
  const selectionLabel = selected
    ? (findField(doc, selected)?.text ??
      fieldSection(doc, selected)?.title.text ??
      "Element")
    : null;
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
      className={`studio ${dark ? "dark-ui" : ""} ${view === "source" ? "source-mode" : ""} ${view === "source" && right === "assistant" ? "source-with-assistant" : ""}`}
    >
      <header className="topbar">
        <button
          className="brand"
          onClick={() => void openDocuments()}
          title="My resumes"
        >
          <span className="brand-mark">
            a<span>⌁</span>
          </span>
          <span>
            atelier<span className="brand-cv">cv</span>
          </span>
        </button>
        <span className="top-divider" />
        <div className="document-title-wrap">
          <input
            aria-label="Document title"
            maxLength={200}
            className="document-title"
            value={doc.metadata.title}
            onChange={(e) =>
              change(
                "Rename resume",
                (d) => {
                  d.metadata.title = e.target.value;
                },
                "title",
              )
            }
          />
          <span className="save-state">
            {saveStatus === "Saving…" ? (
              <LoaderCircle size={12} className="spin" />
            ) : (
              <Check size={13} />
            )}
            <span>{saveStatus}</span>
          </span>
        </div>
        <div className="topbar-tools">
          <div className="undo-group">
            <IconButton
              icon={Undo2}
              label="Undo (Ctrl+Z)"
              disabled={
                doc.source?.enabled && view !== "edit"
                  ? !sourceHistory.undo
                  : !past.length
              }
              onClick={() =>
                editHistory("undo", view !== "edit" && !!doc.source?.enabled)
              }
            />
            <IconButton
              icon={Redo2}
              label="Redo (Ctrl+Shift+Z)"
              disabled={
                doc.source?.enabled && view !== "edit"
                  ? !sourceHistory.redo
                  : !future.length
              }
              onClick={() =>
                editHistory("redo", view !== "edit" && !!doc.source?.enabled)
              }
            />
          </div>
          <button
            className="subtle-button history-top"
            onClick={() => {
              if (view !== "edit") useVisualEditor();
              setPanel("history");
              setPanels((current) => ({
                ...current,
                edit: { ...current.edit, left: true },
              }));
            }}
          >
            <History size={16} />
            Version history
          </button>
          <button
            className={`subtle-button assistant-top ${right === "assistant" && rightOpen ? "active" : ""}`}
            onClick={() => {
              if (right === "assistant" && rightOpen) setSide("right", false);
              else showAssistant();
            }}
          >
            <Sparkles size={16} />
            AI assistant
          </button>
          <div className="export-wrap" ref={exportRef}>
            <button
              className="primary-button export-button"
              aria-label="Export resume"
              aria-expanded={exportOpen}
              onClick={() => setExportOpen(!exportOpen)}
            >
              <Download size={16} />
              Export
              <ChevronDown size={14} />
            </button>
            {exportOpen && (
              <div className="export-menu">
                <div className="menu-heading">Take your work with you</div>
                <button onClick={() => void handleExport("pdf")}>
                  <FileText size={18} />
                  <span>
                    <strong>PDF document</strong>
                    <small>Typeset with LaTeX · selectable text</small>
                  </span>
                  <span className="menu-tag">PDF</span>
                </button>
                <button onClick={() => void handleExport("docx")}>
                  <FileText size={18} />
                  <span>
                    <strong>Word document</strong>
                    <small>
                      {doc.source?.enabled
                        ? "From the active LaTeX draft where supported"
                        : "Editable text and headings"}
                    </small>
                  </span>
                  <span className="menu-tag">DOCX</span>
                </button>
                {doc.source?.enabled && (
                  <button onClick={() => void handleExport("docx-visual")}>
                    <FileText size={18} />
                    <span>
                      <strong>Word from visual resume</strong>
                      <small>Export the separate Editor draft</small>
                    </span>
                    <span className="menu-tag">DOCX</span>
                  </button>
                )}
                <button onClick={() => void handleExport("tex")}>
                  <Code2 size={18} />
                  <span>
                    <strong>LaTeX source</strong>
                    <small>Clean, editable .tex</small>
                  </span>
                </button>
                <button onClick={() => void handleExport("zip")}>
                  <Braces size={18} />
                  <span>
                    <strong>LaTeX + assets</strong>
                    <small>Complete source ZIP package</small>
                  </span>
                </button>
                <button onClick={() => void handleExport("json")}>
                  <FileJson size={18} />
                  <span>
                    <strong>Editable project</strong>
                    <small>JSON document + image assets</small>
                  </span>
                </button>
              </div>
            )}
          </div>
          <button
            className="avatar"
            title="My local resumes"
            aria-label="My resumes"
            onClick={() => void openDocuments()}
          >
            {doc.header.name.text
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => Array.from(part)[0])
              .join("")
              .toUpperCase() || "CV"}
          </button>
        </div>
      </header>
      <div className="studio-body">
        <nav className="tool-rail" aria-label="Studio tools" hidden={!railOpen}>
          <div className="rail-main">
            {tools.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={`rail-tool ${panel === id ? "active" : ""}`}
                aria-label={label}
                onClick={() => {
                  if (id === "import") setModal("import");
                  else {
                    if (view !== "edit") useVisualEditor();
                    setPanel(id);
                    setPanels((current) => ({
                      ...current,
                      edit: { ...current.edit, left: true },
                    }));
                  }
                }}
              >
                <Icon size={21} />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className="rail-bottom">
            <IconButton
              icon={dark ? Sun : Moon}
              label={dark ? "Light interface" : "Dark interface"}
              onClick={() => setDark(!dark)}
            />
            <IconButton
              icon={CircleHelp}
              label="Keyboard shortcuts"
              onClick={() => setModal("shortcuts")}
            />
            <button
              className="local-shield"
              title="Privacy and local data"
              aria-label="Privacy and local data"
              onClick={() => setModal("privacy")}
            >
              <ShieldCheck size={20} />
            </button>
          </div>
        </nav>
        <aside
          className={`left-sidebar ${panel === "suggestions" ? "suggestions-sidebar" : ""}`}
          hidden={!leftOpen}
        >
          <div className="panel-dismiss-row">
            <span>Workspace tools</span>
            <button
              className="icon-button"
              aria-label="Close left sidebar"
              onClick={() => setSide("left", false)}
            >
              <PanelLeftClose size={15} />
            </button>
          </div>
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
          ) : panel === "content" || panel === "suggestions" ? (
            <Layers onAdd={() => setModal("add")} />
          ) : panel === "styles" ? (
            <>
              <div className="sidebar-heading">
                <div>
                  <h2>Styles</h2>
                  <p>A consistent visual language.</p>
                </div>
                <Palette size={19} />
              </div>
              <div className="sidebar-content">
                <ThemeControls />
                <button
                  className="subtle-button full"
                  onClick={() =>
                    change("Restore default styles", (d) => {
                      d.theme = structuredClone(seed.theme);
                    })
                  }
                >
                  <RefreshCw size={14} />
                  Reset to original
                </button>
              </div>
            </>
          ) : panel === "templates" ? (
            <>
              <div className="sidebar-heading">
                <div>
                  <h2>Templates</h2>
                  <p>Same story. A new expression.</p>
                </div>
              </div>
              <div className="sidebar-content templates-list">
                {(
                  [
                    {
                      id: "original",
                      name: "French original",
                      description: "Faithful to your starter template",
                    },
                    {
                      id: "modern",
                      name: "Modern editorial",
                      description: "Sans serif with more breathing room",
                    },
                    {
                      id: "minimal",
                      name: "Quiet classic",
                      description: "Restrained headings, clean rules",
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    className={`template-choice ${doc.templateId === t.id ? "chosen" : ""}`}
                    onClick={() =>
                      change("Apply template", (d) => {
                        d.templateId = t.id;
                        if (t.id === "original")
                          d.theme = structuredClone(seed.theme);
                        if (t.id === "modern") {
                          d.theme.fontFamily = "Helvetica";
                          d.theme.headingSizePt = 12;
                          d.theme.accent = "#173B5E";
                        }
                        if (t.id === "minimal") {
                          d.theme.fontFamily = "Times";
                          d.theme.headingSizePt = 12;
                          d.theme.accent = "#242B35";
                        }
                      })
                    }
                  >
                    <div className={`template-thumb thumb-${t.id}`}>
                      <div className="thumb-name" />
                      <div className="thumb-contact" />
                      {Array.from({ length: 5 }, (_, i) => (
                        <div key={i}>
                          <b />
                          <i />
                          <i />
                        </div>
                      ))}
                      <span>
                        {doc.templateId === t.id && <Check size={16} />}
                      </span>
                    </div>
                    <strong>{t.name}</strong>
                    <small>{t.description}</small>
                  </button>
                ))}
              </div>
              <div className="sidebar-tip">
                <p>
                  Templates change styling while retaining your content and
                  semantic reading order.
                </p>
              </div>
            </>
          ) : panel === "assets" ? (
            <>
              <div className="sidebar-heading">
                <div>
                  <h2>Assets</h2>
                  <p>A personal touch, thoughtfully.</p>
                </div>
              </div>
              <div className="sidebar-content">
                <div
                  className="photo-upload-card"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void uploadPhoto(e.dataTransfer.files[0]);
                  }}
                >
                  {assetUrl ? (
                    <img src={assetUrl} alt="Uploaded profile" />
                  ) : (
                    <ImagePlus size={36} />
                  )}
                  <strong>
                    {assetUrl ? "Your profile photo" : "Add a profile photo"}
                  </strong>
                  <p>PNG or JPEG · up to 6 MB</p>
                  <button
                    className="subtle-button"
                    onClick={() => fileRef.current?.click()}
                  >
                    <Upload size={14} />
                    {assetUrl ? "Replace image" : "Upload image"}
                  </button>
                </div>
                <Toggle
                  label="Show photo"
                  checked={doc.header.photoVisible}
                  onChange={(v) =>
                    change("Toggle photo", (d) => {
                      d.header.photoVisible = v;
                    })
                  }
                />
                <NumberControl
                  label="Photo dimensions"
                  value={doc.header.photoSizeMm}
                  min={15}
                  max={55}
                  unit="mm"
                  onChange={(n) =>
                    change("Resize photo", (d) => {
                      d.header.photoSizeMm = n;
                    })
                  }
                />
                <label className="control-label">
                  Image fit
                  <select
                    aria-label="Photo fit"
                    value={doc.header.photoFit}
                    onChange={(e) =>
                      change("Change photo fit", (d) => {
                        d.header.photoFit = e.target.value as
                          "contain" | "cover";
                      })
                    }
                  >
                    <option value="contain">Fit entire image</option>
                    <option value="cover">Fill square crop</option>
                  </select>
                </label>
                {assetUrl && (
                  <button
                    className="subtle-button danger full"
                    onClick={() =>
                      change("Remove photo", (d) => {
                        delete d.header.photoAssetId;
                        d.assets = [];
                      })
                    }
                  >
                    <X size={14} />
                    Remove image
                  </button>
                )}
                <div className="help-card">
                  <ShieldCheck size={17} />
                  <p>
                    Images stay in your local workspace and your exported
                    project. Include assets when downloading LaTeX source.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="sidebar-heading">
                <div>
                  <h2>History</h2>
                  <p>Room to try something new.</p>
                </div>
              </div>
              <div className="sidebar-content">
                <h3>Named versions</h3>
                <input
                  className="text-input"
                  placeholder="Name this version…"
                  aria-label="Version name"
                  value={snapshotName}
                  onChange={(e) => setSnapshotName(e.target.value)}
                />
                <button
                  className="subtle-button full"
                  onClick={() => void addSnapshot()}
                >
                  <Save size={14} />
                  Save version
                </button>
                {snapshots.length === 0 && (
                  <p className="empty-message">
                    Save a checkpoint before making a big change.
                  </p>
                )}
                {snapshots.map((s) => (
                  <div className="snapshot" key={s.id}>
                    <History size={15} />
                    <div>
                      <strong>{s.name}</strong>
                      <small>{new Date(s.createdAt).toLocaleString()}</small>
                      <button
                        className="text-button"
                        onClick={() => {
                          change("Restore named version", (d) => {
                            Object.assign(d, structuredClone(s.document));
                          });
                          toast("Version restored. You can undo this change.");
                        }}
                      >
                        Restore version
                      </button>
                    </div>
                  </div>
                ))}
                <h3 className="history-heading">Session changes</h3>
                {[...past]
                  .reverse()
                  .slice(0, 15)
                  .map((c, i) => (
                    <div className="history-change" key={i}>
                      <span />
                      <p>{c.label}</p>
                    </div>
                  ))}
                {!past.length && (
                  <p className="empty-message">Your edits will appear here.</p>
                )}
                <button
                  className="subtle-button full"
                  onClick={() => {
                    void switchDocument(
                      cloneDocument(doc, `${doc.metadata.title} — Copy`),
                    );
                  }}
                >
                  <Copy size={14} />
                  Duplicate resume
                </button>
              </div>
            </>
          )}
        </aside>
        <main className="workspace">
          <div className="workspace-heading">
            <div
              className="workspace-panel-controls"
              aria-label="Workspace panels"
            >
              <button
                className="icon-button"
                title="Toggle navigation rail"
                aria-label="Toggle navigation rail"
                aria-expanded={railOpen}
                onClick={() => setRailOpen((value) => !value)}
              >
                <Layers3 size={16} />
              </button>
              <button
                className="icon-button"
                title="Toggle left sidebar"
                aria-label="Toggle left sidebar"
                aria-expanded={leftOpen}
                onClick={() => setSide("left", !leftOpen)}
              >
                <PanelLeft size={16} />
              </button>
              <button
                className="icon-button"
                title="Toggle right sidebar"
                aria-label="Toggle right sidebar"
                aria-expanded={rightOpen}
                onClick={() => setSide("right", !rightOpen)}
              >
                <PanelRight size={16} />
              </button>
            </div>
            <div className="breadcrumbs">
              <button onClick={() => void openDocuments()}>My resumes</button>
              <ChevronRight size={13} />
              <span>{doc.metadata.title}</span>
            </div>
            <div className="workspace-view">
              {aiSession && (
                <button
                  aria-label="Show AI suggestions"
                  onClick={() =>
                    focusSuggestion(
                      reviewId ??
                        aiSession.analysis.proposals.find(
                          (p) => !aiSession.decisions[p.id],
                        )?.id ??
                        "",
                    )
                  }
                >
                  <Sparkles size={14} />
                  Suggestions
                </button>
              )}
              <button
                className={view === "edit" ? "active" : ""}
                onClick={useVisualEditor}
              >
                <Layers3 size={14} />
                Editor
              </button>
              <button
                aria-label="LaTeX workspace"
                className={view === "source" ? "active" : ""}
                onClick={openSource}
              >
                <Code2 size={14} />
                LaTeX
              </button>
              <button
                className={view === "pdf" ? "active" : ""}
                onClick={() => {
                  setAIPdfPreview(false);
                  setView("pdf");
                  if (compiledRevision.current !== revision) void compileNow();
                }}
              >
                <Eye size={14} />
                PDF preview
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
                      setPanel("suggestions");
                      setSide("left", true);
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
                    onChange={(e) =>
                      mode(e.target.value as "structured" | "freeform")
                    }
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
                  <span>
                    {doc.page.format === "A4" ? "210 × 297" : "216 × 279"} mm
                  </span>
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
                  <IconButton
                    icon={Code2}
                    label="Edit LaTeX source"
                    onClick={openSource}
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
                      (view === "pdf" && compile
                        ? compile.pages * pageHeight
                        : Math.max(pageHeight, paperHeight)) * zoom,
                  }}
                >
                  <div className="ruler-top" aria-hidden="true">
                    {Array.from({ length: 11 }, (_, i) => (
                      <span
                        key={i}
                        style={{ left: `${((i * 20) / 210) * 100}%` }}
                      >
                        {i * 20}
                        <i />
                      </span>
                    ))}
                  </div>
                  <div className="ruler-left" aria-hidden="true">
                    {Array.from({ length: 15 }, (_, i) => (
                      <span
                        key={i}
                        style={{ top: `${i * 20 * PX_MM * zoom}px` }}
                      >
                        {i * 20}
                        <i />
                      </span>
                    ))}
                  </div>
                  <div className="canvas-page-label">
                    <span>Page 1</span>
                    <span>
                      {view === "pdf"
                        ? "Verified LaTeX output"
                        : "Live editing canvas"}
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
                        onClick={() =>
                          setDecision(marginSuggestion.id, "rejected")
                        }
                      >
                        Refuse
                      </button>
                    </aside>
                  )}
                  <div
                    className="paper-transform"
                    style={{ transform: `scale(${zoom})`, width: paperWidth }}
                  >
                    <div
                      className="editor-canvas-layer"
                      hidden={view !== "edit"}
                    >
                      <Paper
                        doc={previewDocument ?? doc}
                        paperId="resume-paper"
                        proposedFieldId={previewProposal?.fieldId}
                        onFieldChange={(id, text) => {
                          if (id === previewProposal?.fieldId)
                            setProposalText(text);
                          else useEditor.getState().field(id, text);
                        }}
                        grid={grid}
                        onPhoto={() => {
                          setPanel("assets");
                          fileRef.current?.click();
                        }}
                        onHeight={setPaperHeight}
                      />
                    </div>
                    <div className="pdf-canvas-layer" hidden={view !== "pdf"}>
                      {displayedPdf ? (
                        <PdfPreview
                          data={displayedPdf.pdf}
                          width={paperWidth}
                        />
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
                                ? setSuggestionCompileAttempt(
                                    (attempt) => attempt + 1,
                                  )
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
                    <button
                      className="text-button"
                      onClick={() => void compileNow()}
                    >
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
                    onClick={() => setZoom((z) => Math.max(0.3, z - 0.1))}
                  />
                  <select
                    aria-label="Zoom level"
                    value={Math.round(zoom * 100)}
                    onChange={(e) => setZoom(Number(e.target.value) / 100)}
                  >
                    {Array.from(
                      new Set([
                        30,
                        50,
                        68,
                        75,
                        100,
                        125,
                        150,
                        Math.round(zoom * 100),
                      ]),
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
                      const r = workspaceRef.current?.getBoundingClientRect();
                      if (r)
                        setZoom(
                          Math.min(
                            1,
                            (r.width - 110) / paperWidth,
                            (r.height - 110) / pageHeight,
                          ),
                        );
                    }}
                  />
                </div>
              </footer>
            </div>
          </div>
        </main>
        <aside
          className={`right-sidebar ${right === "assistant" ? "assistant-open" : ""}`}
          hidden={!rightOpen}
        >
          <div className="right-tabs">
            <button
              className={right === "properties" ? "active" : ""}
              onClick={() => setRight("properties")}
            >
              <SlidersIcon />
              Properties
            </button>
            <button
              className={right === "assistant" ? "active" : ""}
              onClick={() => setRight("assistant")}
            >
              <Sparkles size={15} />
              Assistant<span className="ai-badge">AI</span>
            </button>
            <button
              className="panel-close-button"
              title="Close right sidebar"
              aria-label="Close right sidebar"
              onClick={() => setSide("right", false)}
            >
              <PanelRightClose size={15} />
            </button>
          </div>
          <div className="right-panel-host" hidden={right !== "properties"}>
            <Inspector
              seed={seed}
              onNotice={toast}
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
          </div>
          <div className="right-panel-host" hidden={right !== "assistant"}>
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
                setAISession({
                  analysis,
                  baseline,
                  jobDescription,
                  decisions: {},
                });
                setAIDrafts({});
                setAIPdfPreview(false);
                setReviewId(null);
                setSide("right", true);
              }}
              onCompare={(baseline) => void comparePdf(baseline)}
              onNotice={toast}
              onSettings={(mode) => {
                setAISettingsMode(mode);
                setModal("ai-settings");
              }}
            />
          </div>
        </aside>
      </div>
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
      <div ref={modalRef}>
        {modal === "ai-settings" ? (
          <AISettings
            initialMode={aiSettingsMode}
            onClose={() => setModal(null)}
            onSaved={(settings) => {
              window.dispatchEvent(
                new CustomEvent("atelier:ai-settings-updated", {
                  detail: settings,
                }),
              );
              toast("AI provider settings saved.");
            }}
          />
        ) : modal === "import" ? (
          <ImportDialog
            base={doc}
            onClose={() => {
              setModal(null);
              useEditor.getState().select(null);
            }}
            onImport={switchDocument}
          />
        ) : (
          modal && (
            <div className="modal-backdrop">
              <section
                className={`modal ${modal === "compare" ? "compare-modal" : ""} `}
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-title"
              >
                <header className="modal-heading">
                  <div>
                    <h2 id="modal-title">
                      {modal === "add"
                        ? "Add a section"
                        : modal === "documents"
                          ? "My resumes"
                          : modal === "shortcuts"
                            ? "A few useful shortcuts"
                            : modal === "compare"
                              ? "Original and tailored"
                              : "Your workspace, your data"}
                    </h2>
                    <p>
                      {modal === "documents"
                        ? "Saved privately on this device."
                        : modal === "compare"
                          ? "Both previews are compiled with real LaTeX."
                          : " "}
                    </p>
                  </div>
                  <IconButton
                    icon={X}
                    label="Close dialog"
                    onClick={() => setModal(null)}
                  />
                </header>
                {modal === "add" ? (
                  <>
                    <label className="control-label">
                      Section title
                      <input
                        autoFocus
                        className="text-input"
                        aria-label="New section title"
                        maxLength={200}
                        placeholder="e.g. Certifications"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") addSection();
                        }}
                      />
                    </label>
                    <label className="control-label">
                      Content type
                      <select
                        aria-label="Section type"
                        value={newType}
                        onChange={(e) =>
                          setNewType(e.target.value as Section["type"])
                        }
                      >
                        <option value="custom">Custom text section</option>
                        <option value="skills">Skills and categories</option>
                        <option value="certificates">Certifications</option>
                        <option value="volunteering">Volunteering</option>
                        <option value="references">References</option>
                      </select>
                    </label>
                    <footer className="modal-footer">
                      <button
                        className="subtle-button"
                        onClick={() => setModal(null)}
                      >
                        Cancel
                      </button>
                      <button
                        className="primary-button"
                        disabled={!newTitle.trim()}
                        onClick={addSection}
                      >
                        <Plus size={15} />
                        Add section
                      </button>
                    </footer>
                  </>
                ) : modal === "documents" ? (
                  <>
                    <div className="documents-list">
                      {documents.map((d) => (
                        <button
                          key={d.id}
                          className={d.id === doc.id ? "current" : ""}
                          onClick={() => void switchDocument(d)}
                        >
                          <FileText size={25} />
                          <div>
                            <strong>{d.metadata.title}</strong>
                            <small>
                              {d.sections.length} sections · Updated{" "}
                              {new Date(
                                d.metadata.updatedAt,
                              ).toLocaleDateString()}
                            </small>
                          </div>
                          {d.id === doc.id ? (
                            <Check size={16} />
                          ) : (
                            <ChevronRight size={16} />
                          )}
                        </button>
                      ))}
                      {!documents.length && (
                        <p className="empty-message">
                          Your first resume is being saved.
                        </p>
                      )}
                    </div>
                    <footer className="modal-footer">
                      <button
                        className="subtle-button"
                        onClick={() =>
                          void switchDocument(
                            cloneDocument(
                              seed,
                              `${seed.header.name.text} — CV exemple`,
                            ),
                          )
                        }
                      >
                        <Plus size={15} />
                        New example resume
                      </button>
                      <button
                        className="subtle-button"
                        onClick={() => {
                          setModal("import");
                        }}
                      >
                        <Upload size={15} />
                        Import
                      </button>
                      <button
                        className="primary-button"
                        onClick={() =>
                          void switchDocument(
                            cloneDocument(doc, `${doc.metadata.title} — Copy`),
                          )
                        }
                      >
                        <Copy size={15} />
                        Duplicate current resume
                      </button>
                    </footer>
                  </>
                ) : modal === "shortcuts" ? (
                  <div className="shortcuts">
                    {[
                      ["Edit selected text", "Enter / F2"],
                      ["Edit text on the page", "Double-click"],
                      ["Undo", "Ctrl / ⌘ + Z"],
                      ["Redo", "Ctrl / ⌘ + Shift + Z"],
                      ["Save locally", "Ctrl / ⌘ + S"],
                      ["Zoom in / out", "Ctrl / ⌘ + + / −"],
                      ["Zoom on the resume", "Mouse wheel"],
                      ["Pan around the resume", "Middle-button drag"],
                      ["Move unlocked section", "Arrow keys"],
                      ["Move by 5 mm", "Shift + Arrow"],
                      ["Delete selected section", "Delete"],
                      ["Exit editing / close dialog", "Esc"],
                      ["Keyboard sort a layer", "Space, arrows, Space"],
                    ].map(([label, key]) => (
                      <div key={label}>
                        <span>{label}</span>
                        <kbd>{key}</kbd>
                      </div>
                    ))}
                  </div>
                ) : modal === "compare" ? (
                  <>
                    {compareBusy ? (
                      <div className="compare-loading">
                        <LoaderCircle className="spin" />
                        <p>Compiling both versions…</p>
                      </div>
                    ) : compare ? (
                      <div className="comparison-panes">
                        <div>
                          <h3>
                            Original <span>{compare.before.pages} pages</span>
                          </h3>
                          <div className="comparison-paper">
                            <PdfPreview data={compare.before.pdf} width={500} />
                          </div>
                        </div>
                        <div>
                          <h3>
                            Tailored <span>{compare.after.pages} pages</span>
                          </h3>
                          <div className="comparison-paper">
                            <PdfPreview data={compare.after.pdf} width={500} />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="alert error">
                        Could not compile the comparison. Check the worker and
                        try again.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <div className="privacy-content">
                      <ShieldCheck size={36} />
                      <h3>Local first. No account required.</h3>
                      <p>
                        {isDesktop
                          ? "Your documents, photos and named versions are saved in Atelier CV’s Windows app data on this PC. Compilation and PDF extraction run locally; temporary job files are deleted after processing."
                          : "Your documents, images and versions are stored in this browser’s IndexedDB. Compilation and PDF extraction use your own local worker; temporary job files are deleted after processing."}
                      </p>
                      <p>
                        AI provider use is optional and requires explicit
                        opt-in. Contact fields are excluded from provider
                        requests. Save a project backup for important work or to
                        move your resume to another PC.
                      </p>
                      <button
                        className="subtle-button"
                        onClick={() => void handleExport("json")}
                      >
                        <Download size={15} />
                        Back up current project
                      </button>
                      <details>
                        <summary>Delete all local workspace data</summary>
                        <p>
                          This deletes every locally saved resume, image and
                          named version on this device. Download backups first.
                        </p>
                        <button
                          className="subtle-button danger"
                          onClick={() => {
                            void clearLocalData().then(() => {
                              useEditor.getState().load(structuredClone(seed));
                              setModal(null);
                              toast(
                                "Local workspace cleared. Starter template reopened.",
                              );
                            });
                          }}
                        >
                          Delete all local data
                        </button>
                      </details>
                    </div>
                  </>
                )}
              </section>
            </div>
          )
        )}
      </div>
    </div>
  );
}
function SlidersIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    >
      <path d="M2 4h12M2 12h12M6 1v6M10 9v6" />
    </svg>
  );
}
