import { providerPresets } from "../../desktop/ai-providers.cjs";

export type AIProvider = keyof typeof providerPresets;
export type APIProvider = Exclude<AIProvider, "ollama" | "local">;

export function isAPIProvider(provider?: AIProvider): provider is APIProvider {
  return (
    provider !== undefined && provider !== "local" && provider !== "ollama"
  );
}
export type PublicAISettings = {
  provider: AIProvider;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  keyUnreadable?: boolean;
  configured: boolean;
  keyStorage: "windows-protected" | "unavailable";
  updatedAt?: string;
};
export type AISettingsInput = {
  provider: AIProvider;
  baseUrl: string;
  model: string;
  apiKey?: string;
  clearKey?: boolean;
};
export type AIConnectionResult = {
  ok: boolean;
  kind: "local" | "provider";
  message: string;
  model?: string;
  latencyMs?: number;
  response?: string;
};
export type NativeAISettings = {
  get: () => Promise<PublicAISettings>;
  save: (input: AISettingsInput) => Promise<PublicAISettings>;
  test: (input?: AISettingsInput) => Promise<AIConnectionResult>;
  models: (input?: AISettingsInput) => Promise<{ models: string[] }>;
};
