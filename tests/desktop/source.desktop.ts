import {
  test,
  expect,
  _electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import { mkdtemp, mkdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer, type IncomingMessage } from "node:http";
import { strFromU8, unzipSync } from "fflate";

type PublicAISettings = {
  provider: string;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  configured: boolean;
  keyStorage: string;
};
type NativeWindow = {
  atelierDesktop: {
    version: string;
    ai: { get: () => Promise<PublicAISettings> };
  };
};

async function launch(profile: string): Promise<ElectronApplication> {
  const environment: Record<string, string> = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  environment.ATELIER_USER_DATA_DIR = profile;
  for (const key of ["AI_BASE_URL", "AI_MODEL", "AI_API_KEY"])
    delete environment[key];
  const packaged = process.env.ATELIER_DESKTOP_EXE;
  if (packaged) {
    for (const key of Object.keys(environment))
      if (/^(path|pythonhome|pythonpath|node_options)$/i.test(key))
        delete environment[key];
    const windows = process.env.SystemRoot ?? "C:\\Windows";
    environment.Path = `${windows}\\System32;${windows}`;
  }
  return _electron.launch({
    ...(packaged
      ? { executablePath: path.resolve(packaged), args: [] }
      : { args: [path.resolve("desktop/main.cjs")] }),
    cwd: process.cwd(),
    env: environment,
    chromiumSandbox: true,
    timeout: 90_000,
  });
}
async function ready(app: ElectronApplication) {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    version: string;
  };
  const application = await app.evaluate(({ app: desktopApp }) => ({
    packaged: desktopApp.isPackaged,
    version: desktopApp.getVersion(),
  }));
  if (application.packaged) expect(application.version).toBe(manifest.version);
  const window = await app.firstWindow();
  await expect(
    window.getByRole("textbox", { name: "Document title", exact: true }),
  ).toBeVisible();
  expect(
    await window.evaluate(
      () => (globalThis as unknown as NativeWindow).atelierDesktop.version,
    ),
  ).toBe(manifest.version);
  return window;
}
async function savePath(app: ElectronApplication, destination: string) {
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, destination);
}
async function exportFile(
  window: Page,
  app: ElectronApplication,
  name: RegExp,
  destination: string,
) {
  await savePath(app, destination);
  await window
    .getByRole("button", { name: "Export resume", exact: true })
    .click();
  await window.locator(".export-menu").getByRole("button", { name }).click();
  await expect
    .poll(
      async () => {
        try {
          return (await stat(destination)).size;
        } catch {
          return 0;
        }
      },
      { timeout: 75_000 },
    )
    .toBeGreaterThan(0);
}
async function extractPdf(window: Page, pdf: Buffer) {
  return window.evaluate(
    async (bytes) => {
      const response = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: new Uint8Array(bytes),
      });
      if (!response.ok)
        throw Error(`Native PDF extraction returned ${response.status}`);
      const value = (await response.json()) as {
        pages: { lines: { text: string }[] }[];
      };
      return value.pages
        .flatMap((p) => p.lines.map((line) => line.text))
        .join(" ");
    },
    [...pdf],
  );
}
async function openSource(window: Page) {
  await window
    .getByRole("button", { name: "LaTeX workspace", exact: true })
    .click();
  await expect(
    window.locator('.cm-content[contenteditable="true"]'),
  ).toBeVisible();
}
async function replaceSource(window: Page, tex: string) {
  const content = window.locator('.cm-content[contenteditable="true"]');
  await content.click();
  await window.keyboard.press("Control+A");
  await window.keyboard.insertText(tex);
}

