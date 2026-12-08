import { chatRequest, modelText } from "../../desktop/ai-providers.cjs";

export { modelText };

export async function requestApiModel(
  config: Parameters<typeof chatRequest>[0],
  messages: Parameters<typeof chatRequest>[1],
  options: Parameters<typeof chatRequest>[2],
  signal: AbortSignal,
) {
  const send = (settings: typeof options) => {
    const { target, headers, body } = chatRequest(config, messages, settings);
    return fetch(target, {
      method: "POST",
      headers,
      body,
      signal,
      redirect: "error",
    });
  };
  const response = await send(options);
  if (![400, 422].includes(response.status) || !options.json) return response;

  // Some compatible services reject optional generation settings on individual models.
  const failure = await response
    .clone()
    .json()
    .catch(() => null);
  const error = failure?.error;
  const message = typeof error === "string" ? error : error?.message;
  if (
    typeof message === "string" &&
    /response_format|temperature/i.test(message) &&
    /unsupported|not support|unknown|unrecognized|not allowed|only the default/i.test(
      message,
    )
  ) {
    await response.body?.cancel();
    return send({ maxTokens: options.maxTokens });
  }
  return response;
}
