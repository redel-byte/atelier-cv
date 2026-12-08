import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { POST } from "../src/app/api/ai/route";
import { loadMcpGithubProjects } from "../src/lib/github-mcp";
import {
  checkProjectSuggestion,
  updateSuggestedProject,
} from "../src/lib/job-projects";
import { parseSeed } from "../src/lib/seed";

vi.mock("../src/lib/github-mcp", async (load) => ({
  ...(await load<typeof import("../src/lib/github-mcp")>()),
  loadMcpGithubProjects: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("returns a French profile and verifiable Laravel project edits even if Ollama fails", async () => {
  vi.stubEnv("AI_PROVIDER", "ollama");
  vi.stubEnv("AI_BASE_URL", "http://127.0.0.1:11434/v1");
  vi.stubEnv("AI_MODEL", "fixture-model");
  vi.stubEnv("GITHUB_MCP_ENABLED", "1");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 500 })),
  );
  const doc = parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
  doc.header.headline.text = "Développeur web full stack";
  const summary = doc.sections.find((section) => section.type === "summary")!
    .entries[0].body!;
  summary.text =
    "Compétences clés : Laravel, PHP, Docker. Compétences clés : Laravel, PHP, Docker, Agile/Scrum.";
  doc.sections.find(
    (section) => section.type === "skills",
  )!.entries[0].body!.text = "PHP, Laravel, Docker";
  vi.mocked(loadMcpGithubProjects).mockResolvedValue({
    username: "candidate",
    warnings: [],
    repositoryCount: 8,
    inspected: 2,
    truncated: false,
    projects: [
      {
        id: "candidate/php-invoices",
        name: "php-invoices",
        url: "https://github.com/candidate/php-invoices",
        private: true,
        description: "Gestion des factures",
        languages: ["PHP"],
        topics: [],
        readme: "",
        manifest:
          "composer.json dependencies: laravel/framework\nDockerfile indicates Docker",
        fork: false,
      },
    ],
  });
  const jd =
    "Full Stack Developer\nWe are looking for Laravel php and Docker experience. Build accessible web interfaces and maintain reliable APIs. AWS is preferred.";
  const response = await POST(
    new Request("http://127.0.0.1:3000/api/ai", {
      method: "POST",
      body: JSON.stringify({
        document: doc,
        jd,
        githubMcp: true,
        useProvider: true,
      }),
    }),
  );
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(loadMcpGithubProjects).toHaveBeenCalledWith(
    jd,
    expect.any(AbortSignal),
  );
  const profile = result.proposals.find(
    (proposal: { axis?: string }) => proposal.axis === "profile",
  );
  expect(profile?.after).toBe(
    "Développeur web full stack, avec des compétences en Laravel, PHP et Docker.",
  );
  expect(profile?.after).not.toMatch(/Compétences clés|AWS|accessibilité/);
  expect(result.projects.suggestions[0]).toMatchObject({
    private: true,
    technologies: ["PHP", "Laravel", "Docker"],
    description: "Gestion des factures.",
  });
  const project = result.projects.suggestions[0];
  const current = structuredClone(doc);
  const entries = current.sections.find(
    (section) => section.type === "projects",
  )!.entries;
  const existingCount = entries.length;
  checkProjectSuggestion(current, doc, project);
  updateSuggestedProject(current, project);
  expect(entries).toHaveLength(existingCount + 1);
  expect(entries.at(-1)?.title?.url).toBeUndefined();
  expect(entries.at(-1)?.body?.text).toBe(project.description);
  expect(() => checkProjectSuggestion(current, doc, project)).toThrow(
    /changed after analysis/,
  );
});
