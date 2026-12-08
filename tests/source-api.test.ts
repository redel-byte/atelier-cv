import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../src/app/api/compile-source/route";

const tex = String.raw`\documentclass{article}
\begin{document}Typed source content.\end{document}`;
const request = (payload: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost:3000/api/compile-source", {
    method: "POST",
    headers: {
      host: "127.0.0.1:3000",
      origin: "http://127.0.0.1:3000",
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(payload),
  });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("explicit expert source API", () => {
  it("keeps editable source disabled for an ordinary web deployment", async () => {
    vi.stubEnv("ATELIER_DESKTOP", "");
    vi.stubEnv("SOURCE_EDITOR_ENABLED", "");
    const response = await POST(request({ tex }));
    expect(response.status).toBe(403);
    expect((await response.json()).error).toContain("Windows application");
  });
  it("rejects foreign browser origins and malformed source payloads", async () => {
    vi.stubEnv("ATELIER_DESKTOP", "1");
    expect(
      (await POST(request({ tex }, { origin: "https://other.example" })))
        .status,
    ).toBe(403);
    expect((await POST(request({ tex: 123 }))).status).toBe(400);
    expect((await POST(request({ tex: "é".repeat(300000) }))).status).toBe(413);
  });
  it("forwards raw source and bounded assets only through the private worker contract", async () => {
    vi.stubEnv("ATELIER_DESKTOP", "1");
    vi.stubEnv("WORKER_TOKEN", "private-token");
    vi.stubEnv("WORKER_URL", "http://127.0.0.1:8123");
    const fetcher = vi.fn(async (_url: unknown, options: RequestInit) => {
      expect(JSON.parse(options.body as string)).toMatchObject({
        tex,
        sourceMode: true,
        assets: [],
        photoFit: "contain",
      });
      expect(options.headers).toMatchObject({
        "X-Worker-Token": "private-token",
      });
      return Response.json({
        pdf: "native-worker-response",
        pages: 1,
        warnings: [],
        diagnostics: [],
      });
    });
    vi.stubGlobal("fetch", fetcher);
    const response = await POST(request({ tex }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      tex,
      pages: 1,
      pdf: "native-worker-response",
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("preserves line diagnostics and bounded TeX transcript on compile failures", async () => {
    vi.stubEnv("SOURCE_EDITOR_ENABLED", "1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            detail: {
              error: "Missing brace",
              diagnostics: [
                { severity: "error", message: "Missing brace", line: 12 },
              ],
              log: "x".repeat(9000),
            },
          },
          { status: 422 },
        ),
      ),
    );
    const response = await POST(request({ tex }));
    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body.diagnostics[0].line).toBe(12);
    expect(body.log).toHaveLength(6000);
    expect(body.tex).toBe(tex);
  });
});
