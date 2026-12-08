import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { z } from "zod";
import {
  githubCandidates,
  githubUsername,
  hasProjectTechnology,
  projectRelevance,
  projectTechnologies,
  rankGithubProjects,
  type GithubCatalog,
  type GithubProject,
} from "./github-projects";

const run = promisify(execFile);

export function githubMcpProblem(provider?: string, base?: string) {
  const endpoint = base ? URL.parse(base) : null;
  if (
    provider !== "ollama" ||
    !endpoint ||
    !["http:", "https:"].includes(endpoint.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
  )
    return "GitHub MCP requires Ollama running on this PC. Select Local model and use a loopback server URL in AI settings.";
  if (
    process.env.ATELIER_DESKTOP !== "1" &&
    process.env.GITHUB_MCP_ENABLED !== "1"
  )
    return "Set GITHUB_MCP_ENABLED=1 on your local Atelier CV server and restart it to use GitHub MCP.";
}
const catalogs = new Map<string, { until: number; value: GithubCatalog }>();
const repositoryList = z.object({
  total_count: z.number(),
  incomplete_results: z.boolean().optional(),
  items: z.array(
    z.object({
      name: z.string().regex(/^[\w.-]{1,100}$/),
      full_name: z.string(),
      description: z.string().nullish(),
      language: z.string().nullish(),
      topics: z.array(z.string()).optional(),
      disabled: z.boolean().optional(),
      archived: z.boolean().optional(),
      fork: z.boolean().optional(),
      private: z.boolean().optional(),
      visibility: z.string().optional(),
    }),
  ),
});
const files = z.array(
  z.object({
    name: z.string(),
    type: z.string(),
    size: z.number().optional(),
  }),
);
const manifests =
  /^(?:package\.json|composer\.json|pyproject\.toml|requirements\.txt|go\.mod|cargo\.toml|gemfile|pom\.xml|build\.gradle(?:\.kts)?|[\w.-]+\.csproj)$/i;
const technologyFiles: Record<string, string> = {
  dockerfile: "Docker",
  "docker-compose.yml": "Docker",
  "docker-compose.yaml": "Docker",
  "compose.yml": "Docker",
  "compose.yaml": "Docker",
  "tsconfig.json": "TypeScript",
  "androidmanifest.xml": "Android",
};

async function githubToken(signal: AbortSignal) {
  const configured = process.env.GITHUB_PERSONAL_ACCESS_TOKEN?.trim();
  if (configured) return configured;
  try {
    const { stdout } = await run(
      "gh",
      ["auth", "token", "--hostname", "github.com"],
      {
        windowsHide: true,
        timeout: 5000,
        signal,
      },
    );
    if (stdout.trim()) return stdout.trim();
  } catch {
    signal.throwIfAborted();
  }
  throw Error(
    "Sign in with GitHub CLI (gh auth login) or set GITHUB_PERSONAL_ACCESS_TOKEN on this PC.",
  );
}

function serverExecutable() {
  const configured = process.env.GITHUB_MCP_SERVER_PATH?.trim();
  if (configured) return configured;
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const installed = join(
      process.env.LOCALAPPDATA,
      "Programs",
      "GitHub MCP Server",
      "github-mcp-server.exe",
    );
    if (existsSync(installed)) return installed;
  }
  return "github-mcp-server";
}

function manifestEvidence(path: string, text: string, job: string) {
  let dependencies: string[];
  if (/\.json$/i.test(path)) {
    const data = JSON.parse(text);
    dependencies = Object.keys({
      ...data?.dependencies,
      ...data?.devDependencies,
      ...data?.require,
      ...data?.["require-dev"],
    })
      .filter((name) => /^[\w@./-]{1,100}$/.test(name))
      .map((name) =>
        path === "package.json" && name === "next" ? "next (Next.js)" : name,
      );
  } else {
    dependencies = projectTechnologies(text);
  }
  return dependencies.length
    ? `${path} dependencies: ${dependencies
        .sort((a, b) => projectRelevance(b, job) - projectRelevance(a, job))
        .join(", ")
        .slice(0, 600)}`
    : "";
}

