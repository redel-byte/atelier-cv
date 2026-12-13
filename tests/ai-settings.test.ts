import { afterEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import http from "node:http";
const require = createRequire(import.meta.url);
const { createAISettings } = require("../desktop/ai-settings.cjs");

const folders: string[] = [];
const servers: http.Server[] = [];
const secure = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: vi.fn(async (text: string) =>
    Buffer.from([...Buffer.from(text)].map((byte) => byte ^ 0xa5)),
  ),
  decryptStringAsync: vi.fn(async (bytes: Buffer) => ({
    result: Buffer.from([...bytes].map((byte) => byte ^ 0xa5)).toString("utf8"),
  })),
};
async function manager(storage = secure, fetcher?: typeof globalThis.fetch) {
  const userData = await mkdtemp(path.join(tmpdir(), "atelier-ai-settings-"));
  folders.push(userData);
  return createAISettings({ userData, safeStorage: storage, fetch: fetcher });
}
async function fixture(handler: http.RequestListener) {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return `http://127.0.0.1:${port}/v1`;
}
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  for (const folder of folders.splice(0)) {
    const resolved = path.resolve(folder);
    if (
      path.dirname(resolved) !== path.resolve(tmpdir()) ||
      !path.basename(resolved).startsWith("atelier-ai-settings-")
    )
      throw Error("Unexpected test cleanup target.");
    await rm(resolved, { recursive: true, force: true });
  }
  vi.clearAllMocks();
});

