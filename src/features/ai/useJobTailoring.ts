"use client";

import { useEffect, useRef, useState } from "react";
import type { Analysis } from "@/lib/ai";
import type { ProjectDiscovery } from "@/lib/job-projects";
import type { ResumeDocument } from "@/lib/schema";
import { useEditor } from "@/lib/store";

export type JobAnalysis = Analysis & { projects?: ProjectDiscovery };

export function useJobTailoring({
  onAnalysisStart,
  onAnalysis,
}: {
  onAnalysisStart?: () => void;
  onAnalysis?: (
    analysis: JobAnalysis,
    baseline: ResumeDocument,
    jobDescription: string,
  ) => void;
}) {
  const [jd, setJd] = useState("");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    analysis: JobAnalysis;
    baseline: ResumeDocument;
  } | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [busy]);

  async function analyze({
    useProvider,
    github,
    githubMcp,
  }: {
    useProvider: boolean;
    github: string;
    githubMcp: boolean;
  }) {
    if (controller.current) return;
    const jobDescription = jd.trim();
    if (jobDescription.length < 30) {
      setError("Paste a job description with at least 30 characters.");
      return;
    }
    const baseline = structuredClone(useEditor.getState().document!);
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setElapsed(0);
    setError("");
    setResult(null);
    onAnalysisStart?.();
    const request = (provider: boolean) =>
      fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          document: baseline,
          jd: jobDescription,
          useProvider: provider,
          github,
          githubMcp,
        }),
      });
    try {
      let response = await request(useProvider);
      const fallback = response.status === 502 && useProvider;
      let providerError = "";
      if (fallback) {
        const failure = await response.json().catch(() => null);
        if (typeof failure?.error === "string") providerError = failure.error;
        response = await request(false);
      }
      const analysis = await response.json();
      if (!response.ok) throw Error(analysis.error ?? "Analysis failed.");
      if (abort.signal.aborted) return;
      if (useEditor.getState().document?.id !== baseline.id)
        throw Error(
          "The open resume changed. Analyze the current resume again.",
        );
      if (fallback)
        analysis.warnings = [
          "The configured model could not finish. This analysis uses evidence from your resume and the target role.",
          ...(providerError ? [providerError] : []),
          ...(analysis.warnings ?? []),
        ];
      setResult({ analysis, baseline });
      onAnalysis?.(analysis, baseline, jobDescription);
    } catch (e) {
      if (!abort.signal.aborted)
        setError(
          e instanceof Error
            ? e.message
            : "Could not analyze this job description.",
        );
    } finally {
      controller.current = null;
      if (!abort.signal.aborted) setBusy(false);
    }
  }

  return { jd, setJd, busy, elapsed, error, result, analyze };
}

export type TailoringSession = ReturnType<typeof useJobTailoring>;
