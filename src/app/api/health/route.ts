export const runtime = "nodejs";
export async function GET() {
  try {
    const result = await fetch(
      `${process.env.WORKER_URL ?? "http://127.0.0.1:8001"}/health`,
      { cache: "no-store", signal: AbortSignal.timeout(4000) },
    );
    return Response.json({
      ...(await result.json()),
      provider: !!process.env.AI_BASE_URL && !!process.env.AI_MODEL,
    });
  } catch {
    return Response.json(
      {
        ok: false,
        compiler: false,
        parser: false,
        provider: !!process.env.AI_BASE_URL && !!process.env.AI_MODEL,
        error: "Start the document worker with npm run worker.",
      },
      { status: 503 },
    );
  }
}
