import { z } from "zod";
import { rejectForeignOrigin } from "../../../lib/request-security";
import { AssetPayloadSchema, ResumeDocumentSchema } from "../../../lib/schema";

export const runtime = "nodejs";
const MAX_BODY = 12 * 1024 * 1024;
const SourceRequest = z.object({
  tex: z
    .string()
    .min(1)
    .max(512 * 1024),
  document: ResumeDocumentSchema.optional(),
  assets: z.array(AssetPayloadSchema).max(20).default([]),
});

type Diagnostic = {
  severity: "error" | "warning";
  message: string;
  line?: number;
};
function failure(
  message: string,
  status: number,
  tex?: string,
  diagnostics?: Diagnostic[],
  log?: string,
) {
  return Response.json(
    {
      error: message,
      diagnostics: diagnostics ?? [{ severity: "error", message }],
      ...(tex ? { tex } : {}),
      ...(log ? { log: log.slice(-6000) } : {}),
    },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/** Explicit local expert-source path. Public/generated compilation stays separate. */
export async function POST(request: Request) {
  const originError = rejectForeignOrigin(request);
  if (originError) return originError;
  if (
    process.env.ATELIER_DESKTOP !== "1" &&
    process.env.SOURCE_EDITOR_ENABLED !== "1"
  ) {
    return failure(
      "Editable LaTeX compilation is enabled in the Windows application. For trusted local development, set SOURCE_EDITOR_ENABLED=1.",
      403,
    );
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY)
    return failure("Source request exceeds 12 MB.", 413);
  if (!request.body) return failure("Provide LaTeX source to compile.", 400);
  let payload: unknown;
  try {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel();
        return failure("Source request exceeds 12 MB.", 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    payload = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
  } catch {
    return failure("Provide valid UTF-8 JSON source data.", 400);
  }
  const parsed = SourceRequest.safeParse(payload);
  if (!parsed.success)
    return failure("Provide valid LaTeX source and resume assets.", 400);
  const { tex, document, assets } = parsed.data;
  if (new TextEncoder().encode(tex).byteLength > 512 * 1024)
    return failure("LaTeX source exceeds 512 KB.", 413);
  const selected = document
    ? assets
        .filter((asset) => asset.id === document.header.photoAssetId)
        .slice(0, 1)
    : assets.slice(0, 1);
  try {
    const response = await fetch(
      `${process.env.WORKER_URL ?? "http://127.0.0.1:8001"}/compile`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Worker-Token": process.env.WORKER_TOKEN ?? "",
        },
        body: JSON.stringify({
          tex,
          sourceMode: true,
          assets: selected,
          photoFit: document?.header.photoFit ?? "contain",
        }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(60000)]),
        cache: "no-store",
      },
    );
    const result = await response.json();
    if (!response.ok) {
      const detail = result.detail;
      const message =
        typeof detail === "string"
          ? detail
          : typeof detail?.error === "string"
            ? detail.error
            : typeof result.error === "string"
              ? result.error
              : "The source could not be compiled.";
      return failure(
        message,
        response.status,
        tex,
        detail?.diagnostics ?? result.diagnostics,
        detail?.log ?? result.log,
      );
    }
    return Response.json(
      { ...result, tex, diagnostics: result.diagnostics ?? [] },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return failure(
      timedOut
        ? "LaTeX compilation timed out. Simplify the source and try again."
        : "The local LaTeX service is unavailable. Restart Atelier CV and check Help > Check LaTeX installation.",
      timedOut ? 504 : 503,
      tex,
    );
  }
}
