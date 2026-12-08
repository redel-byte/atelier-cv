import { rejectForeignOrigin } from "../../../lib/request-security";
import { z } from "zod";
import { ResumeDocumentSchema } from "../../../lib/schema";
import { analyzeJob, analyzeWithProvider } from "../../../lib/ai";
import {
  githubMcpProblem,
  loadMcpGithubProjects,
} from "../../../lib/github-mcp";
import { loadGithubProjects } from "../../../lib/github-projects";
import {
  suggestRepositoryProjects,
  type ProjectDiscovery,
} from "../../../lib/job-projects";

export const runtime = "nodejs";
const RequestSchema = z.object({
  document: ResumeDocumentSchema,
  jd: z.string().min(20).max(30000),
  useProvider: z.boolean().default(false),
  github: z.string().max(200).default(""),
  githubMcp: z.boolean().default(false),
});
export async function POST(request: Request) {
  const originError = rejectForeignOrigin(request);
  if (originError) return originError;
  try {
    if (Number(request.headers.get("content-length") ?? 0) > 2 * 1024 * 1024)
      return Response.json(
        { error: "Analysis request is too large." },
        { status: 413 },
      );
    if (!request.body)
      return Response.json(
        { error: "Provide a resume and job description." },
        { status: 400 },
      );
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 2 * 1024 * 1024) {
        await reader.cancel();
        return Response.json(
          { error: "Analysis request is too large." },
          { status: 413 },
        );
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return Response.json(
        { error: "Analysis request must be valid JSON." },
        { status: 400 },
      );
    }
    const parsed = RequestSchema.safeParse(payload);
    if (!parsed.success)
      return Response.json(
        {
          error:
            "Provide a valid resume and a job description between 20 and 30,000 characters.",
        },
        { status: 400 },
      );
    const { document, jd, useProvider, github, githubMcp } = parsed.data;
    const analyze = async () =>
      useProvider
        ? analyzeWithProvider(document, jd)
        : analyzeJob(document, jd);
    if (!githubMcp && !github.trim())
      return Response.json(await analyze(), {
        headers: { "Cache-Control": "no-store" },
      });

    const source = githubMcp ? "mcp" : "public";
    async function discover(): Promise<ProjectDiscovery> {
      try {
        const problem = githubMcp
          ? githubMcpProblem(process.env.AI_PROVIDER, process.env.AI_BASE_URL)
          : undefined;
        if (problem) throw Error(problem);
        const catalog = githubMcp
          ? await loadMcpGithubProjects(jd, request.signal)
          : await loadGithubProjects(github, jd);
        return {
          source,
          repositoryCount: catalog.repositoryCount,
          inspected: catalog.inspected ?? catalog.projects.length,
          truncated: catalog.truncated,
          suggestions: suggestRepositoryProjects(
            document,
            catalog.projects,
            jd,
          ),
          warnings: catalog.warnings,
        };
      } catch (error) {
        return {
          source,
          suggestions: [],
          warnings: [
            error instanceof Error
              ? error.message
              : "GitHub repository lookup failed.",
          ],
        };
      }
    }
    const [analysis, projects] = await Promise.all([
      analyze().catch(() => {
        const fallback = analyzeJob(document, jd);
        fallback.warnings.unshift(
          "The configured model could not finish. These suggestions use the available CV and repository evidence.",
        );
        return fallback;
      }),
      discover(),
    ]);
    return Response.json(
      { ...analysis, projects },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Analysis could not be completed. Your resume has not changed.",
      },
      { status: 502 },
    );
  }
}
