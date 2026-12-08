import type { AISettingsInput, PublicAISettings } from "./ai-settings-types";
export function normalizedAIUrl(value: string, provider: string) {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (provider === "ollama") {
    try {
      const url = new URL(trimmed);
      if (url.pathname === "" || url.pathname === "/") return `${trimmed}/v1`;
    } catch {}
  }
  return trimmed;
}
export function aiSettingsDirty(
  saved: PublicAISettings | null,
  draft: AISettingsInput,
) {
  if (!saved) return false;
  const legacy = saved.provider === "local";
  const provider = legacy ? "ollama" : saved.provider;
  const url = legacy ? "http://127.0.0.1:11434/v1" : saved.baseUrl;
  return (
    draft.provider !== provider ||
    normalizedAIUrl(draft.baseUrl, draft.provider) !==
      normalizedAIUrl(url, provider) ||
    draft.model.trim() !== (legacy ? "" : saved.model.trim()) ||
    !!draft.apiKey?.trim() ||
    !!(draft.clearKey && saved.hasKey)
  );
}
