const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  providerPresets,
  providerUrl,
  modelListRequest,
  modelNames,
  chatRequest,
  modelText,
  providerHttpError,
} = require("./ai-providers.cjs");

const DEFAULTS = {
  provider: "openai",
  baseUrl: providerPresets.openai.baseUrl,
  model: "",
};
const MAX_RESPONSE = 512 * 1024;

function baseUrl(value, provider) {
  if (typeof value !== "string" || value.length > 2048)
    throw Error("Enter a valid provider base URL.");
  const input = value.trim() || providerPresets[provider].baseUrl;
  if (!input || !URL.canParse(input))
    throw Error("Enter an HTTP or HTTPS provider base URL.");
  const url = providerUrl(input);
  url.pathname = url.pathname.replace(/\/+$/, "");
  if (provider === "ollama" && (!url.pathname || url.pathname === "/"))
    url.pathname = "/v1";
  return url.href.replace(/\/$/, "");
}

function inputSettings(input) {
  if (
    !input ||
    typeof input !== "object" ||
    !Object.hasOwn(providerPresets, input.provider)
  )
    throw Error("Choose a supported AI provider.");
  if (
    typeof input.model !== "string" ||
    input.model.length > 200 ||
    /[\r\n\x00]/.test(input.model)
  )
    throw Error("Enter a model name under 200 characters.");
  if (
    input.apiKey !== undefined &&
    (typeof input.apiKey !== "string" ||
      input.apiKey.length > 8192 ||
      /[\r\n\x00]/.test(input.apiKey.trim()))
  )
    throw Error("The API key has an invalid format.");
  if (input.clearKey !== undefined && typeof input.clearKey !== "boolean")
    throw Error("Invalid API key removal option.");
  const apiKey = (input.apiKey ?? "").trim();
  if (input.clearKey && apiKey)
    throw Error("Replace the API key or remove it, not both at once.");
  return {
    provider: input.provider,
    baseUrl: baseUrl(input.baseUrl, input.provider),
    model: input.model.trim(),
    apiKey,
    clearKey: !!input.clearKey,
  };
}

async function encryptionAvailable(safeStorage) {
  if (!safeStorage) return false;
  try {
    if (typeof safeStorage.isAsyncEncryptionAvailable === "function")
      return await safeStorage.isAsyncEncryptionAvailable();
    return !!safeStorage.isEncryptionAvailable?.();
  } catch {
    return false;
  }
}
async function encrypt(safeStorage, text) {
  if (!(await encryptionAvailable(safeStorage)))
    throw Error(
      "Windows protected key storage is unavailable. Your key was not saved.",
    );
  const data = safeStorage.encryptStringAsync
    ? await safeStorage.encryptStringAsync(text)
    : safeStorage.encryptString(text);
  return Buffer.from(data).toString("base64");
}
async function decrypt(safeStorage, encoded) {
  if (!(await encryptionAvailable(safeStorage)))
    throw Error(
      "Windows cannot unlock the saved API key. Re-enter the key in AI settings.",
    );
  try {
    const bytes = Buffer.from(encoded, "base64");
    if (safeStorage.decryptStringAsync) {
      const result = await safeStorage.decryptStringAsync(bytes);
      const text = typeof result === "string" ? result : result.result;
      if (typeof text !== "string") throw Error("Unavailable credential");
      return text;
    }
    return safeStorage.decryptString(bytes);
  } catch {
    throw Error(
      "The saved API key cannot be unlocked on this Windows account. Re-enter it in AI settings.",
    );
  }
}

async function responseJson(response) {
  if (!response.body) throw Error("The provider returned an empty response.");
  const reader = response.body.getReader();
  const parts = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_RESPONSE) {
      await reader.cancel();
      throw Error(
        "The provider response exceeded the connection-test size limit.",
      );
    }
    parts.push(Buffer.from(value));
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw Error("The provider did not return valid JSON.");
  }
}
function safeResponse(text, key) {
  let result = text;
  if (key) result = result.split(key).join("[key redacted]");
  return result
    .replace(/Bearer\s+\S+|sk-[a-zA-Z0-9_-]{8,}/g, "[key redacted]")
    .trim()
    .slice(0, 200);
}

