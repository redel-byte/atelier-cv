import type { AssetPayload, ResumeDocument } from "./schema";
export type CompileDiagnostic = {
  severity: "error" | "warning" | "info";
  message: string;
  line?: number;
};
export class CompileFailure extends Error {
  diagnostics: CompileDiagnostic[];
  log?: string;
  constructor(
    message: string,
    diagnostics: CompileDiagnostic[] = [],
    log?: string,
  ) {
    super(message);
    this.name = "CompileFailure";
    this.diagnostics = diagnostics;
    this.log = log;
  }
}
export type CompileResult = {
  pdf: string;
  pages: number;
  warnings: string[];
  tex: string;
  diagnostics?: CompileDiagnostic[];
  log?: string;
};

function waitForSlot(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const aborted = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", aborted);
      reject(
        new DOMException("Compilation request was superseded.", "AbortError"),
      );
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", aborted);
      resolve();
    }, 900);
    if (signal?.aborted) aborted();
    else signal?.addEventListener("abort", aborted, { once: true });
  });
}

/** Keep bounded worker contention transient; abort superseded previews promptly. */
export async function compileDocument(
  document: ResumeDocument,
  assets: AssetPayload[],
  signal?: AbortSignal,
): Promise<CompileResult> {
  const source = document.source?.enabled ? document.source.code : undefined;
  const payload = JSON.stringify({
    document,
    assets,
    ...(source !== undefined ? { tex: source } : {}),
  });
  for (let attempt = 0; attempt < 7; attempt++) {
    const response = await fetch(
      source !== undefined ? "/api/compile-source" : "/api/compile",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal,
      },
    );
    const data = await response.json();
    if (response.status === 429 && attempt < 6) {
      await waitForSlot(signal);
      continue;
    }
    if (!response.ok)
      throw new CompileFailure(
        data.error ?? "LaTeX compilation failed.",
        data.diagnostics ?? [],
        data.log,
      );
    return data as CompileResult;
  }
  throw Error("The compiler is still busy. Try again shortly.");
}
