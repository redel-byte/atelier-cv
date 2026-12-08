import { afterEach, describe, it, expect, vi } from "vitest";
import { compileDocument } from "../src/lib/compile-client";
import { parseSeed } from "../src/lib/seed";
import { readFileSync } from "node:fs";
const seed = () =>
  parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe("preview compilation contention", () => {
  it("retries a bounded busy worker and returns the real successful response", async () => {
    vi.useFakeTimers();
    const result = {
      pdf: "actual-worker-pdf",
      pages: 1,
      warnings: [],
      tex: "generated-source",
    };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ error: "Busy" }, { status: 429 }))
      .mockResolvedValueOnce(Response.json(result));
    vi.stubGlobal("fetch", fetcher);
    const request = compileDocument(seed(), []);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await request).toEqual(result);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("cancels a superseded preview during backoff instead of issuing more work", async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn()
      .mockResolvedValue(Response.json({ error: "Busy" }, { status: 429 }));
    vi.stubGlobal("fetch", fetcher);
    const controller = new AbortController();
    const request = compileDocument(seed(), [], controller.signal);
    const checked = expect(request).rejects.toMatchObject({
      name: "AbortError",
    });
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await checked;
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