test("saves a native Word document through the desktop File menu", async () => {
  const profile = await mkdtemp(path.join(tmpdir(), "atelier-word-native-"));
  const file = path.join(profile, "resume.docx");
  const app = await launch(profile);
  try {
    const window = await ready(app);
    await app.evaluate(({ Menu, dialog, BrowserWindow }, filePath) => {
      dialog.showSaveDialog = async (
        windowOrOptions: Electron.BaseWindow | Electron.SaveDialogOptions,
        dialogOptions?: Electron.SaveDialogOptions,
      ) => {
        const options =
          dialogOptions ?? (windowOrOptions as Electron.SaveDialogOptions);
        if (
          !options.defaultPath?.endsWith(".docx") ||
          !options.filters?.some((filter) => filter.extensions.includes("docx"))
        )
          throw new Error(
            "The native save dialog did not select the Word file type.",
          );
        return { canceled: false, filePath };
      };
      const item = Menu.getApplicationMenu()
        ?.items.find((menu) => menu.label === "File")
        ?.submenu?.items.find((menu) => menu.label === "Export Word…");
      const focused =
        BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
      if (!item || !focused)
        throw new Error("The Word export menu item is unavailable.");
      item.click({}, focused, focused.webContents);
    }, file);
    await expect(
      window.getByText("Word document saved.", { exact: true }),
    ).toBeVisible();
    const parts = unzipSync(await readFile(file));
    expect(strFromU8(parts["word/document.xml"])).toContain("ALEX MORGAN");
  } finally {
    await app.close();
  }
});

