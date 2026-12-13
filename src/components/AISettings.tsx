"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  FlaskConical,
  KeyRound,
  List,
  LoaderCircle,
  Save,
  ShieldCheck,
  Sparkles,
  X,
  Cpu,
  Cloud,
  Network,
  ScanText,
} from "lucide-react";
import {
  isAPIProvider,
  type AIConnectionResult,
  type AIProvider,
  type APIProvider,
  type NativeAISettings,
  type PublicAISettings,
} from "@/lib/ai-settings-types";
import { aiSettingsDirty, normalizedAIUrl } from "@/lib/ai-settings-draft";
import { providerPresets as presets } from "../../desktop/ai-providers.cjs";

function nativeAI(): NativeAISettings | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { atelierDesktop?: { ai?: NativeAISettings } })
    .atelierDesktop?.ai;
}

const apiProviders = (Object.keys(presets) as AIProvider[]).filter(
  isAPIProvider,
);
const providerChoices = [
  {
    value: "ollama",
    title: "Local model",
    description: "Use an installed Ollama model on this PC.",
    icon: Cpu,
  },
  {
    value: "api",
    title: "API model",
    description: "Connect a hosted model or a custom API endpoint.",
    icon: Cloud,
  },
] as const;

export default function AISettings({
  onClose,
  onSaved,
  initialMode,
}: {
  onClose: () => void;
  onSaved?: (settings: PublicAISettings) => void;
  initialMode?: "local" | "api";
}) {
  const [settings, setSettings] = useState<PublicAISettings | null>(null);
  const [provider, setProvider] = useState<AIProvider>("openai");
  const [baseUrl, setBaseUrl] = useState<string>(presets.openai.baseUrl);
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [clearKey, setClearKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"save" | "test" | "models" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<AIConnectionResult | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const lastApiProvider = useRef<APIProvider>("openai");
  const drafts = useRef<
    Partial<
      Record<AIProvider, { baseUrl: string; model: string; models: string[] }>
    >
  >({});
  useEffect(() => {
    if (busy !== "test") return;
    const started = Date.now();
    setElapsed(0);
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    let active = true;
    const native = nativeAI();
    if (!native) {
      setError(
        "Provider settings are available in the Windows application. Local evidence analysis remains available.",
      );
      setLoading(false);
      return;
    }
    void native
      .get()
      .then((value) => {
        if (!active) return;
        setSettings(value);
        const actual = value.provider === "local" ? "ollama" : value.provider;
        const chosen =
          initialMode === "local"
            ? "ollama"
            : initialMode === "api"
              ? isAPIProvider(actual)
                ? actual
                : "openai"
              : actual;
        setProvider(chosen);
        if (isAPIProvider(chosen)) lastApiProvider.current = chosen;
        setBaseUrl(
          chosen === value.provider ? value.baseUrl : presets[chosen].baseUrl,
        );
        setModel(chosen === value.provider ? value.model : "");
      })
      .catch((value) => {
        if (active)
          setError(
            value instanceof Error
              ? value.message
              : "Could not read AI settings.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialMode]);

  const draft = {
    provider,
    baseUrl,
    model,
    apiKey,
    clearKey,
  };
  const dirty = aiSettingsDirty(settings, draft);
  function chooseProvider(value: AIProvider) {
    if (value === provider) return;
    if (isAPIProvider(value)) lastApiProvider.current = value;
    drafts.current[provider] = { baseUrl, model, models };
    const draft =
      drafts.current[value] ??
      (settings?.provider === value
        ? { baseUrl: settings.baseUrl, model: settings.model, models: [] }
        : undefined);
    setProvider(value);
    setBaseUrl(draft?.baseUrl ?? presets[value].baseUrl);
    setModel(draft?.model ?? "");
    setApiKey("");
    setClearKey(false);
    setModels(draft?.models ?? []);
    setResult(null);
    setError("");
    setNotice("");
  }
  async function saveCurrent() {
    const native = nativeAI();
    if (!native) throw Error("Open AI settings in the Windows application.");
    if (!dirty && settings && settings.provider !== "local") return settings;
    const saved = await native.save(draft);
    setSettings(saved);
    setBaseUrl(saved.baseUrl);
    setModel(saved.model);
    setProvider(saved.provider);
    setApiKey("");
    setClearKey(false);
    onSaved?.(saved);
    return saved;
  }
  async function save() {
    setBusy("save");
    setError("");
    setNotice("");
    try {
      const saved = await saveCurrent();
      setNotice(
        saved.provider === "local"
          ? "Local evidence analysis selected. No external model will be used."
          : saved.configured
            ? "AI settings saved. Use Test connection to check the selected model."
            : "Settings saved. Add an API key or choose a model to finish configuration.",
      );
    } catch (value) {
      setError(
        value instanceof Error ? value.message : "Could not save AI settings.",
      );
    } finally {
      setBusy(null);
    }
  }
  async function loadModels() {
    setBusy("models");
    setError("");
    setResult(null);
    setNotice("");
    try {
      const response = await nativeAI()!.models(draft);
      setModels(response.models);
      setNotice(
        response.models.length
          ? provider === "ollama"
            ? `Found ${response.models.length} installed ${response.models.length === 1 ? "model" : "models"}. Choose one below, then test the connection.`
            : `Loaded ${response.models.length} model names. Choose a text/chat model below or enter its exact name.`
          : provider === "ollama"
            ? "Ollama is running but has no installed models. Install a model in Ollama, then load models again. Nothing was downloaded."
            : "The provider returned no model names. Enter a text/chat model name manually.",
      );
    } catch (value) {
      setError(
        value instanceof Error ? value.message : "Could not load model names.",
      );
    } finally {
      setBusy(null);
    }
  }
  async function test() {
    setBusy("test");
    setError("");
    setResult(null);
    setNotice("");
    try {
      setResult(await nativeAI()!.test(draft));
    } catch (value) {
      setError(
        value instanceof Error
          ? value.message
          : "The connection could not be tested.",
      );
    } finally {
      setBusy(null);
    }
  }

  const mode = provider === "ollama" ? "local" : "api";
  const savedForEndpoint =
    settings?.hasKey &&
    settings.provider === provider &&
    settings.baseUrl === normalizedAIUrl(baseUrl, provider);
  const unreadableKey = savedForEndpoint && settings?.keyUnreadable;
  return (
    <div className="modal-backdrop">
      <section
        className="modal ai-settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-settings-title"
        style={{ width: 650 }}
      >
        <header className="modal-heading">
          <div>
            <h2 id="ai-settings-title">AI provider settings</h2>
            <p>Choose a local model or an API model.</p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close AI settings"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </header>
        {loading ? (
          <div className="empty-message">
            <LoaderCircle className="spin" size={18} />
            Reading settings…
          </div>
        ) : (
          <>
            <fieldset
              className="ai-provider-choices"
              aria-label="AI model mode"
            >
              <legend>Where should assistance run?</legend>
              {providerChoices.map(
                ({ value, title, description, icon: Icon }) => {
                  const selected =
                    value === "ollama" ? mode === "local" : mode === "api";
                  return (
                    <button
                      type="button"
                      key={value}
                      className={`ai-provider-choice ${selected ? "selected" : ""}`}
                      aria-label={title}
                      aria-pressed={selected}
                      disabled={!!busy}
                      onClick={() => {
                        if (selected) return;
                        chooseProvider(
                          value === "api" ? lastApiProvider.current : "ollama",
                        );
                      }}
                    >
                      <Icon size={19} />
                      <span>
                        <strong>{title}</strong>
                        <small>{description}</small>
                      </span>
                      {selected && <Check size={14} />}
                    </button>
                  );
                },
              )}
            </fieldset>
            {mode === "api" && (
              <label className="control-label">
                API provider
                <select
                  aria-label="AI provider"
                  value={provider}
                  disabled={!!busy}
                  onChange={(e) => chooseProvider(e.target.value as AIProvider)}
                >
                  {apiProviders.map((value) => (
                    <option key={value} value={value}>
                      {presets[value].label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {mode === "local" && (
              <div className="ai-local-guidance">
                <Cpu size={17} />
                <p>
                  Open Ollama and choose an installed model. Your local model
                  runs on this PC without an API key.
                </p>
              </div>
            )}
            <label className="control-label">
              Base URL
              <input
                className="text-input"
                aria-label="Provider base URL"
                value={baseUrl}
                maxLength={2048}
                spellCheck={false}
                autoComplete="off"
                disabled={!!busy}
                placeholder={
                  provider === "azure"
                    ? "https://YOUR-RESOURCE.openai.azure.com/openai/v1"
                    : presets[provider].baseUrl ||
                      "https://your-provider.example/v1"
                }
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setModels([]);
                  setResult(null);
                }}
              />
            </label>
            <div className="ai-model-input-row">
              <label className="control-label">
                Model
                <input
                  className="text-input"
                  aria-label="AI model"
                  list="ai-models"
                  value={model}
                  maxLength={200}
                  spellCheck={false}
                  autoComplete="off"
                  disabled={!!busy}
                  placeholder={
                    provider === "azure"
                      ? "Enter your Azure deployment name"
                      : "Choose or enter a model name"
                  }
                  onChange={(e) => {
                    setModel(e.target.value);
                    setResult(null);
                  }}
                />
                <datalist id="ai-models">
                  {models.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <button
                type="button"
                className="subtle-button"
                aria-label="Load models"
                disabled={!!busy || !nativeAI()}
                onClick={() => void loadModels()}
              >
                {busy === "models" ? (
                  <LoaderCircle size={14} className="spin" />
                ) : (
                  <List size={14} />
                )}{" "}
                {mode === "local" ? "Load installed models" : "Load models"}
              </button>
            </div>
            {models.length > 0 && (
              <div className="ai-model-choices" aria-label="Available models">
                {models.map((name) => (
                  <button
                    type="button"
                    key={name}
                    className={model === name ? "selected" : ""}
                    aria-pressed={model === name}
                    disabled={!!busy}
                    onClick={() => {
                      setModel(name);
                      setResult(null);
                    }}
                  >
                    {model === name && <Check size={12} />} {name}
                  </button>
                ))}
              </div>
            )}
            <details className="ai-credentials" open={mode === "api"}>
              <summary>
                {mode === "local"
                  ? "Optional credentials for a protected Ollama server"
                  : "API credentials"}
              </summary>
              <label className="control-label">
                API key{mode === "local" ? " (usually optional)" : ""}
                <input
                  className="text-input"
                  aria-label="API key"
                  type="password"
                  value={apiKey}
                  maxLength={8192}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={!!busy || clearKey}
                  placeholder={
                    unreadableKey
                      ? "Re-enter the saved API key"
                      : savedForEndpoint
                        ? "Saved securely — leave blank to keep"
                        : "Paste the provider key here"
                  }
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    setResult(null);
                    setError("");
                  }}
                />
              </label>
              {savedForEndpoint && (
                <label className="provider-optin">
                  <input
                    type="checkbox"
                    checked={clearKey}
                    disabled={!!busy}
                    onChange={(e) => {
                      setClearKey(e.target.checked);
                      if (e.target.checked) setApiKey("");
                      setResult(null);
                    }}
                  />
                  <span>Remove saved API key when saving</span>
                </label>
              )}
              {unreadableKey && !apiKey && !clearKey && (
                <p role="status">
                  Windows could not unlock this key. Enter it again or remove
                  it.
                </p>
              )}
              <div className="source-notice">
                <KeyRound size={15} />
                <p>
                  Your key is protected by Windows and is not included in resume
                  exports or reused for another endpoint.
                </p>
              </div>
            </details>
            {error && (
              <div className="alert error" role="alert">
                {error}
              </div>
            )}
            {busy === "test" && mode === "local" && (
              <div className="ai-test-progress" role="status">
                <LoaderCircle className="spin" size={17} />
                <div>
                  <strong>Waiting for your local model… {elapsed}s</strong>
                  <p>
                    The first request can take longer while Ollama loads the
                    model. The connection test waits up to 90 seconds.
                  </p>
                </div>
              </div>
            )}
            {notice && (
              <div className="help-card" role="status">
                <Check size={15} />
                <p>{notice}</p>
              </div>
            )}
            {result && (
              <div className="help-card ai-connection-success" role="status">
                <Check size={17} />
                <div>
                  <strong>Connection succeeded</strong>
                  <p>{result.message}</p>
                  {result.model && (
                    <p>
                      Model: {result.model}
                      {result.latencyMs !== undefined
                        ? ` · ${result.latencyMs} ms`
                        : ""}
                    </p>
                  )}
                  {result.response && (
                    <p>Model response: “{result.response}”</p>
                  )}
                </div>
              </div>
            )}
            <div className="import-privacy">
              <ShieldCheck size={16} />
              <p>
                Testing sends a short neutral prompt without your resume or job
                description. Click Save settings to use this configuration for
                resume analysis.
              </p>
            </div>
            <footer className="modal-footer">
              <button
                type="button"
                className="subtle-button"
                disabled={!!busy || !model.trim() || !nativeAI()}
                onClick={() => void test()}
              >
                {busy === "test" ? (
                  <LoaderCircle size={15} className="spin" />
                ) : (
                  <FlaskConical size={15} />
                )}
                Test connection
              </button>
              {dirty && (
                <button
                  type="button"
                  className="primary-button"
                  disabled={!!busy || !nativeAI()}
                  onClick={() => void save()}
                >
                  {busy === "save" ? (
                    <LoaderCircle size={15} className="spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  Save settings
                </button>
              )}
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