describe("protected native AI configuration", () => {
  it("starts unconfigured with OpenAI selected and does not issue a request", async () => {
    const settings = await manager();
    expect(await settings.get()).toMatchObject({
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "",
      hasKey: false,
      configured: false,
    });
    await expect(settings.test()).rejects.toThrow(/Choose a model/);
  });
  it("encrypts keys, returns only public metadata and restores the protected credential", async () => {
    const settings = await manager();
    const saved = await settings.save({
      provider: "openai",
      baseUrl: "https://api.openai.com/v1/",
      model: "available-chat-model",
      apiKey: "secret-key-for-tests",
    });
    expect(saved).toMatchObject({
      hasKey: true,
      configured: true,
      keyStorage: "windows-protected",
      baseUrl: "https://api.openai.com/v1",
    });
    expect(saved).not.toHaveProperty("apiKey");
    expect(JSON.stringify(saved)).not.toContain("secret-key-for-tests");
    const file = await readFile(settings.filename, "utf8");
    expect(file).not.toContain("secret-key-for-tests");
    expect(JSON.parse(file).encryptedKey).toBeTruthy();
    expect(secure.encryptStringAsync).toHaveBeenCalledTimes(1);
    expect(await settings.environment()).toEqual({
      AI_BASE_URL: "https://api.openai.com/v1",
      AI_MODEL: "available-chat-model",
      AI_API_KEY: "secret-key-for-tests",
      AI_PROVIDER: "openai",
    });
  });
  it("preserves a blank replacement key, permits blank models and explicitly removes a saved key", async () => {
    const settings = await manager();
    await settings.save({
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "",
      apiKey: "keep-this-key",
    });
    expect((await settings.get()).configured).toBe(false);
    await settings.save({
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "chat-model",
      apiKey: "",
    });
    expect((await settings.environment()).AI_API_KEY).toBe("keep-this-key");
    const removed = await settings.save({
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "chat-model",
      clearKey: true,
    });
    expect(removed.hasKey).toBe(false);
    expect((await settings.environment()).AI_API_KEY).toBe("");
  });
  it("never silently forwards an old key to another provider URL", async () => {
    const settings = await manager();
    await settings.save({
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      model: "chat-model",
      apiKey: "scoped-key",
    });
    await settings.save({
      provider: "compatible",
      baseUrl: "http://127.0.0.1:11434/v1",
      model: "local-chat",
    });
    expect((await settings.get()).hasKey).toBe(false);
    expect((await settings.environment()).AI_API_KEY).toBe("");
  });
  it("tests and lists models with a draft key without changing the active provider", async () => {
    const requests: RequestInit[] = [];
    const settings = await manager(secure, (async (url, init) => {
      requests.push(init ?? {});
      if (String(url).endsWith("/models"))
        return Response.json({ data: [{ id: "chat" }] });
      return new Response(null, { status: 401 });
    }) as typeof fetch);
    await settings.save({
      provider: "ollama",
      baseUrl: "",
      model: "local-model",
    });
    const saved = await readFile(settings.filename, "utf8");
    const draft = {
      provider: "groq",
      baseUrl: "",
      model: "chat",
      apiKey: "draft-test-key",
    };
    await expect(settings.models(draft)).resolves.toEqual({ models: ["chat"] });
    await expect(settings.test(draft)).rejects.toThrow(/rejected the API key/);
    expect(requests).toHaveLength(2);
    expect(
      requests.every(
        ({ headers }) =>
          new Headers(headers).get("Authorization") === "Bearer draft-test-key",
      ),
    ).toBe(true);
    expect(await readFile(settings.filename, "utf8")).toBe(saved);
    expect(await settings.environment()).toMatchObject({
      AI_PROVIDER: "ollama",
      AI_MODEL: "local-model",
      AI_API_KEY: "",
    });
  });
  it("restores a legacy key for its recorded official endpoint after switching providers", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ choices: [{ message: { content: "OK" } }] }),
    );
    const settings = await manager(secure, fetcher as typeof fetch);
    const openAI = { provider: "openai", baseUrl: "", model: "chat" };
    await settings.save({ ...openAI, apiKey: "legacy-test-key" });
    await settings.save({
      provider: "ollama",
      baseUrl: "",
      model: "local-model",
    });
    const saved = JSON.parse(await readFile(settings.filename, "utf8"));
    delete saved.keyProvider;
    await writeFile(settings.filename, JSON.stringify(saved));
    expect((await settings.environment()).AI_API_KEY).toBe("");
    await expect(
      settings.test({ ...openAI, baseUrl: "https://other.example/v1" }),
    ).rejects.toThrow(/Add your API key/);
    expect(fetcher).not.toHaveBeenCalled();
    await expect(settings.test(openAI)).resolves.toMatchObject({ ok: true });
    await expect(settings.save(openAI)).resolves.toMatchObject({
      configured: true,
    });
    expect((await settings.environment()).AI_API_KEY).toBe("legacy-test-key");
  });
  it("reports an unreadable key and accepts a replacement without sending the unreadable key", async () => {
    let unreadable = false;
    const storage = {
      ...secure,
      decryptStringAsync: vi.fn(async (bytes: Buffer) => {
        if (unreadable) throw Error("Unreadable");
        return secure.decryptStringAsync(bytes);
      }),
    };
    const settings = await manager(storage);
    const input = { provider: "openai", baseUrl: "", model: "chat" };
    await settings.save({ ...input, apiKey: "old-test-key" });
    unreadable = true;
    await expect(settings.get()).resolves.toMatchObject({
      hasKey: true,
      keyUnreadable: true,
      configured: false,
    });
    await expect(settings.save(input)).rejects.toThrow(/cannot be unlocked/);
    unreadable = false;
    await expect(
      settings.save({ ...input, apiKey: "replacement-test-key" }),
    ).resolves.toMatchObject({
      hasKey: true,
      keyUnreadable: false,
      configured: true,
    });
    expect((await settings.environment()).AI_API_KEY).toBe(
      "replacement-test-key",
    );
  });
  it("refuses plaintext storage when Windows protection is unavailable", async () => {
    const unavailable = {
      ...secure,
      isAsyncEncryptionAvailable: async () => false,
    };
    const settings = await manager(unavailable);
    await expect(
      settings.save({
        provider: "openai",
        baseUrl: "https://api.openai.com/v1",
        model: "model",
        apiKey: "never-write-this",
      }),
    ).rejects.toThrow(/protected key storage is unavailable/);
    await expect(stat(settings.filename)).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect((await settings.get()).hasKey).toBe(false);
  });
  it("rejects credential-bearing URLs, non-HTTP protocols and header injection", async () => {
    const settings = await manager();
    for (const baseUrl of [
      "file:///private",
      "https://name:password@example.com/v1",
      "https://example.com/v1?key=secret",
      "https://example.com/v1#key",
    ]) {
      await expect(
        settings.save({ provider: "compatible", baseUrl, model: "m" }),
      ).rejects.toThrow(/HTTP|credentials|base URL/);
    }
    await expect(
      settings.save({
        provider: "openai",
        baseUrl: "https://api.openai.com/v1",
        model: "m",
        apiKey: "secret\nInjected: bad",
      }),
    ).rejects.toThrow(/invalid format/);
  });
  it("keeps local mode explicitly separate from a model connection", async () => {
    const settings = await manager();
    await settings.save({ provider: "local", baseUrl: "", model: "" });
    expect(await settings.environment()).toEqual({
      AI_BASE_URL: "",
      AI_MODEL: "",
      AI_API_KEY: "",
      AI_PROVIDER: "local",
    });
    expect(await settings.test()).toMatchObject({
      kind: "local",
      message: expect.stringContaining("no external model connection"),
    });
    await expect(settings.models()).rejects.toThrow(
      /does not use a model list/,
    );
  });
});

