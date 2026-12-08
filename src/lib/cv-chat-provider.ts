import type { EvidenceSource } from "./cv-chat";
import { projectRelevance } from "./github-projects";
import { modelText, requestApiModel } from "./api-model";
import { providerUrl } from "../../desktop/ai-providers.cjs";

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
  const chosen = new Set<number>();
  let length = 0;
  for (const item of [
    ...lines.slice(0, 4),
    ...lines.slice(4).sort((a, b) => b.score - a.score),
  ]) {
    const line = item.line.slice(0, Math.min(limit - length, 700));
    if (!line.trim() || chosen.has(item.index) || length + line.length > limit)
      continue;
    chosen.add(item.index);
    length += line.length + 1;
    if (length >= limit - 100) break;
  }
  return lines
    .filter((item) => chosen.has(item.index))
    .map((item) => item.line.slice(0, 700))
    .join("\n")
    .slice(0, limit);
}

export function modelEvidence(
  sources: EvidenceSource[],
  job: string,
  local: boolean,
) {
  if (!local) return sources;
  const repos = sources
    .filter((source) => source.url)
    .slice(0, 4)
    .map((source) => ({
      ...source,
      text: compactEvidence(source.text, job, 1300),
    }));
  const cv = sources.filter(
    (source) => !source.url && !source.id.startsWith("user-"),
  );
  let remaining = 5500;
  const fields = [...cv]
    .sort(
      (a, b) => projectRelevance(b.text, job) - projectRelevance(a.text, job),
    )
    .flatMap((source) => {
      if (remaining < 100) return [];
      const text = source.text.slice(0, Math.min(600, remaining));
      remaining -= text.length;
      return [{ ...source, text }];
    });
  return [
    ...repos,
    ...fields,
    ...sources
      .filter((source) => source.id.startsWith("user-"))
      .slice(-3)
      .map((source) => ({ ...source, text: source.text.slice(0, 1500) })),
  ];
}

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
            options: { temperature: 0.1, num_ctx: 8192, num_predict: 2400 },
          }),
        },
      )
    : await requestApiModel(
        config,
        messages,
        { maxTokens: 6500, temperature: 0.2, json: true },
        deadline,
      );
  if (!response.ok) {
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
    throw Error(
      `The AI provider returned HTTP ${response.status}. Check AI settings and try again.`,
    );
  }
  const envelope = await response.json();
  const raw = config.local
    ? envelope.message?.content
    : modelText(config.provider, envelope);
  if (typeof raw !== "string" || !raw.trim())
    throw Error("The model returned no draft. Try another message or model.");
  return raw;
}
