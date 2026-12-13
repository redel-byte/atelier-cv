export type GithubProject = {
  id: string;
  name: string;
  url: string;
  description: string;
  languages: string[];
  topics: string[];
  readme: string;
  fork: boolean;
  private?: boolean;
  frameworks?: string[];
  manifest?: string;
};

const technologies = [
  "php",
  "laravel",
  "symfony",
  "wordpress",
  "mysql",
  "postgres(?:ql)?",
  "sqlite",
  "sql",
  "mongodb|mongoose",
  "redis",
  "supabase",
  "firebase",
  "dynamodb",
  "python",
  "django",
  "fastapi",
  "flask",
  "pandas",
  "numpy",
  "pytorch",
  "tensorflow",
  "scikit[- ]learn|sklearn",
  "langchain",
  "ollama",
  "pyspark|apache spark",
  "javascript",
  "typescript",
  "react(?:js|\\.js)?",
  "react[ -]native",
  "next(?:js|\\.js)",
  "node(?:js|\\.js)?",
  "express(?:js|\\.js)?",
  "nestjs|nest\\.js",
  "vue(?:js|\\.js)?",
  "nuxt(?:js|\\.js)?",
  "angular(?:js)?",
  "svelte(?:kit)?",
  "redux",
  "tailwind(?:css| css)?",
  "prisma",
  "vite",
  "graphql",
  "playwright",
  "jest",
  "vitest",
  "cypress",
  "docker",
  "kubernetes|k8s",
  "terraform",
  "ansible",
  "github[ -]actions",
  "aws|amazon web services",
  "azure",
  "gcp|google cloud",
  "java",
  "spring(?:[ -]boot)?",
  "kotlin",
  "android",
  "ruby",
  "rails",
  "swift",
  "swiftui",
  "flutter",
  "dart",
  "golang|go",
  "rust",
  "c\\+\\+",
  "c#|csharp",
  "\\.net|dotnet",
  "asp\\.net",
  "blazor",
  "elasticsearch",
  "kafka",
  "rabbitmq",
  "api|apis",
  "rest|restful",
  "grpc",
  "jwt",
].map((term) => new RegExp(`(?:^|[^a-z0-9])(${term})(?=$|[^a-z0-9])`, "i"));

export function hasProjectTechnology(text: string): boolean {
  return technologies.some((technology) => technology.test(text));
}

export function projectTechnologies(text: string): string[] {
  return technologies.flatMap((technology) => {
    const match = technology.exec(text);
    return match ? [match[1]] : [];
  });
}

export function matchingProjectTechnologies(
  text: string,
  job: string,
): string[] {
  return technologies.flatMap((technology) => {
    const match = technology.exec(job);
    return match && technology.test(text) ? [match[1]] : [];
  });
}

export function projectRelevance(text: string, job: string): number {
  const normalized = text.toLowerCase();
  const requested = job.toLowerCase();
  const has = (value: string, term: string) =>
    new RegExp(`(^|[^a-z0-9])${term}([^a-z0-9]|$)`, "i").test(value);
  let score = technologies.reduce(
    (sum, technology) =>
      sum +
      (technology.test(requested) && technology.test(normalized) ? 10 : 0),
    0,
  );
  // Blade is a discovery hint for PHP/Laravel; only dependency/README evidence establishes the framework.
  if (has(requested, "laravel") && has(normalized, "php")) score += 6;
  if (
    (has(requested, "laravel") || has(requested, "php")) &&
    has(normalized, "blade")
  )
    score += 8;
  return score;
}

