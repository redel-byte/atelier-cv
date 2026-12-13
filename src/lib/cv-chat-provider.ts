import type { EvidenceSource } from "./cv-chat";
import { projectRelevance } from "./github-projects";
import { modelText, requestApiModel } from "./api-model";
import { providerHttpError, providerUrl } from "../../desktop/ai-providers.cjs";

/** Keep exact source excerpts while prioritizing relevant lines over README boilerplate. */
export function compactEvidence(
  text: string,
  job: string,
  limit: number,
): string {
  if (text.length <= limit) return text;
  const lines = text.split(/\r?\n/).map((line, index) => ({
    line,
    index,
    score: projectRelevance(line, job),
  }));
  const excerpts = new Map<number, string>();
  let available = limit;
  for (const item of [
    ...lines.slice(0, 4),
    ...lines.slice(4).sort((a, b) => b.score - a.score),
  ]) {
    if (excerpts.has(item.index)) continue;
    const line = item.line.slice(0, Math.min(available, 700));
    if (!line.trim()) continue;
    excerpts.set(item.index, line);
    available -= line.length + 1;
    if (available < 100) break;
  }
  return lines.flatMap((item) => excerpts.get(item.index) ?? []).join("\n");
}

const evidenceLimits = {
  local: {
    repositories: 4,
    repositoryLength: 1300,
    cvLength: 5500,
    fields: Infinity,
    fieldLength: 600,
    userMessages: 3,
    userLength: 1500,
  },
  compact: {
    repositories: 3,
    repositoryLength: 750,
    cvLength: 3200,
    fields: 18,
    fieldLength: 450,
    userMessages: 3,
    userLength: 600,
  },
  reduced: {
    repositories: 2,
    repositoryLength: 420,
    cvLength: 1500,
    fields: 10,
    fieldLength: 280,
    userMessages: 2,
    userLength: 350,
  },
} as const;

export type ChatContextSize = "full" | keyof typeof evidenceLimits;

export function modelEvidence(
  sources: EvidenceSource[],
  job: string,
  size: ChatContextSize,
) {
  if (size === "full") return sources;
  const limits = evidenceLimits[size];
  const repos = sources
    .filter((source) => source.url)
    .slice(0, limits.repositories)
    .map((source) => ({
      ...source,
      text: compactEvidence(source.text, job, limits.repositoryLength),
    }));
  const cv = sources.filter(
    (source) => !source.url && !source.id.startsWith("user-"),
  );
  let remaining: number = limits.cvLength;
  const fields = cv
    .sort(
      (a, b) => projectRelevance(b.text, job) - projectRelevance(a.text, job),
    )
    .slice(0, limits.fields)
    .flatMap((source) => {
      if (remaining < 100) return [];
      const text = source.text.slice(
        0,
        Math.min(limits.fieldLength, remaining),
      );
      remaining -= text.length;
      return [{ ...source, text }];
    });
  return [
    ...repos,
    ...fields,
    ...sources
      .filter((source) => source.id.startsWith("user-"))
      .slice(-limits.userMessages)
      .map((source) => ({
        ...source,
        text: source.text.slice(0, limits.userLength),
      })),
  ];
}

export class ChatRequestTooLargeError extends Error {}

export async function requestChatCompletion(
  config: {
    base: string;
    model: string;
    key?: string;
    local: boolean;
    provider?: string;
  },
  messages: { role: string; content: string }[],
  signal: AbortSignal,
  maxTokens = config.local ? 2400 : 6500,
): Promise<string> {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(180000)]);
  const response = config.local
    ? await fetch(
        providerUrl(
          `${config.base.replace(/\/v1\/?$/, "").replace(/\/$/, "")}/api/chat`,
        ),
        {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            ...(config.key ? { Authorization: `Bearer ${config.key}` } : {}),
          },
          signal: deadline,
          body: JSON.stringify({
            model: config.model,
            messages,
            stream: false,
            think: false,
            format: "json",
            options: {
              temperature: 0.1,
              num_ctx: 8192,
              num_predict: maxTokens,
            },
          }),
        },
      )
    : await requestApiModel(
        config,
        messages,
        { maxTokens, temperature: 0.2, json: true },
        deadline,
      );
  if (!response.ok) {
    if (response.status === 413) {
      await response.body?.cancel();
      throw new ChatRequestTooLargeError(
        "The model could not fit the CV chat within its request limit. Start a new chat with a shorter request, or choose a model with a higher limit in AI settings.",
      );
    }
    if (config.local && response.status === 500) {
      const details = await response.json().catch(() => null);
      if (
        typeof details?.error === "string" &&
        /out[- ]of[- ]memory|more system memory/i.test(details.error)
      )
        throw Error(
          "Ollama could not load the model with the available memory. Choose a smaller installed model in AI settings.",
        );
    }
    throw Error(providerHttpError(response.status));
  }
  const envelope = await response.json();
  const raw = config.local
    ? envelope.message?.content
    : modelText(config.provider, envelope);
  if (typeof raw !== "string" || !raw.trim())
    throw Error("The model returned no draft. Try another message or model.");
  return raw;
}
