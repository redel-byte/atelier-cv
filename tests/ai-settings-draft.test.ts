import { describe, it, expect } from "vitest";
import { aiSettingsDirty } from "../src/lib/ai-settings-draft";
import type {
  PublicAISettings,
  AISettingsInput,
} from "../src/lib/ai-settings-types";
const saved: PublicAISettings = {
  provider: "ollama",
  baseUrl: "http://127.0.0.1:11434/v1",
  model: "qwen3:8b",
  hasKey: false,
  configured: true,
  keyStorage: "windows-protected",
};
const draft: AISettingsInput = {
  provider: "ollama",
  baseUrl: saved.baseUrl,
  model: saved.model,
  apiKey: "",
  clearKey: false,
};
describe("settings save visibility", () => {
  it("is clean until a persisted value changes and becomes clean after reverting", () => {
    expect(aiSettingsDirty(saved, draft)).toBe(false);
    expect(aiSettingsDirty(saved, { ...draft, model: "other" })).toBe(true);
    expect(
      aiSettingsDirty(saved, { ...draft, baseUrl: "http://another/v1" }),
    ).toBe(true);
    expect(aiSettingsDirty(saved, { ...draft, provider: "openai" })).toBe(true);
    expect(
      aiSettingsDirty(saved, {
        ...draft,
        model: " qwen3:8b ",
        baseUrl: "http://127.0.0.1:11434/",
      }),
    ).toBe(false);
    expect(aiSettingsDirty(saved, draft)).toBe(false);
  });
  it("never needs the saved secret to compare a blank key and tracks replacement or removal", () => {
    const api = {
      ...saved,
      provider: "openai" as const,
      baseUrl: "https://api.openai.com/v1",
      hasKey: true,
    };
    const form = { ...draft, provider: api.provider, baseUrl: api.baseUrl };
    expect(aiSettingsDirty(api, form)).toBe(false);
    expect(aiSettingsDirty(api, { ...form, apiKey: "new-secret" })).toBe(true);
    expect(aiSettingsDirty(api, { ...form, clearKey: true })).toBe(true);
    expect(aiSettingsDirty(null, form)).toBe(false);
  });
});