describe("actual OpenAI-compatible HTTP diagnostics", () => {
  it.each(["openai", "compatible"])(
    "uses the current official OpenAI token budget for a %s selection without personal data",
    async (provider) => {
      const fetcher = vi.fn(async () =>
        Response.json({
          choices: [{ message: { content: "OK test-only-official-key" } }],
        }),
      );
      const settings = await manager(secure, fetcher);
      await settings.save({
        provider,
        baseUrl: "https://api.openai.com/v1",
        model: "account-selected-model",
        apiKey: "test-only-official-key",
      });
      const result = await settings.test();
      expect(fetcher).toHaveBeenCalledTimes(1);
      const [endpoint, options] = fetcher.mock.calls[0] as unknown as [
        string,
        RequestInit,
      ];
      expect(endpoint).toBe("https://api.openai.com/v1/chat/completions");
      const body = JSON.parse(options.body as string);
      expect(body).toMatchObject({
        model: "account-selected-model",
        max_completion_tokens: 512,
      });
      expect(body).not.toHaveProperty("max_tokens");
      expect(body).not.toHaveProperty("temperature");
      expect(body.messages).toEqual([
        {
          role: "user",
          content:
            "Reply with exactly OK. This is a connection test with no personal data.",
        },
      ]);
      expect(options.body).not.toMatch(
        /verifiedResumeFields|jobDescription|Alex Morgan|test-only-official-key/i,
      );
      expect(result.response).toBe("OK [key redacted]");
    },
  );
  it("loads model IDs and receives a real neutral model response without sending a resume", async () => {
    const calls: { url?: string; authorization?: string; body: string }[] = [];
    const url = await fixture(async (request, response) => {
      let body = "";
      for await (const chunk of request) body += chunk;
      calls.push({
        url: request.url,
        authorization: request.headers.authorization,
        body,
      });
      response.setHeader("Content-Type", "application/json");
      if (request.url === "/v1/models")
        response.end(
          JSON.stringify({
            data: [
              { id: "qa-model" },
              { id: "qa-model" },
              { id: "another-model" },
            ],
          }),
        );
      else
        response.end(
          JSON.stringify({ choices: [{ message: { content: "OK" } }] }),
        );
    });
    const settings = await manager();
    await settings.save({
      provider: "compatible",
      baseUrl: url,
      model: "qa-model",
      apiKey: "test-only-secret",
    });
    expect(await settings.models()).toEqual({
      models: ["another-model", "qa-model"],
    });
    const result = await settings.test();
    expect(result).toMatchObject({
      ok: true,
      kind: "provider",
      model: "qa-model",
      response: "OK",
      message: expect.stringContaining("Connection succeeded"),
    });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(calls.map((call) => call.url)).toEqual([
      "/v1/models",
      "/v1/chat/completions",
    ]);
    expect(
      calls.every((call) => call.authorization === "Bearer test-only-secret"),
    ).toBe(true);
    const sent = JSON.parse(calls[1].body);
    expect(sent.model).toBe("qa-model");
    expect(sent.max_tokens).toBe(512);
    expect(sent).not.toHaveProperty("max_completion_tokens");
    expect(sent.messages).toEqual([
      {
        role: "user",
        content: expect.stringContaining(
          "connection test with no personal data",
        ),
      },
    ]);
    expect(calls[1].body).not.toMatch(
      /verifiedResumeFields|jobDescription|Alex Morgan|alex\.morgan@example\.com/i,
    );
  });
  it("supports a local compatible service without an API key", async () => {
    let auth: string | undefined;
    const url = await fixture((request, response) => {
      auth = request.headers.authorization;
      response.end(
        JSON.stringify({ choices: [{ message: { content: "OK" } }] }),
      );
    });
    const settings = await manager();
    await settings.save({
      provider: "ollama",
      baseUrl: url,
      model: "installed-model",
    });
    expect((await settings.get()).configured).toBe(true);
    expect((await settings.test()).ok).toBe(true);
    expect(auth).toBeUndefined();
  });
  it("normalizes a local Ollama server URL, discovers installed models and allows a cold model load", async () => {
    const timeouts = vi.spyOn(AbortSignal, "timeout");
    const fetcher = vi.fn(async (endpoint: string | URL | Request) =>
      Response.json(
        String(endpoint).endsWith("/models")
          ? { data: [{ id: "qwen3:8b" }, { id: "qwen3:8b" }] }
          : { choices: [{ message: { content: "OK" } }] },
      ),
    );
    try {
      const settings = await manager(secure, fetcher as typeof fetch);
      await settings.save({
        provider: "ollama",
        baseUrl: "http://127.0.0.1:11434",
        model: "qwen3:8b",
      });
      expect(await settings.environment()).toEqual({
        AI_PROVIDER: "ollama",
        AI_BASE_URL: "http://127.0.0.1:11434/v1",
        AI_MODEL: "qwen3:8b",
        AI_API_KEY: "",
      });
      expect(await settings.models()).toEqual({ models: ["qwen3:8b"] });
      expect(await settings.test()).toMatchObject({
        ok: true,
        model: "qwen3:8b",
        response: "OK",
      });
      const [endpoint, options] = fetcher.mock.calls[1] as unknown as [
        string,
        RequestInit,
      ];
      expect(endpoint).toBe("http://127.0.0.1:11434/v1/chat/completions");
      expect(JSON.parse(String(options.body))).toMatchObject({
        model: "qwen3:8b",
        max_tokens: 64,
        reasoning_effort: "none",
      });
      expect(options.headers).not.toHaveProperty("Authorization");
      expect(options.body).not.toMatch(
        /verifiedResumeFields|jobDescription|Alex Morgan/,
      );
      expect(timeouts).toHaveBeenCalledWith(90000);
    } finally {
      timeouts.mockRestore();
    }
  });
  it("explains a stopped Ollama service and a cold-load timeout", async () => {
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockRejectedValueOnce(new DOMException("deadline", "TimeoutError"));
    const settings = await manager(secure, fetcher as typeof fetch);
    await settings.save({
      provider: "ollama",
      baseUrl: "http://127.0.0.1:11434/v1",
      model: "qwen3:8b",
    });
    await expect(settings.models()).rejects.toThrow(
      /Cannot reach Ollama. Open Ollama/,
    );
    await expect(settings.test()).rejects.toThrow(/within 90 seconds/);
  });
  it("reports authentication errors without echoing the response body or key", async () => {
    const url = await fixture((_request, response) => {
      response.statusCode = 401;
      response.end(
        JSON.stringify({
          error: { message: "key rejected: do-not-expose-key" },
        }),
      );
    });
    const settings = await manager();
    await settings.save({
      provider: "compatible",
      baseUrl: url,
      model: "m",
      apiKey: "do-not-expose-key",
    });
    await expect(settings.test()).rejects.toThrow(
      "The provider rejected the API key. Check the key and try again.",
    );
  });
  it("rejects an empty model response instead of reporting a synthetic success", async () => {
    const url = await fixture((_request, response) =>
      response.end(JSON.stringify({ choices: [] })),
    );
    const settings = await manager();
    await settings.save({ provider: "compatible", baseUrl: url, model: "m" });
    await expect(settings.test()).rejects.toThrow(/no model response/);
  });
  it("redacts a credential if an endpoint echoes it in its model response", async () => {
    const url = await fixture((_request, response) =>
      response.end(
        JSON.stringify({
          choices: [
            { message: { content: "Your token was echoed-secret-value" } },
          ],
        }),
      ),
    );
    const settings = await manager();
    await settings.save({
      provider: "compatible",
      baseUrl: url,
      model: "m",
      apiKey: "echoed-secret-value",
    });
    const result = await settings.test();
    expect(result.response).not.toContain("echoed-secret-value");
    expect(result.response).toContain("[key redacted]");
  });
});