export function manifestEvidence(name: string, text: string, job: string) {
  let dependencies: string[];
  if (/\.json$/i.test(name)) {
    const data = JSON.parse(text);
    dependencies = Object.keys({
      ...data?.dependencies,
      ...data?.devDependencies,
      ...data?.require,
      ...data?.["require-dev"],
    })
      .filter((dependency) => /^[\w@./-]{1,100}$/.test(dependency))
      .map((dependency) =>
        name === "package.json" && dependency === "next"
          ? "next (Next.js)"
          : dependency,
      );
  } else {
    dependencies = projectTechnologies(text);
  }
  return dependencies.length
    ? `${name} dependencies: ${dependencies
        .sort((a, b) => projectRelevance(b, job) - projectRelevance(a, job))
        .join(", ")
        .slice(0, 600)}`
    : "";
}

export function githubProjectText(project: GithubProject): string {
  return [
    `Repository: ${project.name}`,
    project.description,
    project.languages.length && `Languages: ${project.languages.join(", ")}`,
    project.frameworks?.length &&
      `Frameworks: ${project.frameworks.join(", ")}`,
    project.manifest ?? "",
    project.topics.length && `Topics: ${project.topics.join(", ")}`,
    project.readme,
  ]
    .filter(Boolean)
    .join("\n");
}

export function githubUsername(value: string): string {
  const input = value.trim();
  let username = input;
  if (/^https?:\/\//i.test(input)) {
    const url = new URL(input);
    if (url.hostname !== "github.com" || url.username || url.password)
      throw Error("Enter a GitHub username or github.com profile URL.");
    username = url.pathname.split("/").filter(Boolean)[0] ?? "";
  }
  if (!/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(username))
    throw Error("Enter a valid GitHub username or profile URL.");
  return username;
}

async function github(path: string, optional = false): Promise<unknown> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Atelier-CV",
    },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
    redirect: "error",
  });
  if (optional && response.status === 404) return null;
  if (!response.ok) {
    if (response.status === 403 || response.status === 429)
      throw Error(
        "GitHub's public API rate limit was reached. Try again after the limit resets.",
      );
    if (response.status === 404)
      throw Error("This GitHub account could not be found.");
    throw Error(
      `GitHub returned HTTP ${response.status}. Try loading projects again.`,
    );
  }
  return response.json();
}

export type GithubCatalog = {
  username: string;
  projects: GithubProject[];
  warnings: string[];
  repositoryCount: number;
  truncated: boolean;
  inspected?: number;
};

export type GithubMatch = Pick<
  GithubProject,
  "id" | "name" | "url" | "private"
> & {
  technologies: string[];
};

export function githubCandidates<T extends Record<string, unknown>>(
  repositories: T[],
  job: string,
) {
  const score = (repo: T) =>
    projectRelevance(
      [
        repo.name,
        repo.description,
        repo.language,
        ...(Array.isArray(repo.topics) ? repo.topics : []),
      ].join(" "),
      job,
    );
  return repositories
    .filter((repo) => !repo.disabled && !repo.archived)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 12);
}

export function rankGithubProjects(projects: GithubProject[], job: string) {
  return projects
    .map((project) => ({
      project,
      score: projectRelevance(githubProjectText(project), job),
    }))
    .sort((a, b) => b.score - a.score);
}

