/** Browser origins must match the actual HTTP Host, not Next's internal URL. */
export function rejectForeignOrigin(request: Request): Response | null {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return Response.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 },
    );
  if (!origin) return null;
  try {
    const source = new URL(origin);
    const host = request.headers.get("host") ?? new URL(request.url).host;
    if (
      !["http:", "https:"].includes(source.protocol) ||
      source.host.toLowerCase() !== host.toLowerCase()
    )
      return Response.json(
        { error: "Cross-origin requests are not allowed." },
        { status: 403 },
      );
    return null;
  } catch {
    return Response.json(
      { error: "The request origin is invalid." },
      { status: 403 },
    );
  }
}