describe("provider-specific model discovery and diagnostics", () => {
  it.each([
    {
      provider: "anthropic",
      list: "/v1/models?limit=200",
      chat: "/v1/messages",
      headers: {
        "x-api-key": "fixture-key",
        "anthropic-version": "2023-06-01",
      },
      models: { data: [{ id: "test-model" }] },
      reply: {
        content: [
          { type: "thinking", thinking: "internal" },
          { type: "text", text: "OK" },
        ],
      },
    },
    {
      provider: "gemini",
      list: "/v1/models?pageSize=100",
      chat: "/v1/models/test-model:generateContent",
      headers: { "x-goog-api-key": "fixture-key" },
      models: {
        models: [
          {
            name: "models/test-model",
            supportedGenerationMethods: ["generateContent"],
          },
          {
            name: "models/embed-model",
            supportedGenerationMethods: ["embedContent"],
          },
        ],
      },
      reply: {
        candidates: [
          {
            content: {
              parts: [{ thought: true, text: "internal" }, { text: "OK" }],
            },
          },
        ],
      },
    },
    {
      provider: "cohere",
      list: "/v1/models?endpoint=chat&page_size=100",
      chat: "/v2/chat",
      headers: { authorization: "Bearer fixture-key" },
      models: { models: [{ name: "test-model" }] },
      reply: { message: { content: [{ type: "text", text: "OK" }] } },
    },
    {
      provider: "azure",
      list: "/v1/models",
      chat: "/v1/chat/completions",
      headers: { "api-key": "fixture-key" },
      models: { data: [{ id: "test-model" }] },
      reply: { choices: [{ message: { content: "OK" } }] },
    },
  ])(
    "handles the $provider wire format using its own credentials",
    async (spec) => {
      const calls: string[] = [];
      const url = await fixture(async (request, response) => {
        let body = "";
        for await (const chunk of request) body += chunk;
        calls.push(request.url!);
        expect(request.headers).toMatchObject(spec.headers);
        expect(body).not.toContain("fixture-key");
        if (request.method === "POST")
          expect(body).toContain("connection test with no personal data");
        response.setHeader("Content-Type", "application/json");
        response.end(
          JSON.stringify(request.method === "GET" ? spec.models : spec.reply),
        );
      });
      const settings = await manager();
      const saved = await settings.save({
        provider: spec.provider,
        baseUrl: spec.provider === "cohere" ? new URL(url).origin : url,
        model: "test-model",
        apiKey: "fixture-key",
      });
      expect(saved.configured).toBe(true);
      expect(await settings.models()).toEqual({ models: ["test-model"] });
      await expect(settings.test()).resolves.toMatchObject({
        ok: true,
        response: "OK",
      });
      expect(calls).toEqual([spec.list, spec.chat]);
    },
  );

  it("keeps an encrypted key scoped to its original provider when the URL is shared", async () => {
    const settings = await manager();
    const baseUrl = "https://provider.example/v1";
    await settings.save({
      provider: "anthropic",
      baseUrl,
      model: "claude",
      apiKey: "old-key",
    });
    await settings.save({ provider: "compatible", baseUrl, model: "chat" });
    expect((await settings.environment()).AI_API_KEY).toBe("");
    await settings.save({ provider: "anthropic", baseUrl, model: "claude" });
    expect((await settings.environment()).AI_API_KEY).toBe("old-key");
  });
});
