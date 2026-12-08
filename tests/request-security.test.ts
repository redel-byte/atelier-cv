import { describe, it, expect } from "vitest";
import { rejectForeignOrigin } from "../src/lib/request-security";
describe("browser origin boundary", () => {
  it("accepts the browser host despite Next internal localhost normalization", () => {
    expect(
      rejectForeignOrigin(
        new Request("http://localhost:3000/api/compile", {
          headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" },
        }),
      ),
    ).toBeNull();
  });
  it("rejects foreign, malformed, opaque and cross-site browser requests", () => {
    for (const origin of ["http://evil.example", "null", "bad-url"])
      expect(
        rejectForeignOrigin(
          new Request("http://localhost:3000/api/compile", {
            headers: { host: "127.0.0.1:3000", origin },
          }),
        )?.status,
      ).toBe(403);
    expect(
      rejectForeignOrigin(
        new Request("http://localhost:3000/api/ai", {
          headers: { "sec-fetch-site": "cross-site" },
        }),
      )?.status,
    ).toBe(403);
  });
});
