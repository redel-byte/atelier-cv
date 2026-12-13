const providerPresets = /** @type {const} */ ({
  local: {
    label: "Local evidence analysis",
    baseUrl: "https://api.openai.com/v1",
    requiresKey: false,
  },
  ollama: {
    label: "Ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    requiresKey: false,
  },
  openai: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    requiresKey: true,
  },
  anthropic: {
    label: "Anthropic Claude",
    baseUrl: "https://api.anthropic.com/v1",
    requiresKey: true,
  },
  gemini: {
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    requiresKey: true,
  },
  cohere: {
    label: "Cohere",
    baseUrl: "https://api.cohere.com",
    requiresKey: true,
  },
  azure: { label: "Azure OpenAI", baseUrl: "", requiresKey: true },
  openrouter: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    requiresKey: true,
  },
  groq: {
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    requiresKey: true,
  },
  deepseek: {
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    requiresKey: true,
  },
  mistral: {
    label: "Mistral",
    baseUrl: "https://api.mistral.ai/v1",
    requiresKey: true,
  },
  xai: { label: "xAI", baseUrl: "https://api.x.ai/v1", requiresKey: true },
  together: {
    label: "Together AI",
    baseUrl: "https://api.together.xyz/v1",
    requiresKey: true,
  },
  fireworks: {
    label: "Fireworks AI",
    baseUrl: "https://api.fireworks.ai/inference/v1",
    requiresKey: true,
  },
  compatible: {
    label: "Custom OpenAI-compatible API",
    baseUrl: "",
    requiresKey: false,
  },
});

/** @typedef {{ base: string, provider?: string, key?: string }} Connection */
/** @typedef {{ role: string, content: string }} Message */

/** @param {string} base */
function providerUrl(base) {
  const url = new URL(base);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash ||
    url.search
  ) {
    throw Error(
      "Use an HTTP or HTTPS provider base URL without embedded credentials, a query or a fragment.",
    );
  }
  return url;
}

/** @param {Connection} connection @returns {Record<string, string>} */
function providerHeaders({ provider, key }) {
  if (provider === "anthropic")
    return {
      "anthropic-version": "2023-06-01",
      ...(key ? { "x-api-key": key } : {}),
    };
  if (!key) return {};
  if (provider === "gemini") return { "x-goog-api-key": key };
  if (provider === "azure") return { "api-key": key };
  return { Authorization: `Bearer ${key}` };
}

/** @param {Connection} connection */
function modelListRequest(connection) {
  const { base, provider } = connection;
  const url = providerUrl(base);
  const root = url.href.replace(/\/+$/, "");
  const path =
    provider === "cohere"
      ? "/v1/models?endpoint=chat&page_size=100"
      : provider === "gemini"
        ? "/models?pageSize=100"
        : provider === "anthropic"
          ? "/models?limit=200"
          : "/models";
  return { target: root + path, headers: providerHeaders(connection) };
}

/** @param {string | undefined} provider @param {any} envelope */
function modelNames(provider, envelope) {
  if (provider === "gemini") {
    if (!Array.isArray(envelope?.models)) return null;
    return envelope.models
      .filter((item) =>
        item?.supportedGenerationMethods?.includes?.("generateContent"),
      )
      .map((item) =>
        typeof item?.name === "string"
          ? item.name.replace(/^models\//, "")
          : null,
      );
  }
  if (provider === "cohere")
    return Array.isArray(envelope?.models)
      ? envelope.models.map((item) => item?.name)
      : null;
  return Array.isArray(envelope?.data)
    ? envelope.data.map((item) => item?.id)
    : null;
}

/**
 * @param {Connection & { model: string }} connection
 * @param {Message[]} messages
 * @param {{ maxTokens: number, temperature?: number, json?: boolean }} options
 */
function chatRequest(
  connection,
  messages,
  { maxTokens, temperature, json = false },
) {
  const { base, provider, model } = connection;
  const url = providerUrl(base);
  const root = url.href.replace(/\/+$/, "");
  const headers = {
    "Content-Type": "application/json",
    ...providerHeaders(connection),
  };
  const completionFormat = json
    ? { response_format: { type: "json_object" } }
    : {};
  const system = messages
    .filter(({ role }) => role === "system")
    .map(({ content }) => content)
    .join("\n\n");
  const turns = messages.filter(({ role }) => role !== "system");
  const request = (/** @type {string} */ path, /** @type {object} */ body) => ({
    target: new URL(root + path),
    headers,
    body: JSON.stringify(body),
  });
  switch (provider) {
    case "anthropic":
      return request("/messages", {
        model,
        max_tokens: maxTokens,
        messages: turns,
        ...(system ? { system } : {}),
      });
    case "gemini":
      return request(
        `/models/${encodeURIComponent(model.replace(/^models\//, ""))}:generateContent`,
        {
          ...(system
            ? { systemInstruction: { parts: [{ text: system }] } }
            : {}),
          contents: turns.map(({ role, content }) => ({
            role: role === "assistant" ? "model" : "user",
            parts: [{ text: content }],
          })),
          generationConfig: {
            maxOutputTokens: maxTokens,
            ...(json ? { responseMimeType: "application/json" } : {}),
          },
        },
      );
    case "cohere":
      return request("/v2/chat", {
        model,
        messages,
        stream: false,
        max_tokens: maxTokens,
        ...completionFormat,
      });
    default:
      return request("/chat/completions", {
        model,
        messages,
        ...completionFormat,
        ...(url.hostname === "api.openai.com" || provider === "azure"
          ? { max_completion_tokens: maxTokens }
          : { max_tokens: maxTokens, temperature }),
        ...(provider === "ollama" ? { reasoning_effort: "none" } : {}),
      });
  }
}

/** @param {string | undefined} provider @param {any} data */
function modelText(provider, data) {
  const content =
    provider === "anthropic"
      ? data?.content
      : provider === "gemini"
        ? data?.candidates?.[0]?.content?.parts
        : provider === "cohere"
          ? data?.message?.content
          : data?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (part) =>
        typeof part?.text === "string" &&
        (provider === "gemini" ? !part.thought : part.type === "text"),
    )
    .map((part) => part.text)
    .join("");
}

/** @param {number} status */
function providerHttpError(status) {
  if (status === 401)
    return "The provider rejected the API key. Check the key and try again.";
  if (status === 403)
    return "The provider denied access. Check the account and model permissions.";
  if (status === 404)
    return "The provider endpoint or model was not found. Check the base URL and model name.";
  if (status === 429)
    return "The provider rate limit or account quota was reached. Check the account and try again later.";
  if (status === 400)
    return "The provider rejected the request. Check the selected provider, base URL and model name.";
  return `The provider returned HTTP ${status}. Try again or check its service status.`;
}

module.exports = {
  providerPresets,
  providerUrl,
  modelListRequest,
  modelNames,
  chatRequest,
  modelText,
  providerHttpError,
};
