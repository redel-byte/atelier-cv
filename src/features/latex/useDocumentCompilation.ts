import { useCallback, useEffect, useRef, useState } from "react";
import {
  compileDocument,
  CompileFailure,
  type CompileDiagnostic,
  type CompileResult,
} from "@/lib/compile-client";
import { documentAssets } from "@/lib/persistence";
import type { ResumeDocument } from "@/lib/schema";
import { exportLatex } from "@/lib/source-document";
import { useEditor } from "@/lib/store";

export type CompilationStatus =
  "idle" | "pending" | "compiling" | "ready" | "error";

function compilationKey(document: ResumeDocument) {
  return JSON.stringify([
    !!document.source?.enabled,
    exportLatex(document),
    document.header.photoAssetId,
    document.header.photoFit,
  ]);
}

export function useDocumentCompilation(
  doc: ResumeDocument | null,
  revision: number,
  ready: boolean,
) {
  const [compileStatus, setCompileStatus] = useState<CompilationStatus>("idle");
  const [compile, setCompile] = useState<CompileResult | null>(null);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  const [compileError, setCompileError] = useState("");
  const [sourceDiagnostics, setSourceDiagnostics] = useState<
    CompileDiagnostic[]
  >([]);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compiledRevision = useRef(-1);
  const compileSerial = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  const compileCache = useRef(new Map<string, CompileResult>());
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

  function resetCompilation() {
    activeRequest.current?.abort();
    compileSerial.current++;
    compileCache.current.clear();
    compiledRevision.current = -1;
    setCompile(null);
    setCompileStatus("idle");
    setDiagnostics([]);
    setSourceDiagnostics([]);
    setCompileError("");
  }

  return {
    compile,
    compileStatus,
    compileError,
    diagnostics,
    sourceDiagnostics,
    compileNow,
    requestCompile,
    compiledRevision,
    resetCompilation,
  };
}

export function useSuggestedPdf(
  previewDocument: ResumeDocument | null,
  enabled: boolean,
) {
  const [suggestionPdf, setSuggestionPdf] = useState<CompileResult | null>(
    null,
  );
  const [suggestionPdfError, setSuggestionPdfError] = useState("");
  const [suggestionPdfBusy, setSuggestionPdfBusy] = useState(false);
  const [suggestionCompileAttempt, setSuggestionCompileAttempt] = useState(0);
  useEffect(() => {
    if (!enabled || !previewDocument) return;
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
  }, [enabled, previewDocument, suggestionCompileAttempt]);

  return {
    suggestionPdf,
    suggestionPdfError,
    suggestionPdfBusy,
    retrySuggestion: () =>
      setSuggestionCompileAttempt((attempt) => attempt + 1),
  };
}
