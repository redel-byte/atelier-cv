import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { parseSeed } from "../src/lib/seed";
import {
  applyChatDraft,
  editableFields,
  validateChatDraft,
  type ChatDraft,
} from "../src/lib/cv-chat";
import { allFields, findField } from "../src/lib/schema";
import { githubUsername, loadGithubProjects } from "../src/lib/github-projects";
import { POST } from "../src/app/api/ai/chat/route";
import { useEditor } from "../src/lib/store";

const seed = () =>
  parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
const repo = {
  id: "octocat/api-service",
  name: "api-service",
  url: "https://github.com/octocat/api-service",
  text: "REST service with Python, PostgreSQL and Docker. Includes automated integration tests.",
};
const sources = (doc = seed()) => [
  ...allFields(doc).map((f) => ({ id: f.id, text: f.text })),
  repo,
];
const draft = (): ChatDraft => ({
  reply:
    "I rewrote your profile and selected the API project for its backend relevance.",
  edits: [
    {
      fieldId: "section-summary-body",
      after:
        "Développement de services REST avec Python et PostgreSQL, conteneurisés avec Docker et vérifiés par des tests d’intégration.",
      reason:
        "Focus the profile on implementation evidence relevant to backend roles.",
      evidence: [
        {
          sourceId: repo.id,
          quote: "REST service with Python, PostgreSQL and Docker.",
        },
      ],
    },
  ],
  projects: [
    {
      repositoryId: repo.id,
      reason: "Matches the Python API and SQL requirements.",
      bullets: [
        "Service REST Python avec stockage PostgreSQL et conteneurisation Docker.",
        "Tests d’intégration automatisés pour vérifier le service.",
      ],
      evidence: [{ sourceId: repo.id, quote: repo.text }],
    },
  ],
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("conversational CV revisions", () => {
  it("allows substantial professional paraphrasing and selected project replacement in one undoable change", () => {
    const doc = seed();
    const next = applyChatDraft(doc, doc, draft(), sources(doc));
    expect(findField(next, "section-summary-body")?.text).toBe(
      draft().edits[0].after,
    );
    expect(
      next.sections.find((s) => s.type === "projects")?.entries,
    ).toHaveLength(1);
    expect(
      next.sections.find((s) => s.type === "projects")?.entries[0].title?.url,
    ).toBe(repo.url);
    expect(next.header).toEqual(doc.header);
    useEditor.getState().load(doc);
    useEditor
      .getState()
      .change("Apply conversational CV revision", (d) =>
        Object.assign(d, next),
      );
    useEditor.getState().undo();
    expect(useEditor.getState().document).toEqual(doc);
  });
  it("rejects stale reviews and protects private fields and hidden sections", () => {
    const doc = seed();
    const changed = structuredClone(doc);
    changed.header.headline.text = "Updated";
    expect(() => applyChatDraft(changed, doc, draft(), sources(doc))).toThrow(
      "changed after",
    );
    const invalid = draft();
    invalid.edits[0].fieldId = doc.header.name.id;
    expect(() => validateChatDraft(invalid, doc, sources(doc))).toThrow(
      "unavailable",
    );
    doc.sections.find((s) => s.type === "summary")!.visible = false;
    expect(() => validateChatDraft(draft(), doc, sources(doc))).toThrow(
      "unavailable",
    );
  });
  it("rejects fabricated citations, metrics, qualifications and cross-project evidence", () => {
    for (const [after, error] of [
      [
        "Improved throughput by 70%",
        "Keep contact details, lists and detailed project or work evidence out of the profile.",
      ],
      ["Senior Python expert", "unsupported"],
    ]) {
      const invalid = draft();
      invalid.edits[0].after = after;
      expect(() => validateChatDraft(invalid, seed(), sources())).toThrow(
        error,
      );
    }
    const invalid = draft();
    invalid.edits[0].evidence[0].quote = "Fabricated evidence";
    expect(() => validateChatDraft(invalid, seed(), sources())).toThrow(
      "could not be verified",
    );
    const other = draft();
    other.projects[0].evidence[0].sourceId = "section-summary-body";
    expect(() => validateChatDraft(other, seed(), sources())).toThrow(
      "own repository",
    );
  });
  it("preserves custom source while activating reviewed visual changes", () => {
    const doc = seed();
    doc.source = {
      enabled: true,
      autoCompile: true,
      baseFingerprint: "old",
      code: "custom source",
      updatedAt: "now",
    };
    const next = applyChatDraft(doc, doc, draft(), sources(doc));
    expect(next.source?.code).toBe("custom source");
    expect(next.source?.enabled).toBe(false);
    expect(doc.source.enabled).toBe(true);
  });
});

describe("GitHub evidence discovery", () => {
  it("keeps authenticated private repository links out of the applied CV", () => {
    const doc = seed();
    const next = applyChatDraft(doc, doc, draft(), [
      ...allFields(doc).map((field) => ({ id: field.id, text: field.text })),
      { ...repo, private: true },
    ]);
    const selected = next.sections.find(
      (section) => section.type === "projects" && section.visible,
    )!.entries[0];
    expect(selected.title?.text).toBe("api-service");
    expect(selected.title?.url).toBeUndefined();
  });

  it("accepts GitHub profiles but rejects arbitrary hosts and invalid usernames", () => {
    expect(githubUsername("https://github.com/octocat/")).toBe("octocat");
    expect(githubUsername("octocat")).toBe("octocat");
    for (const value of [
      "https://evil.example/octocat",
      "https://github.com.evil.example/x",
      "../api",
      "-invalid",
    ])
      expect(() => githubUsername(value)).toThrow();
  });
  it("discovers older repositories using pagination, ranks by job evidence and reads README/languages", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(url);
        if (url.includes("/users/"))
          return Response.json(
            new URL(url).searchParams.get("page") === "1"
              ? Array.from({ length: 100 }, (_, i) => ({
                  name: `unrelated-${i}`,
                  description: "portfolio",
                }))
              : [
                  {
                    name: "python-api",
                    description: "Python REST PostgreSQL",
                    language: "Python",
                  },
                ],
          );
        if (url.endsWith("/languages")) return Response.json({ Python: 100 });
        return Response.json({
          encoding: "base64",
          content: Buffer.from("REST API with PostgreSQL").toString("base64"),
        });
      }),
    );
    const catalog = await loadGithubProjects(
      "pagination-test",
      "Python PostgreSQL REST",
    );
    expect(catalog.repositoryCount).toBe(101);
    expect(catalog.projects[0].name).toBe("python-api");
    expect(catalog.projects[0].readme).toBe("REST API with PostgreSQL");
    expect(catalog.projects[0].languages).toEqual(["Python"]);
    expect(
      calls.every((url) => url.startsWith("https://api.github.com/")),
    ).toBe(true);
  });
  it("uses public JavaScript manifests to verify frameworks missing from the README", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("/users/")) {
        return Response.json([
          {
            name: "cv-studio",
            language: "TypeScript",
            description: "Resume editor",
          },
        ]);
      }
      if (url.endsWith("/languages")) return Response.json({ TypeScript: 100 });
      if (url.endsWith("/contents/package.json")) {
        return Response.json({
          encoding: "base64",
          content: Buffer.from(
            JSON.stringify({
              dependencies: { next: "1", react: "1" },
              devDependencies: { "@playwright/test": "1" },
            }),
          ).toString("base64"),
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetcher);
    const catalog = await loadGithubProjects(
      "js-manifest-test",
      "Build Next.js and React apps with Playwright and TypeScript.",
    );
    expect(catalog.projects[0].manifest).toContain("next (Next.js)");
    expect(catalog.projects[0].manifest).toContain("react");
    expect(catalog.projects[0].manifest).toContain("@playwright/test");
    expect(catalog.warnings).toEqual([]);
  });
});