const catalogs = new Map<string, { until: number; value: GithubCatalog }>();
export async function loadGithubProjects(
  input: string,
  job: string,
): Promise<GithubCatalog> {
  const username = githubUsername(input);
  const cacheKey = `${username.toLowerCase()}:${job}`;
  const cached = catalogs.get(cacheKey);
  if (cached && cached.until > Date.now()) return structuredClone(cached.value);
  const repositories: Record<string, unknown>[] = [];
  let truncated = false;
  // Bounded pagination; report the cap rather than claiming the catalog is complete.
  for (let page = 1; page <= 3; page++) {
    const data = await github(
      `/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated&page=${page}`,
    );
    if (!Array.isArray(data))
      throw Error("GitHub returned an invalid repository list.");
    repositories.push(...data);
    if (data.length < 100) break;
    if (page === 3) truncated = true;
  }
  const candidates = githubCandidates(repositories, job);
  const warnings: string[] = [];
  const projects: GithubProject[] = [];
  // Small batches keep large accounts from flooding the API.
  for (let index = 0; index < candidates.length; index += 3) {
    const batch = await Promise.all(
      candidates.slice(index, index + 3).map(async (repo) => {
        const name = String(repo.name);
        const path = `/repos/${encodeURIComponent(username)}/${encodeURIComponent(name)}`;
        const details = await Promise.allSettled([
          github(`${path}/readme`, true),
          github(`${path}/languages`),
          /php|blade|laravel/i.test(
            `${repo.language} ${repo.name} ${repo.description}`,
          )
            ? github(`${path}/contents/composer.json`, true)
            : Promise.resolve(null),
          /javascript|typescript|react|next\.?js|node\.?js/i.test(
            `${repo.language} ${repo.name} ${repo.description}`,
          )
            ? github(`${path}/contents/package.json`, true)
            : Promise.resolve(null),
        ]);
        const readme =
          details[0].status === "fulfilled"
            ? (details[0].value as {
                content?: string;
                encoding?: string;
              } | null)
            : null;
        const languages =
          details[1].status === "fulfilled" ? details[1].value : null;
        const manifests: string[] = [];
        const frameworks: string[] = [];
        if (details[2].status === "fulfilled" && details[2].value) {
          try {
            const file = details[2].value as {
              encoding?: string;
              content?: string;
            };
            if (file.encoding === "base64" && file.content) {
              const composer = JSON.parse(
                Buffer.from(file.content, "base64").toString("utf8"),
              );
              const dependencies = Object.entries(composer.require ?? {})
                .filter(([, version]) => typeof version === "string")
                .slice(0, 30);
              manifests.push(
                `composer.json dependencies: ${dependencies.map(([name, version]) => `${name} ${version}`).join(", ")}`,
              );
              if (dependencies.some(([name]) => name === "laravel/framework"))
                frameworks.push("Laravel");
            }
          } catch {
            warnings.push(
              `${name}: composer.json could not be read; framework claims rely on other evidence.`,
            );
          }
        }
        if (details[3].status === "fulfilled" && details[3].value) {
          const file = details[3].value as {
            encoding?: string;
            content?: string;
          };
          if (
            file.encoding === "base64" &&
            file.content &&
            file.content.length <= 180_000
          ) {
            try {
              const dependencies = manifestEvidence(
                "package.json",
                Buffer.from(file.content, "base64").toString("utf8"),
                job,
              );
              if (dependencies) manifests.push(dependencies);
            } catch {
              warnings.push(
                `${name}: package.json could not be read; framework claims rely on other evidence.`,
              );
            }
          }
        }
        if (details.some((d) => d.status === "rejected"))
          warnings.push(
            `${name}: some GitHub evidence could not be retrieved; only available metadata is used.`,
          );
        return {
          id: `${username}/${name}`,
          name,
          url: `https://github.com/${username}/${encodeURIComponent(name)}`,
          description: String(repo.description ?? "").slice(0, 2000),
          languages:
            languages && typeof languages === "object"
              ? Object.keys(languages)
              : repo.language
                ? [String(repo.language)]
                : [],
          topics: Array.isArray(repo.topics)
            ? repo.topics.map(String).slice(0, 30)
            : [],
          readme:
            readme?.encoding === "base64" && readme.content
              ? Buffer.from(readme.content, "base64")
                  .toString("utf8")
                  .slice(0, 6000)
              : "",
          fork: Boolean(repo.fork),
          frameworks,
          manifest: manifests.join("\n"),
        };
      }),
    );
    projects.push(...batch);
  }
  const value = {
    username,
    projects: rankGithubProjects(projects, job).map(({ project }) => project),
    warnings,
    repositoryCount: repositories.length,
    truncated,
  };
  if (catalogs.size >= 10) catalogs.delete(catalogs.keys().next().value!);
  catalogs.set(cacheKey, { until: Date.now() + 300000, value });
  return structuredClone(value);
}