const validSource = String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage{lmodern}
\usepackage[margin=18mm]{geometry}
\newcommand{\proofphrase}{Editable source verified in Windows}
\begin{document}
\section*{Source workspace proof}
\proofphrase. This PDF was generated from a custom LaTeX draft.
\end{document}
`;

test("editable LaTeX compiles, exports exact source, keeps last good output on errors and survives a full restart", async () => {
  const profile = await mkdtemp(path.join(tmpdir(), "atelier-source-native-"));
  const exports = path.join(profile, "exports");
  await mkdir(exports);
  let app: ElectronApplication | undefined = await launch(profile);
  try {
    let window = await ready(app);
    const originalName = await window
      .getByRole("textbox", { name: "Full name", exact: true })
      .innerText();
    await openSource(window);
    await expect(window.locator(".pdf-page .textLayer").first()).toContainText(
      originalName,
      { timeout: 75_000 },
    );
    await mkdir("output/qa", { recursive: true });
    await window.screenshot({ path: "output/qa/latex-default-workspace.png" });
    await replaceSource(window, validSource);
    await expect(window.locator(".pdf-page .textLayer").first()).toContainText(
      "Editable source verified in Windows",
      { timeout: 75_000 },
    );
    const historyProof =
      "Editable source verified in Windows after switching views";
    await replaceSource(
      window,
      validSource.replace("Editable source verified in Windows", historyProof),
    );
    await expect(window.locator(".pdf-page .textLayer").first()).toContainText(
      historyProof,
      { timeout: 75_000 },
    );
    await window
      .getByRole("button", { name: "PDF preview", exact: true })
      .click();
    await openSource(window);
    await window
      .getByRole("button", { name: "Undo (Ctrl+Z)", exact: true })
      .click();
    await expect(
      window.locator('.cm-content[contenteditable="true"]'),
    ).not.toContainText(historyProof);
    await expect(
      window.locator('.cm-content[contenteditable="true"]'),
    ).toContainText("Editable source verified in Windows");
    await window
      .getByRole("button", { name: "Redo (Ctrl+Shift+Z)", exact: true })
      .click();
    await expect(
      window.locator('.cm-content[contenteditable="true"]'),
    ).toContainText(historyProof);
    await window
      .getByRole("button", { name: "Undo (Ctrl+Z)", exact: true })
      .click();
    await expect(
      window.locator('.cm-content[contenteditable="true"]'),
    ).not.toContainText(historyProof);
    await window
      .getByRole("button", { name: "Generate from visual", exact: true })
      .click();
    await expect(
      window.locator('.cm-content[contenteditable="true"]'),
    ).toContainText(originalName);
    await window.locator('.cm-content[contenteditable="true"]').click();
    await window.keyboard.press("Control+Z");
    await expect(
      window.locator('.cm-content[contenteditable="true"]'),
    ).toContainText("Editable source verified in Windows");
    const pdfPath = path.join(exports, "custom-source.pdf");
    await exportFile(window, app, /^PDF document/, pdfPath);
    const text = await extractPdf(window, await readFile(pdfPath));
    expect(text).toContain("Editable source verified in Windows");
    expect(text).not.toContain(originalName);
    const texPath = path.join(exports, "custom-source.tex");
    await exportFile(window, app, /^LaTeX source\b/, texPath);
    expect(await readFile(texPath, "utf8")).toBe(validSource);
    const bad = validSource.replace(
      "\\proofphrase.",
      "\\vspace{not-a-length}\\proofphrase.",
    );
    await window
      .getByRole("checkbox", { name: "Auto compile LaTeX", exact: true })
      .uncheck();
    await replaceSource(window, bad);
    await window
      .getByRole("button", { name: "Recompile LaTeX", exact: true })
      .click();
    await expect(window.locator(".source-logs")).toContainText(
      /Missing number|Illegal unit|not-a-length/i,
      { timeout: 75_000 },
    );
    await expect(
      window.locator(".source-diagnostic.error").first(),
    ).toContainText("main.tex:9");
    await window.locator(".source-diagnostic.error").first().click();
    await expect(
      window.locator('.cm-content[contenteditable="true"]'),
    ).toBeFocused();
    await expect(window.locator(".pdf-page .textLayer").first()).toContainText(
      "Editable source verified in Windows",
    );
    await replaceSource(
      window,
      validSource.replace(
        "Editable source verified in Windows",
        "Saved custom source survives restart",
      ),
    );
    await window.keyboard.press("Control+Enter");
    await expect(window.locator(".pdf-page .textLayer").first()).toContainText(
      "Saved custom source survives restart",
      { timeout: 75_000 },
    );
    await window
      .getByRole("checkbox", { name: "Auto compile LaTeX", exact: true })
      .check();
    await window.getByRole("button", { name: "Editor", exact: true }).click();
    await expect(
      window.getByRole("textbox", { name: "Full name", exact: true }),
    ).toHaveText(originalName);
    await openSource(window);
    await app.close();
    app = undefined;
    app = await launch(profile);
    window = await ready(app);
    if (
      !(await window.locator('.cm-content[contenteditable="true"]').isVisible())
    )
      await openSource(window);
    await expect(
      window.locator('.cm-content[contenteditable="true"]'),
    ).toContainText("Saved custom source survives restart");
    await expect(window.locator(".pdf-page .textLayer").first()).toContainText(
      "Saved custom source survives restart",
      { timeout: 75_000 },
    );
    await mkdir("output/qa", { recursive: true });
    await window.screenshot({ path: "output/qa/latex-workspace.png" });
  } finally {
    if (app) await app.close();
  }
});

type ChatBody = {
  model?: string;
  messages?: { role: string; content: string }[];
  max_tokens?: number;
};
async function requestBody(request: IncomingMessage) {
  let text = "";
  for await (const chunk of request) {
    text += String(chunk);
    if (text.length > 1_000_000)
      throw Error("Test provider request too large.");
  }
  return JSON.parse(text) as ChatBody;
}

test("Windows AI settings test a real compatible endpoint, encrypt the key and immediately configure the actual assistant", async () => {
  const profile = await mkdtemp(path.join(tmpdir(), "atelier-ai-native-"));
  const requests: { body: ChatBody; authorization?: string }[] = [];
  const modelRequests: { authorization?: string }[] = [];
  const secret = "qa-only-secret-not-a-real-provider-key";
  const server = createServer(async (request, response) => {
    try {
      response.setHeader("Content-Type", "application/json");
      if (request.url === "/v1/models") {
        modelRequests.push({ authorization: request.headers.authorization });
        response.end(
          JSON.stringify({
            object: "list",
            data: [{ id: "qa-model", object: "model" }],
          }),
        );
        return;
      }
      if (request.url !== "/v1/chat/completions") {
        response.writeHead(404);
        response.end(
          JSON.stringify({ error: { message: "Unknown test route" } }),
        );
        return;
      }
      const body = await requestBody(request);
      requests.push({ body, authorization: request.headers.authorization });
      if (request.headers.authorization !== `Bearer ${secret}`) {
        response.writeHead(401);
        response.end(
          JSON.stringify({ error: { message: "Wrong test credential" } }),
        );
        return;
      }
      let result = "OK";
      const user =
        body.messages?.findLast((m) => m.role === "user")?.content ?? "";
      let payload:
        | {
            untrustedJobDescription?: string;
            verifiedResumeFields?: { id: string; text: string }[];
          }
        | undefined;
      try {
        payload = JSON.parse(user);
      } catch {}
      if (payload?.verifiedResumeFields) {
        const field = payload.verifiedResumeFields.find((f) => {
          const excerpt = f.text.match(/^.*?[.!?](?=\s|$)/s)?.[0];
          return (
            f.id.includes("summary") &&
            !!excerpt &&
            excerpt.length > 50 &&
            excerpt !== f.text
          );
        });
        if (!field)
          throw Error(
            "The actual assistant sent no usable source summary field.",
          );
        const after = field.text.match(/^.*?[.!?](?=\s|$)/s)![0];
        result = JSON.stringify({
          proposals: [
            {
              id: "source-backed-qa",
              fieldId: field.id,
              before: field.text,
              after,
              reason: "Focus your profile",
              jdEvidence: payload.untrustedJobDescription,
              resumeEvidence: field.text,
              confidence: 0.95,
              requiresUserConfirmation: false,
            },
          ],
        });
      }
      response.end(
        JSON.stringify({
          id: "qa-response",
          object: "chat.completion",
          model: "qa-model",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: result },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
        }),
      );
    } catch (error) {
      response.writeHead(500);
      response.end(
        JSON.stringify({
          error: {
            message: error instanceof Error ? error.message : "Fixture failure",
          },
        }),
      );
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Could not start the compatible API fixture.");
  let app: ElectronApplication | undefined = await launch(profile);
  try {
    const window = await ready(app);
    await window
      .getByRole("button", { name: "AI assistant", exact: true })
      .click();
    await window
      .getByRole("button", {
        name: /AI settings|Configure AI|Provider settings/i,
      })
      .click();
    const settings = window.getByRole("region", {
      name: "AI provider settings",
      exact: true,
    });
    await expect(settings).toBeVisible();
    await expect(
      settings
        .getByRole("group", { name: "AI model mode" })
        .getByRole("button"),
    ).toHaveCount(2);
    await settings
      .getByRole("button", { name: "API model", exact: true })
      .click();
    await settings
      .getByRole("combobox", { name: "AI provider", exact: true })
      .selectOption("compatible");
    await settings
      .getByRole("textbox", { name: "Provider base URL", exact: true })
      .fill(`http://127.0.0.1:${address.port}/v1`);
    await settings.getByLabel("API key", { exact: true }).fill(secret);
    await settings
      .getByRole("button", { name: "Load models", exact: true })
      .click();
    await expect(settings.getByRole("status")).toContainText(
      "Loaded 1 model names",
    );
    expect(modelRequests).toEqual([{ authorization: `Bearer ${secret}` }]);
    await expect(settings.locator("#ai-models option")).toHaveAttribute(
      "value",
      "qa-model",
    );
    await settings
      .getByRole("combobox", { name: "AI model", exact: true })
      .fill("qa-model");
    await settings
      .getByRole("button", { name: "Test connection", exact: true })
      .click();
    await expect(settings.getByRole("status")).toContainText(
      /Connection succeeded/i,
    );
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.at(-1)!.body.model).toBe("qa-model");
    expect(JSON.stringify(requests[0].body)).not.toMatch(
      /alex\.morgan|example\.com|verifiedResumeFields/i,
    );
    const testedSettings = await window.evaluate(() =>
      (globalThis as unknown as NativeWindow).atelierDesktop.ai.get(),
    );
    expect(testedSettings).not.toMatchObject({
      provider: "compatible",
      model: "qa-model",
    });
    const saveSettings = settings.getByRole("button", {
      name: "Save settings",
      exact: true,
    });
    await saveSettings.click();
    await expect(saveSettings).toHaveCount(0);
    const publicSettings = await window.evaluate(() =>
      (globalThis as unknown as NativeWindow).atelierDesktop.ai.get(),
    );
    expect(publicSettings).toMatchObject({
      provider: "compatible",
      model: "qa-model",
      hasKey: true,
      configured: true,
    });
    expect(JSON.stringify(publicSettings)).not.toContain(secret);
    const stored = await readFile(
      path.join(profile, "ai-settings.json"),
      "utf8",
    );
    expect(stored).not.toContain(secret);
    expect(
      await settings.getByLabel("API key", { exact: true }).inputValue(),
    ).toBe("");
    await mkdir("output/qa", { recursive: true });
    await window.screenshot({ path: "output/qa/ai-settings-connection.png" });
    await window
      .getByRole("button", { name: "Back to workspace", exact: true })
      .click();
    // Opening inline suggestions must not disable or overwrite a custom source draft.
    await openSource(window);
    await window
      .getByRole("checkbox", { name: "Auto compile LaTeX", exact: true })
      .uncheck();
    await replaceSource(window, validSource);
    const sourceBeforePath = path.join(profile, "source-before-ai.json");
    await exportFile(window, app, /^Editable project/, sourceBeforePath);
    const sourceBefore = JSON.parse(await readFile(sourceBeforePath, "utf8"))
      .document.source as { enabled: boolean; code: string };
    expect(sourceBefore.enabled).toBe(true);
    expect(sourceBefore.code).toBe(validSource);
    // Enter AI with the custom LaTeX draft still active.
    await window
      .getByRole("button", { name: "AI assistant", exact: true })
      .click();
    await window
      .getByRole("tab", { name: "Job Tailoring", exact: true })
      .click();
    await window
      .getByRole("textbox", { name: "Job description", exact: true })
      .fill(
        "Full Stack Engineer\nRequired React, Python, PostgreSQL and reliable web applications.",
      );
    await window
      .getByRole("button", { name: "Analyze job description", exact: true })
      .click();
    await window
      .getByRole("button", { name: "Review suggestions", exact: true })
      .click({ timeout: 45_000 });
    await window
      .getByRole("button", { name: "Edit on resume", exact: true })
      .first()
      .click();
    const review = window.getByRole("region", {
      name: "AI suggestions",
      exact: true,
    });
    await expect(review).toBeVisible({
      timeout: 75_000,
    });
    await expect(review.locator(".ai-suggestions-reason")).toContainText(
      /profile/i,
    );
    expect(
      await review
        .getByRole("textbox", { name: "Proposed text", exact: true })
        .inputValue(),
    ).not.toBe("");
    const sourcePendingPath = path.join(profile, "source-during-ai.json");
    await exportFile(window, app, /^Editable project/, sourcePendingPath);
    const sourcePending = JSON.parse(await readFile(sourcePendingPath, "utf8"))
      .document.source as { enabled: boolean; code: string };
    expect(sourcePending).toEqual(sourceBefore);
    const sourceExportPath = path.join(profile, "source-during-ai.tex");
    await exportFile(window, app, /^LaTeX source/, sourceExportPath);
    expect(await readFile(sourceExportPath, "utf8")).toBe(validSource);
    const analysis = requests.find((r) =>
      r.body.messages?.some((m) => m.content.includes("verifiedResumeFields")),
    );
    expect(analysis).toBeDefined();
    expect(analysis!.body.model).toBe("qa-model");
    expect(analysis!.authorization).toBe(`Bearer ${secret}`);
    expect(JSON.stringify(analysis!.body)).not.toContain(
      "alex.morgan@example.com",
    );
    await mkdir("output/qa", { recursive: true });
    await window.screenshot({ path: "output/qa/ai-configured-assistant.png" });
    await app.close();
    app = undefined;
    app = await launch(profile);
    const reopened = await ready(app);
    const persisted = await reopened.evaluate(() =>
      (globalThis as unknown as NativeWindow).atelierDesktop.ai.get(),
    );
    expect(persisted).toMatchObject({
      provider: "compatible",
      model: "qa-model",
      hasKey: true,
      configured: true,
    });
    expect(JSON.stringify(persisted)).not.toContain(secret);
  } finally {
    if (app) await app.close();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