describe("chat API", () => {
  const request = (payload: unknown, origin = "http://localhost:3000") =>
    new Request("http://localhost:3000/api/ai/chat", {
      method: "POST",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  it("rejects foreign origins and invalid input before contacting providers", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    expect((await POST(request({}, "https://other.example"))).status).toBe(403);
    expect((await POST(request({}))).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("uses the native Gemini API for a CV chat and parses only its answer", async () => {
    vi.stubEnv("AI_MODEL", "models/fixture-model");
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv(
      "AI_BASE_URL",
      "https://generativelanguage.googleapis.com/v1beta",
    );
    vi.stubEnv("AI_API_KEY", "gemini-fixture-key");
    const fetcher = vi.fn(async (url: URL, options: RequestInit) => {
      expect(url.pathname).toBe("/v1beta/models/fixture-model:generateContent");
      expect(options.headers).toMatchObject({
        "x-goog-api-key": "gemini-fixture-key",
      });
      expect(options.headers).not.toHaveProperty("Authorization");
      const input = JSON.parse(options.body as string);
      expect(input.systemInstruction.parts[0].text).toContain(
        "professional CV editor",
      );
      expect(input.contents[0].role).toBe("user");
      expect(input.generationConfig.responseMimeType).toBe("application/json");
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: "internal reasoning" },
                {
                  text: '{"reply":"Here is my review.","edits":[],"projects":[]}',
                },
              ],
            },
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetcher);
    const response = await POST(
      request({
        document: seed(),
        messages: [{ role: "user", content: "Review my resume" }],
      }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).draft.reply).toBe("Here is my review.");
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it.each([
    ["compatible", "http://localhost:11434/v1"],
    ["ollama", "https://ollama.example/v1"],
  ])(
    "blocks authenticated GitHub evidence with %s at %s",
    async (provider, url) => {
      vi.stubEnv("AI_MODEL", "configured-model");
      vi.stubEnv("AI_PROVIDER", provider);
      vi.stubEnv("AI_BASE_URL", url);
      vi.stubEnv("GITHUB_MCP_ENABLED", "1");
      const fetcher = vi.fn();
      vi.stubGlobal("fetch", fetcher);
      const response = await POST(
        request({
          document: seed(),
          githubMcp: true,
          messages: [{ role: "user", content: "Find projects for this job" }],
        }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toContain(
        "requires Ollama running on this PC",
      );
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
  it("sends redacted CV context, previous drafts and conversation to the selected provider and validates the returned rewrite", async () => {
    vi.stubEnv("AI_BASE_URL", "http://localhost:11434/v1");
    vi.stubEnv("AI_MODEL", "configured-model");
    const doc = seed();
    doc.header.name.text = "Private Candidate";
    doc.header.contacts[0].text = "private@example.com";
    const field = editableFields(doc)[0];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, options: RequestInit) => {
        const body = JSON.parse(options.body as string);
        expect(body.model).toBe("configured-model");
        expect(options.body).not.toContain("Private Candidate");
        expect(options.body).not.toContain("private@example.com");
        const context = JSON.parse(body.messages[1].content);
        expect(context.conversation.at(-1).content).toContain(
          "Make it concise",
        );
        expect(context.previousDraft.reply).toBeTruthy();
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  reply: "Here is a stronger introduction.",
                  edits: [
                    {
                      fieldId: field.id,
                      after:
                        "Profil professionnel révisé à partir des compétences documentées.",
                      reason: "More concise and focused.",
                      evidence: [
                        { sourceId: field.id, quote: field.text.slice(0, 30) },
                      ],
                    },
                  ],
                  projects: [],
                }),
              },
            },
          ],
        });
      }),
    );
    const response = await POST(
      request({
        document: doc,
        messages: [
          {
            role: "user",
            content:
              "Make it concise for Private Candidate at private@example.com",
          },
        ],
        previousDraft: draft(),
      }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).draft.edits).toHaveLength(1);
  });
  it("returns actionable errors when AI is unconfigured or its output is malformed", async () => {
    vi.stubEnv("AI_BASE_URL", "");
    vi.stubEnv("AI_MODEL", "");
    const payload = {
      document: seed(),
      messages: [{ role: "user", content: "Improve my CV" }],
    };
    expect((await (await POST(request(payload))).json()).error).toContain(
      "AI settings",
    );
    vi.stubEnv("AI_BASE_URL", "http://localhost:11434/v1");
    vi.stubEnv("AI_MODEL", "model");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ choices: [{ message: { content: "not JSON" } }] }),
      ),
    );
    expect((await (await POST(request(payload))).json()).error).toContain(
      "invalid draft",
    );
  });
  it("bounds long Groq chat turns even when configured through the OpenAI preset", async () => {
    vi.stubEnv("AI_BASE_URL", "https://api.groq.com/openai/v1");
    vi.stubEnv("AI_PROVIDER", "openai");
    vi.stubEnv("AI_MODEL", "qwen/qwen3.8-27b");
    const doc = seed();
    const fields = editableFields(doc);
    for (const { id } of fields) {
      findField(doc, id)!.text =
        "Supported original wording and detailed experience. ".repeat(110);
    }
    const passes = vi.fn(async (_url: unknown, options: RequestInit) => {
      const wire = JSON.parse(options.body as string);
      const input = JSON.parse(wire.messages[1].content);
      expect(wire.max_tokens).toBeLessThanOrEqual(2400);
      expect(wire.messages[1].content.length).toBeLessThan(14000);
      expect(input.conversation.at(-1).content).toBe(
        "Can I have more room on the page?",
      );
      expect(input.editableFields[0]).not.toHaveProperty("text");
      expect(
        input.sources.some(
          ({ id }: { id: string }) => id === input.editableFields[0].id,
        ),
      ).toBe(true);
      expect(wire.messages[0].content).toContain("Apply compact spacing");
      return Response.json({
        choices: [
          { message: { content: '{"reply":"Try Apply compact spacing."}' } },
        ],
      });
    });
    vi.stubGlobal("fetch", passes);
    const response = await POST(
      request({
        document: doc,
        jd: "Job responsibilities and skills. ".repeat(200),
        messages: [
          ...Array.from({ length: 12 }, () => ({
            role: "user",
            content: "Earlier career context. ".repeat(120),
          })),
          { role: "user", content: "Can I have more room on the page?" },
        ],
      }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).draft.reply).toContain("compact spacing");
    expect(passes).toHaveBeenCalledOnce();
  });
  it.each([true, false])(
    "retries a provider 413 once with a smaller request, success=%s",
    async (success) => {
      vi.stubEnv("AI_BASE_URL", "https://example.invalid/v1");
      vi.stubEnv("AI_PROVIDER", "compatible");
      vi.stubEnv("AI_MODEL", "fixture-model");
      const tooLarge = () => new Response(null, { status: 413 });
      const fetcher = vi.fn(async (_url: unknown, _options: RequestInit) =>
        tooLarge(),
      );
      fetcher
        .mockImplementationOnce(async () => tooLarge())
        .mockImplementationOnce(async () =>
          success
            ? Response.json({
                choices: [
                  {
                    message: {
                      content:
                        '{"reply":"Try reducing the space between entries."}',
                    },
                  },
                ],
              })
            : tooLarge(),
        );
      vi.stubGlobal("fetch", fetcher);
      const response = await POST(
        request({
          document: seed(),
          jd: "Relevant technical responsibilities. ".repeat(300),
          messages: [
            { role: "user", content: "How can I make more room in my CV?" },
          ],
        }),
      );
      expect(fetcher).toHaveBeenCalledTimes(2);
      const [first, second] = fetcher.mock.calls.map(([, init]) =>
        JSON.parse(init.body as string),
      );
      expect(second.max_tokens).toBeLessThan(first.max_tokens);
      expect(second.messages[1].content.length).toBeLessThan(
        first.messages[1].content.length,
      );
      expect(
        JSON.parse(second.messages[1].content).conversation.at(-1).content,
      ).toBe("How can I make more room in my CV?");
      expect(response.status).toBe(success ? 200 : 502);
      if (!success)
        expect((await response.json()).error).toContain("request limit");
    },
  );
});
