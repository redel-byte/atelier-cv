import { rejectForeignOrigin } from "@/lib/request-security";
import { NextRequest } from "next/server";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const originError = rejectForeignOrigin(request);
  if (originError) return originError;
  try {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > 10 * 1024 * 1024)
      return Response.json(
        { error: "PDF must be 10 MB or smaller." },
        { status: 413 },
      );
    if (!request.body)
      return Response.json(
        { error: "Choose a PDF file to import." },
        { status: 400 },
      );
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 10 * 1024 * 1024) {
        await reader.cancel();
        return Response.json(
          { error: "PDF must be 10 MB or smaller." },
          { status: 413 },
        );
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let position = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, position);
      position += chunk.byteLength;
    }
    if (bytes.length > 10 * 1024 * 1024)
      return Response.json(
        { error: "PDF must be 10 MB or smaller." },
        { status: 413 },
      );
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-")
      return Response.json(
        {
          error:
            "This file is not a valid PDF. Choose a PDF with selectable text.",
        },
        { status: 400 },
      );
    const response = await fetch(
      `${process.env.WORKER_URL ?? "http://127.0.0.1:8001"}/extract`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/pdf",
          "X-Worker-Token": process.env.WORKER_TOKEN ?? "",
        },
        body: bytes,
        signal: AbortSignal.timeout(45000),
      },
    );
    const result = await response.json();
    if (!response.ok)
      return Response.json(
        {
          error:
            typeof result.detail === "string"
              ? result.detail
              : typeof result.error === "string"
                ? result.error
                : "This PDF could not be reconstructed. Try a searchable, unlocked PDF.",
        },
        { status: response.status, headers: { "Cache-Control": "no-store" } },
      );
    return Response.json(result, {
      status: response.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error && error.name === "TimeoutError"
            ? "PDF extraction timed out. Try a simpler PDF."
            : "The PDF worker is unavailable. Start the worker service and try again.",
      },
      { status: 503 },
    );
  }
}
