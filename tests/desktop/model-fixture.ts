import { createServer } from "node:http";
import type { Page } from "@playwright/test";
import type {
  AISettingsInput,
  PublicAISettings,
} from "../../src/lib/ai-settings-types";

const model = "fixture-model";

export async function modelFixture() {
  const requests: Record<string, unknown>[] = [];
  const modelRequests: { authorization?: string }[] = [];
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/v1/models") {
      modelRequests.push({ authorization: req.headers.authorization });
      res.end(JSON.stringify({ data: [{ id: model }] }));
      return;
    }
    let raw = "";
    for await (const chunk of req) raw += String(chunk);
    const body = JSON.parse(raw);
    requests.push(body);
    const user = body.messages?.find(
      (message: { role: string }) => message.role === "user",
    );
    const candidates =
      body.max_tokens !== 64 && user
        ? (JSON.parse(user.content).candidates as { id: string }[] | undefined)
        : undefined;
    const content =
      body.max_tokens === 64
        ? "OK"
        : JSON.stringify({
            selectedIds: (candidates ?? []).slice(0, 3).map((item) => item.id),
          });
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Fixture did not start.");
  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    model,
    modelRequests,
    requests,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    },
  };
}
export async function selectFixture(page: Page, baseUrl: string) {
  await page.evaluate(
    async (config: AISettingsInput) => {
      const native = (
        globalThis as unknown as {
          atelierDesktop: {
            ai: { save: (input: AISettingsInput) => Promise<PublicAISettings> };
          };
        }
      ).atelierDesktop;
      const saved = await native.ai.save(config);
      globalThis.dispatchEvent(
        new CustomEvent("atelier:ai-settings-updated", { detail: saved }),
      );
    },
    { provider: "ollama" as const, baseUrl, model },
  );
}
