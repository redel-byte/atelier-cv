import { z } from "zod";
import { rejectForeignOrigin } from "@/lib/request-security";
import { ResumeDocumentSchema, allFields } from "@/lib/schema";
import { generateLatex, safeUrl } from "@/lib/latex";

export const runtime = "nodejs";
const Body = z.object({
  document: ResumeDocumentSchema,
  assets: z
    .array(
      z.object({
        id: z.string().max(150),
        mime: z.enum(["image/png", "image/jpeg"]),
        data: z.string().max(8_500_000),
      }),
    )
    .max(20)
    .default([]),
});
const MAX_BODY = 12 * 1024 * 1024;
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_BODY)
    return Response.json({ error: "Request exceeds 12 MB." }, { status: 413 });
  const originError = rejectForeignOrigin(request);
  if (originError) return originError;
  if (!request.body)
    return Response.json(
      { error: "A resume document is required." },
      { status: 400 },
    );
  let raw: unknown;
  try {
    // Count actual bytes, including for chunked requests without Content-Length.
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY) {
        await reader.cancel();
        return Response.json(
          { error: "Request exceeds 12 MB." },
          { status: 413 },
        );
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let position = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, position);
      position += chunk.byteLength;
    }
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return Response.json(
      { error: "Invalid JSON or text encoding." },
      { status: 400 },
    );
  }
  const body = Body.safeParse(raw);
  if (!body.success)
    return Response.json(
      {
        error: "Invalid resume document.",
        details: body.error.issues.slice(0, 8),
      },
      { status: 400 },
    );
  try {
    const { document, assets } = body.data;
    const selected = assets
      .filter((a) => a.id === document.header.photoAssetId)
      .slice(0, 1);
    if (
      document.header.photoVisible &&
      document.header.photoAssetId &&
      !selected.length
    )
      return Response.json(
        {
          error:
            "The photo is missing from this project. Re-upload it or hide the photo before compiling.",
        },
        { status: 400 },
      );
    const tex = generateLatex(document);
    const result = await fetch(
      `${process.env.WORKER_URL ?? "http://127.0.0.1:8001"}/compile`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-worker-token": process.env.WORKER_TOKEN ?? "",
        },
        body: JSON.stringify({
          tex,
          assets: selected,
          photoFit: document.header.photoFit,
        }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(60000)]),
        cache: "no-store",
      },
    );
    const output = await result.json();
    if (!result.ok)
      return Response.json(
        {
          error:
            typeof output.detail === "string"
              ? output.detail
              : typeof output.error === "string"
                ? output.error
                : "The compilation worker rejected this source or asset.",
          tex,
        },
        { status: result.status },
      );
    const warnings: string[] = [...output.warnings];
    const invalidLinks = allFields(document).filter(
      (f) => f.url && !safeUrl(f.url),
    );
    if (invalidLinks.length)
      warnings.push(
        `${invalidLinks.length} link target(s) are invalid or use unsupported protocols. Those fields are exported as plain text; correct their links in Properties.`,
      );
    if (
      document.theme.fontFamily === "Latin Modern" &&
      /[\u0600-\u06ff\u4e00-\u9fff]/u.test(tex)
    )
      warnings.push(
        "This pdfLaTeX template does not support Arabic/RTL or CJK fonts. Use a Latin-script document until a Unicode engine template is available.",
      );
    return Response.json(
      { ...output, tex, warnings },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error && error.name === "TimeoutError"
            ? "Compilation timed out. Reduce content and retry."
            : "The compilation worker is unavailable. Start it with npm run worker or Docker Compose.",
        detail: error instanceof Error ? error.message : "Unknown error",
      },
      {
        status:
          error instanceof Error && error.name === "TimeoutError" ? 504 : 503,
      },
    );
  }
}