/** Native-main-only settings: no renderer-readable plaintext credentials. */
function createAISettings({
  userData,
  safeStorage,
  fetch: fetcher = globalThis.fetch,
}) {
  const filename = path.join(path.resolve(userData), "ai-settings.json");
  let writeQueue = Promise.resolve();
  async function read() {
    try {
      const info = await fs.stat(filename);
      if (info.size > 64 * 1024) throw Error("oversized");
      const saved = JSON.parse(await fs.readFile(filename, "utf8"));
      if (
        saved.schemaVersion !== 1 ||
        !Object.hasOwn(providerPresets, saved.provider) ||
        typeof saved.model !== "string" ||
        saved.model.length > 200 ||
        typeof saved.encryptedKey !== "string"
      )
        throw Error("invalid");
      return { ...saved, baseUrl: baseUrl(saved.baseUrl, saved.provider) };
    } catch (error) {
      if (error.code === "ENOENT")
        return {
          schemaVersion: 1,
          ...DEFAULTS,
          encryptedKey: "",
          keyBaseUrl: "",
        };
      throw Error(
        "Saved AI settings could not be read. Restore or remove ai-settings.json from your application data folder.",
      );
    }
  }
  function keyProvider(settings) {
    if (settings.keyProvider !== undefined) return settings.keyProvider;
    if (settings.keyBaseUrl === settings.baseUrl) return settings.provider;
    return (
      Object.keys(providerPresets).find(
        (provider) =>
          provider !== "local" &&
          providerPresets[provider].baseUrl &&
          providerPresets[provider].baseUrl === settings.keyBaseUrl,
      ) ?? settings.provider
    );
  }
  const scopedKey = (settings, target = settings) =>
    !!settings.encryptedKey &&
    settings.keyBaseUrl === target.baseUrl &&
    keyProvider(settings) === target.provider;
  async function publicSettings(settings) {
    const protectedStorage = await encryptionAvailable(safeStorage);
    const hasKey = scopedKey(settings);
    const keyUnreadable =
      hasKey &&
      !(await decrypt(safeStorage, settings.encryptedKey).catch(() => ""));
    return {
      provider: settings.provider,
      baseUrl: settings.baseUrl,
      model: settings.model,
      hasKey,
      keyUnreadable,
      configured:
        settings.provider !== "local" &&
        !!settings.model &&
        !keyUnreadable &&
        (!providerPresets[settings.provider].requiresKey || hasKey),
      keyStorage: protectedStorage ? "windows-protected" : "unavailable",
      ...(settings.updatedAt ? { updatedAt: settings.updatedAt } : {}),
    };
  }
  async function settingsAndKey(input) {
    await writeQueue;
    const saved = await read();
    const settings = input === undefined ? saved : inputSettings(input);
    const key =
      settings.provider === "local" || settings.clearKey
        ? ""
        : settings.apiKey ||
          (scopedKey(saved, settings)
            ? await decrypt(safeStorage, saved.encryptedKey)
            : "");
    return { settings, key };
  }
  async function request(endpoint, options, timeout, provider) {
    try {
      const response = await fetcher(endpoint, {
        ...options,
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw Error(providerHttpError(response.status));
      }
      return await responseJson(response);
    } catch (error) {
      if (error?.name === "TimeoutError" || error?.name === "AbortError")
        throw Error(
          provider === "ollama"
            ? `Ollama did not answer within ${Math.round(timeout / 1000)} seconds. The model may still be loading. Keep Ollama open, try again or choose a smaller installed model.`
            : "The provider connection test timed out. Check the URL and whether the model service is running.",
        );
      if (
        error?.message?.startsWith("The provider") ||
        error?.message?.startsWith("Windows") ||
        error?.message?.startsWith("The saved")
      )
        throw error;
      throw Error(
        provider === "ollama"
          ? "Cannot reach Ollama. Open Ollama on this PC, then check the server URL and try Load models again."
          : "Could not reach the provider. Check the base URL, network and local model service.",
      );
    }
  }
  return {
    filename,
    async get() {
      await writeQueue;
      return publicSettings(await read());
    },
    async save(input) {
      const clean = inputSettings(input);
      const operation = writeQueue
        .catch(() => {})
        .then(async () => {
          const previous = await read();
          let encryptedKey = previous.encryptedKey,
            keyBaseUrl = previous.keyBaseUrl,
            savedKeyProvider = keyProvider(previous);
          if (clean.clearKey) {
            encryptedKey = "";
            keyBaseUrl = "";
            savedKeyProvider = "";
          }
          if (clean.apiKey) {
            encryptedKey = await encrypt(safeStorage, clean.apiKey);
            keyBaseUrl = clean.baseUrl;
            savedKeyProvider = clean.provider;
          } else if (!clean.clearKey && scopedKey(previous, clean)) {
            await decrypt(safeStorage, encryptedKey);
          }
          const saved = {
            schemaVersion: 1,
            provider: clean.provider,
            baseUrl: clean.baseUrl,
            model: clean.model,
            encryptedKey,
            keyBaseUrl,
            keyProvider: savedKeyProvider,
            updatedAt: new Date().toISOString(),
          };
          await fs.mkdir(path.dirname(filename), { recursive: true });
          const temporary = `${filename}.${crypto.randomUUID()}.tmp`;
          try {
            await fs.writeFile(temporary, JSON.stringify(saved, null, 2), {
              mode: 0o600,
            });
            await fs.rename(temporary, filename);
          } finally {
            await fs.rm(temporary, { force: true });
          }
          return publicSettings(saved);
        });
      writeQueue = operation.then(
        () => undefined,
        () => undefined,
      );
      return operation;
    },
    async environment() {
      const { settings, key } = await settingsAndKey();
      return settings.provider === "local"
        ? {
            AI_BASE_URL: "",
            AI_MODEL: "",
            AI_API_KEY: "",
            AI_PROVIDER: "local",
          }
        : {
            AI_BASE_URL: settings.baseUrl,
            AI_MODEL: settings.model,
            AI_API_KEY: key,
            AI_PROVIDER: settings.provider,
          };
    },
    async models(input) {
      const { settings, key } = await settingsAndKey(input);
      if (settings.provider === "local")
        throw Error("Local evidence analysis does not use a model list.");
      if (providerPresets[settings.provider].requiresKey && !key)
        throw Error("Add your API key before loading provider models.");
      const { target, headers } = modelListRequest({
        base: settings.baseUrl,
        provider: settings.provider,
        key,
      });
      const data = await request(
        target,
        { method: "GET", headers },
        8000,
        settings.provider,
      );
      const names = modelNames(settings.provider, data);
      if (!names)
        throw Error(
          "The provider did not return a recognized model list. Enter the model name manually.",
        );
      const models = [
        ...new Set(
          names.filter(
            (id) =>
              typeof id === "string" &&
              id.trim() &&
              id.length <= 200 &&
              (!key || !id.includes(key)) &&
              !/[\r\n\x00]/.test(id),
          ),
        ),
      ]
        .sort()
        .slice(0, 200);
      return { models };
    },
    async test(input) {
      const { settings, key } = await settingsAndKey(input);
      if (settings.provider === "local")
        return {
          ok: true,
          kind: "local",
          message:
            "Local evidence analysis is selected; there is no external model connection to test.",
        };
      if (!settings.model)
        throw Error("Choose a model before testing the connection.");
      if (providerPresets[settings.provider].requiresKey && !key)
        throw Error("Add your API key before testing the connection.");
      const started = Date.now();
      const { target, headers, body } = chatRequest(
        {
          base: settings.baseUrl,
          provider: settings.provider,
          key,
          model: settings.model,
        },
        [
          {
            role: "user",
            content:
              "Reply with exactly OK. This is a connection test with no personal data.",
          },
        ],
        {
          maxTokens:
            settings.provider === "ollama"
              ? 64
              : settings.provider === "gemini"
                ? 1024
                : 512,
        },
      );
      const data = await request(
        target.href,
        { method: "POST", headers, body },
        settings.provider === "ollama" ? 90000 : 15000,
        settings.provider,
      );
      const text = modelText(settings.provider, data);
      if (!text.trim())
        throw Error(
          "The provider returned no model response. Check the selected text/chat model.",
        );
      return {
        ok: true,
        kind: "provider",
        message:
          "Connection succeeded. The selected model returned a response.",
        model: settings.model,
        latencyMs: Date.now() - started,
        response: safeResponse(text, key),
      };
    },
  };
}

module.exports = { createAISettings };