export async function loadMcpGithubProjects(
  job: string,
  signal: AbortSignal,
): Promise<GithubCatalog> {
  const token = await githubToken(signal);
  signal.throwIfAborted();
  const cacheKey = createHash("sha256")
    .update(token)
    .update("\0")
    .update(job)
    .digest("hex");
  const cached = catalogs.get(cacheKey);
  if (cached && cached.until > Date.now()) return structuredClone(cached.value);

  const client = new Client({ name: "Atelier CV", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: serverExecutable(),
    args: [
      "stdio",
      "--read-only",
      "--tools=get_me,search_repositories,get_file_contents",
    ],
    env: { GITHUB_PERSONAL_ACCESS_TOKEN: token },
    stderr: "ignore",
  });
  async function call(
    name: "get_me" | "search_repositories" | "get_file_contents",
    args: Record<string, unknown>,
  ) {
    signal.throwIfAborted();
    const result = await client.callTool(
      { name, arguments: args },
      { signal, timeout: 15000 },
    );
    if (result.isError)
      throw Error("GitHub MCP could not read the requested data.");
    return result;
  }
  function json(result: Awaited<ReturnType<typeof call>>): unknown {
    if (result.structuredContent != null) return result.structuredContent;
    const block = result.content.find((item) => item.type === "text");
    return JSON.parse(block?.text ?? "null");
  }

  let failure =
    "Could not start the local GitHub MCP server. Install github-mcp-server or check GITHUB_MCP_SERVER_PATH.";
  try {
    await client.connect(transport, { signal, timeout: 10000 });
    failure =
      "GitHub MCP could not verify your GitHub login. Check GitHub CLI sign-in or your access token.";
    const profile = z
      .object({ login: z.string() })
      .parse(json(await call("get_me", {})));
    const username = githubUsername(profile.login);

    failure =
      "GitHub MCP could not list your repositories. Check your GitHub connection and token permissions, then retry.";
    const repositories = new Map<
      string,
      z.infer<typeof repositoryList>["items"][number]
    >();
    let truncated = false;
    let reportedCount = 0;
    // Search is scoped to the verified owner. The job description stays in the app.
    for (let page = 1; page <= 3; page++) {
      const data = repositoryList.parse(
        json(
          await call("search_repositories", {
            query: `user:${username} fork:true`,
            page,
            perPage: 100,
            sort: "updated",
            order: "desc",
            minimal_output: false,
          }),
        ),
      );
      reportedCount = data.total_count;
      truncated ||= Boolean(data.incomplete_results);
      for (const repo of data.items) {
        const id = repo.full_name.toLowerCase();
        if (id === `${username}/${repo.name}`.toLowerCase())
          repositories.set(id, repo);
      }
      if (data.items.length < 100 || page * 100 >= reportedCount) break;
    }
    const candidates = githubCandidates([...repositories.values()], job);
    const warnings: string[] = [];
    const projects: GithubProject[] = [];
    for (let index = 0; index < candidates.length; index += 4) {
      const batch = await Promise.all(
        candidates.slice(index, index + 4).map(async (repo) => {
          const get = (path: string, fields?: string[]) =>
            call("get_file_contents", {
              owner: username,
              repo: repo.name,
              path,
              ...(fields ? { fields } : {}),
            });
          let readme = "";
          const manifest: string[] = [];
          try {
            const root = files.parse(
              json(await get("/", ["type", "name", "size"])),
            );
            const available = root.filter(
              (file) => file.type === "file" && (file.size ?? 0) <= 128_000,
            );
            const readmeFile = available.find((file) =>
              /^readme(?:\.(?:md|markdown|rst|txt|adoc))?$/i.test(file.name),
            );
            const dependencyFiles = available
              .filter((file) => manifests.test(file.name))
              .slice(0, 2);
            for (const { name } of available) {
              const technology =
                Object.hasOwn(technologyFiles, name.toLowerCase()) &&
                technologyFiles[name.toLowerCase()];
              if (technology) manifest.push(`${name} indicates ${technology}`);
            }
            const evidence = await Promise.allSettled(
              [...(readmeFile ? [readmeFile] : []), ...dependencyFiles].map(
                async ({ name }) => {
                  const file = await get(name);
                  const resource = file.content.find(
                    (item) => item.type === "resource",
                  )?.resource;
                  if (!resource || !("text" in resource))
                    throw Error("No text content.");
                  return name === readmeFile?.name
                    ? { readme: resource.text.slice(0, 6000) }
                    : { manifest: manifestEvidence(name, resource.text, job) };
                },
              ),
            );
            if (evidence.some((result) => result.status === "rejected"))
              warnings.push(
                `${repo.name}: some GitHub evidence could not be retrieved.`,
              );
            for (const result of evidence) {
              if (result.status !== "fulfilled") continue;
              if (result.value.readme) readme = result.value.readme;
              if (result.value.manifest) manifest.push(result.value.manifest);
            }
          } catch {
            warnings.push(
              `${repo.name}: repository files could not be read. Using available metadata.`,
            );
          }
          return {
            id: `${username}/${repo.name}`,
            name: repo.name,
            url: `https://github.com/${username}/${encodeURIComponent(repo.name)}`,
            description: (repo.description ?? "").slice(0, 2000),
            languages: repo.language ? [repo.language] : [],
            topics: repo.topics?.slice(0, 30) ?? [],
            readme,
            manifest: manifest.join("\n"),
            fork: Boolean(repo.fork),
            private: Boolean(
              repo.private ||
              repo.visibility === "private" ||
              repo.visibility === "internal",
            ),
          };
        }),
      );
      signal.throwIfAborted();
      projects.push(...batch);
    }
    const requireTechnology = hasProjectTechnology(job);
    const value = {
      username,
      projects: rankGithubProjects(projects, job)
        .filter(({ score }) => !requireTechnology || score >= 10)
        .map(({ project }) => project),
      warnings,
      repositoryCount: repositories.size,
      truncated: truncated || reportedCount > repositories.size,
      inspected: candidates.length,
    };
    if (catalogs.size >= 10) catalogs.delete(catalogs.keys().next().value!);
    catalogs.set(cacheKey, { until: Date.now() + 300000, value });
    return structuredClone(value);
  } catch {
    signal.throwIfAborted();
    // MCP failures can contain upstream response bodies. Only return actionable, app-owned messages.
    throw Error(failure);
  } finally {
    await client.close().catch(() => {});
  }
}
