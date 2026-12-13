import { modelFixture, selectFixture } from "./model-fixture";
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
import type { ResumeDocument } from "../../src/lib/schema";

type WorkspaceWindow = Window & {
  atelierDesktop: {
    version: string;
    ai: {
      get: () => Promise<{
        provider: string;
        baseUrl: string;
        model: string;
        hasKey: boolean;
        configured: boolean;
      }>;
    };
  };
  __workspaceNodes?: Record<string, Element | null>;
};

const fixtures: Awaited<ReturnType<typeof modelFixture>>[] = [];
test.afterEach(async () => {
  for (const fixture of fixtures.splice(0)) await fixture.close();
});
async function launch(profile: string) {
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
      () => (globalThis as unknown as WorkspaceWindow).atelierDesktop.version,
    ),
  ).toBe(manifest.version);
  return window;
}

async function mode(
  window: Page,
  value: "Editor" | "LaTeX workspace" | "PDF preview",
) {
  const visual = window.getByRole("button", {
    name: "Visual canvas",
    exact: true,
  });
  if (value === "Editor" && (await visual.isVisible())) {
    await visual.click();
    return;
  }
  await window.getByRole("button", { name: value, exact: true }).click();
}

async function exportFile(
  window: Page,
  app: ElectronApplication,
  label: RegExp,
  destination: string,
) {
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, destination);
  await window
    .getByRole("button", { name: "Export resume", exact: true })
    .click();
  await window
    .locator(".export-menu")
    .getByRole("button", { name: label })
    .click();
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

async function project(
  window: Page,
  app: ElectronApplication,
  directory: string,
  name: string,
) {
  const destination = path.join(directory, `${name}.json`);
  await exportFile(window, app, /^Editable project/, destination);
  return (
    JSON.parse(await readFile(destination, "utf8")) as {
      document: ResumeDocument;
    }
  ).document;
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
        throw Error(`PDF extraction returned ${response.status}`);
      const value = (await response.json()) as {
        pages: { lines: { text: string }[] }[];
      };
      return value.pages
        .flatMap((page) => page.lines.map((line) => line.text))
        .join(" ");
    },
    [...pdf],
  );
}

async function localReview(window: Page) {
  await window
    .getByRole("button", { name: "AI assistant", exact: true })
    .click();
  await window
    .getByRole("tab", { name: "Evidence & Context", exact: true })
    .click();
  await window
    .getByRole("checkbox", { name: "Use my GitHub repositories via local MCP" })
    .uncheck();
  await window.getByLabel("GitHub profile", { exact: true }).fill("");
  await window.getByRole("tab", { name: "Job Tailoring", exact: true }).click();
  await window
    .getByRole("textbox", { name: "Job description", exact: true })
    .fill(
      "Full Stack Developer\nRequired: Python, SQL, React, Node.js and Docker. Build accessible web interfaces and reliable APIs. Teamwork and organisation are essential; communication and problem solving matter. AWS is preferred.",
    );
  await window
    .getByRole("button", { name: "Analyze job description", exact: true })
    .click();
  await expect(
    window.getByRole("region", {
      name: "Resume job compatibility",
      exact: true,
    }),
  ).toBeVisible({ timeout: 75_000 });
  await mode(window, "Editor");
  await window
    .getByRole("button", { name: "Show AI suggestions", exact: true })
    .click({ timeout: 75_000 });
  const review = window.getByRole("region", {
    name: "AI suggestions",
    exact: true,
  });
  await expect(review).toBeVisible({ timeout: 75_000 });
  return review;
}

test("mode switching retains the editors and every surrounding panel can close and reopen", async () => {
  const profile = await mkdtemp(
    path.join(tmpdir(), "atelier-workspace-native-"),
  );
  const app = await launch(profile);
  try {
    const window = await ready(app);
    const paper = window.locator(".canvas-scroll #resume-paper");
    await expect(paper).toBeVisible();
    await window.evaluate(() => {
      (globalThis as unknown as WorkspaceWindow).__workspaceNodes = {
        paper: document.querySelector(".canvas-scroll #resume-paper"),
      };
    });
    for (const [name, target] of [
      ["Toggle left sidebar", ".left-sidebar"],
      ["Toggle right sidebar", ".right-sidebar"],
      ["Toggle navigation rail", "#app-workspaces"],
    ]) {
      const toggle = window.getByRole("button", { name, exact: true });
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(window.locator(target)).toBeHidden();
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(window.locator(target)).toBeVisible();
    }
    await mode(window, "PDF preview");
    await expect(
      window.locator(".canvas-scroll .pdf-preview .textLayer").first(),
    ).toContainText("ALEX MORGAN", { timeout: 75_000 });
    await window.evaluate(() => {
      (globalThis as unknown as WorkspaceWindow).__workspaceNodes!.pdf =
        document.querySelector(".canvas-scroll .pdf-preview");
    });
    await mode(window, "LaTeX workspace");
    const source = window.locator('.cm-content[contenteditable="true"]');
    await expect(source).toBeVisible();
    const originalSource = (
      await project(window, app, profile, "source-before-switches")
    ).source!.code;
    await window.evaluate(() => {
      (globalThis as unknown as WorkspaceWindow).__workspaceNodes!.code =
        document.querySelector(".cm-editor");
    });
    await window
      .getByRole("checkbox", { name: "Auto compile LaTeX", exact: true })
      .uncheck();
    await source.click();
    await window.keyboard.press("Control+End");
    await window.keyboard.insertText(
      "\n% Source caret and history survive switching views\n",
    );
    await mode(window, "Editor");
    await expect(paper).toBeVisible();
    await mode(window, "PDF preview");
    await mode(window, "LaTeX workspace");
    await expect(source).toContainText(
      "Source caret and history survive switching views",
    );
    expect(
      await window.evaluate(() => {
        const nodes = (globalThis as unknown as WorkspaceWindow)
          .__workspaceNodes!;
        return {
          paper:
            nodes.paper ===
            document.querySelector(".canvas-scroll #resume-paper"),
          pdf:
            nodes.pdf === document.querySelector(".canvas-scroll .pdf-preview"),
          code: nodes.code === document.querySelector(".cm-editor"),
        };
      }),
    ).toEqual({ paper: true, pdf: true, code: true });
    await window
      .getByRole("button", { name: "Undo (Ctrl+Z)", exact: true })
      .click();
    await expect(source).not.toContainText(
      "Source caret and history survive switching views",
    );
    expect(
      (await project(window, app, profile, "source-after-undo")).source!.code,
    ).toBe(originalSource);
    for (const [name, target] of [
      ["Toggle project files", ".source-files"],
      ["Toggle source editor", ".source-code-pane"],
      ["Toggle source PDF preview", ".source-pdf-pane"],
    ]) {
      const toggle = window.getByRole("button", { name, exact: true });
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await toggle.click();
      await expect(window.locator(target)).toBeHidden();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await toggle.click();
      await expect(window.locator(target)).toBeVisible();
    }
    const logs = window.getByRole("button", { name: /^Logs\b/ });
    await logs.click();
    await expect(
      window.getByRole("region", { name: "LaTeX compiler diagnostics" }),
    ).toBeVisible();
    await window
      .getByRole("button", { name: "Close compiler logs", exact: true })
      .click();
    await expect(
      window.getByRole("region", { name: "LaTeX compiler diagnostics" }),
    ).toBeHidden();
    await mode(window, "Editor");
    for (const name of [
      "Toggle left sidebar",
      "Toggle right sidebar",
      "Toggle navigation rail",
    ])
      await window.getByRole("button", { name, exact: true }).click();
    await expect(paper).toBeVisible();
    await mkdir("output/qa", { recursive: true });
    await window.screenshot({
      path: "output/qa/workspace-focus.png",
      animations: "disabled",
    });
  } finally {
    await app.close();
  }
});

test("three-axis AI suggestions stay in the editor, allow other edits and accept a separate compiled variant", async () => {
  const profile = await mkdtemp(path.join(tmpdir(), "atelier-review-native-"));
  const exports = path.join(profile, "exports");
  await mkdir(exports);
  const app = await launch(profile);
  try {
    const window = await ready(app);
    const original = await project(window, app, exports, "original");
    const summary = original.sections
      .find((section) => section.type === "summary")!
      .entries.find((entry) => entry.body)!.body!;
    const paper = window.locator(".canvas-scroll #resume-paper");
    await window.evaluate(() => {
      (globalThis as unknown as WorkspaceWindow).__workspaceNodes = {
        paper: document.querySelector(".canvas-scroll #resume-paper"),
      };
    });
    const fixture = await modelFixture();
    fixtures.push(fixture);
    await selectFixture(window, fixture.baseUrl);
    const review = await localReview(window);
    const proposed = review.getByRole("textbox", {
      name: "Proposed text",
      exact: true,
    });
    await expect(paper).toBeVisible();
    await expect(
      window.getByRole("region", { name: "AI suggestion review", exact: true }),
    ).toHaveCount(0);
    const axis = (value: string) =>
      review.locator(`[data-proposal-axis="${value}"]`).first();
    for (const value of ["profile", "technical", "transversal"]) {
      await expect(axis(value)).toBeVisible();
      await axis(value).click();
      await expect(proposed).not.toHaveValue("");
    }
    await axis("profile").click();
    const suggestion = await proposed.inputValue();
    expect(suggestion).not.toBe(summary.text);
    expect(suggestion).toMatch(/Python|SQL|React|Node\.js|Docker/);
    expect((suggestion.match(/Compétences clés/gi) ?? []).length).toBeLessThan(
      2,
    );
    const draftField = paper.locator(`[data-field="${summary.id}"]`);
    await expect(draftField).toHaveText(suggestion);
    expect(
      await window.evaluate(
        () =>
          (globalThis as unknown as WorkspaceWindow).__workspaceNodes!.paper ===
          document.querySelector(".canvas-scroll #resume-paper"),
      ),
    ).toBe(true);
    // A cited fact changed elsewhere on the paper must invalidate acceptance.
    const citedSkills = original.sections
      .find((section) => section.type === "skills")!
      .entries.find((entry) => entry.title?.text === "Langages")!.body!;
    const citedField = paper.locator(`[data-field="${citedSkills.id}"]`);
    await citedField.dblclick();
    await window.keyboard.press("Control+A");
    await window.keyboard.insertText("HTML5, CSS3");
    await window.keyboard.press("Tab");
    const uneditedAccept = review.getByRole("button", {
      name: "Accept suggestion",
      exact: true,
    });
    await expect(uneditedAccept).toBeDisabled();
    await window
      .getByRole("button", { name: "Undo (Ctrl+Z)", exact: true })
      .click();
    await expect(citedField).toHaveText(citedSkills.text);
    await expect(uneditedAccept).toBeEnabled();
    await expect(draftField).toHaveText(suggestion);
    const pending = await project(window, app, exports, "pending");
    expect(pending).toEqual(original);
    await review
      .getByRole("button", { name: "Reject suggestion", exact: true })
      .click();
    await expect(draftField).toHaveText(summary.text);
    expect(await project(window, app, exports, "rejected")).toEqual(original);
    // Re-open the same source document in a fresh local analysis to review a new draft.
    await window
      .getByRole("button", { name: "AI assistant", exact: true })
      .click();
    await window
      .getByRole("tab", { name: "Job Tailoring", exact: true })
      .click();
    await window
      .getByRole("button", { name: "Edit job description", exact: true })
      .click();
    await window
      .getByRole("button", { name: "Analyze job description", exact: true })
      .click();
    await expect(
      window.getByRole("heading", { name: "Analysis results", exact: true }),
    ).toBeVisible({ timeout: 75_000 });
    await mode(window, "Editor");
    await window
      .getByRole("button", { name: "Show AI suggestions", exact: true })
      .click({ timeout: 75_000 });
    await expect(review).toBeVisible();
    await axis("profile").click();
    // Editing a different field remains a normal, durable editor action.
    const name = paper.locator(`[data-field="${original.header.name.id}"]`);
    await name.dblclick();
    await window.keyboard.press("Control+A");
    const editedName = "ALEX MORGAN EXEMPLE";
    await window.keyboard.insertText(editedName);
    await window.keyboard.press("Tab");
    const independentlyEdited = await project(
      window,
      app,
      exports,
      "independent-edit",
    );
    expect(independentlyEdited.header.name.text).toBe(editedName);
    expect(
      independentlyEdited.sections
        .find((section) => section.type === "summary")!
        .entries.find((entry) => entry.body)!.body!.text,
    ).toBe(summary.text);
    const firstEdit = `${suggestion} Wording reviewed by me.`;
    await proposed.fill(firstEdit);
    await expect(draftField).toHaveText(firstEdit);
    await draftField.dblclick();
    await window.keyboard.press("Control+A");
    const edited = `${suggestion} Reviewed in the visual preview.`;
    await window.keyboard.insertText(edited);
    await window.keyboard.press("Tab");
    await expect(proposed).toHaveValue(edited);
    await expect(draftField).toHaveText(edited);
    const accept = review.getByRole("button", {
      name: "Accept edited text",
      exact: true,
    });
    const acceptBox = await accept.boundingBox();
    const previewBox = await window.locator(".canvas-scroll").boundingBox();
    expect(acceptBox).not.toBeNull();
    expect(previewBox).not.toBeNull();
    expect(acceptBox!.x + acceptBox!.width).toBeLessThanOrEqual(
      previewBox!.x + 12,
    );
    await mkdir("output/qa", { recursive: true });
    await window.screenshot({
      path: "output/qa/ai-inline-review.png",
      animations: "disabled",
    });
    await review
      .getByRole("button", { name: "Preview suggested PDF", exact: true })
      .click();
    await expect(
      window.locator(".canvas-scroll .pdf-preview .textLayer").first(),
    ).toContainText(/Reviewed\s*in\s*the\s*visual\s*preview\./, {
      timeout: 75_000,
    });
    const pendingEdited = await project(window, app, exports, "edited-pending");
    expect(pendingEdited).toEqual(independentlyEdited);
    await mkdir("output/qa", { recursive: true });
    await window.screenshot({
      path: "output/qa/ai-editable-review.png",
      animations: "disabled",
    });
    await review
      .getByRole("button", { name: "Resume editing", exact: true })
      .click();
    await expect(paper).toBeVisible();
    await accept.click();
    await expect(
      window.getByRole("textbox", { name: "Document title", exact: true }),
    ).toHaveValue(/Resume Variant/);
    const accepted = await project(window, app, exports, "accepted");
    expect(accepted.id).not.toBe(original.id);
    expect(accepted.header.name.text).toBe(editedName);
    const acceptedSummary = accepted.sections
      .find((section) => section.type === "summary")!
      .entries.find((entry) => entry.body)!.body!;
    expect(acceptedSummary.text).toBe(edited);
    const pdfPath = path.join(exports, "accepted-preview.pdf");
    await exportFile(window, app, /^PDF document/, pdfPath);
    expect(await extractPdf(window, await readFile(pdfPath))).toContain(
      "Reviewed in the visual preview.",
    );
  } finally {
    await app.close();
  }
});

test("Ollama discovers local models and saves its selection without a key", async () => {
  const fixture = await modelFixture();
  fixtures.push(fixture);
  const profile = await mkdtemp(path.join(tmpdir(), "atelier-ollama-native-"));
  const app = await launch(profile);
  try {
    const window = await ready(app);
    await window
      .getByRole("button", { name: "AI assistant", exact: true })
      .click();
    await window
      .getByRole("button", { name: "AI settings", exact: true })
      .click();
    const settings = window.getByRole("region", {
      name: "AI provider settings",
      exact: true,
    });
    const save = settings.getByRole("button", {
      name: "Save settings",
      exact: true,
    });
    await expect(
      settings.locator(".ai-provider-choices").getByRole("button"),
    ).toHaveCount(2);
    await expect(save).toHaveCount(0);
    await settings
      .getByRole("button", { name: "Local model", exact: true })
      .click();
    const baseUrl = settings.getByRole("textbox", {
      name: "Provider base URL",
      exact: true,
    });
    await expect(baseUrl).toHaveValue("http://127.0.0.1:11434/v1");
    await baseUrl.fill(fixture.baseUrl);
    await settings
      .getByRole("button", { name: "Load models", exact: true })
      .click();
    await expect
      .poll(async () =>
        settings
          .locator("#ai-models option")
          .evaluateAll((options) =>
            options.map((option) => (option as HTMLOptionElement).value),
          ),
      )
      .toContain(fixture.model);
    await settings
      .getByRole("combobox", { name: "AI model", exact: true })
      .fill(fixture.model);
    await settings
      .getByRole("button", { name: "Save settings", exact: true })
      .click();
    await expect(save).toHaveCount(0);
    const modelInput = settings.getByLabel("AI model", { exact: true });
    await modelInput.fill(fixture.model + "-draft");
    await expect(save).toBeVisible();
    await modelInput.fill(fixture.model);
    await expect(save).toHaveCount(0);
    await settings
      .getByRole("button", { name: "API model", exact: true })
      .click();
    await expect(save).toBeVisible();
    await settings
      .getByRole("button", { name: "Local model", exact: true })
      .click();
    await expect(save).toHaveCount(0);
    const savedBefore = await window.evaluate(() =>
      (globalThis as unknown as WorkspaceWindow).atelierDesktop.ai.get(),
    );
    await settings
      .getByRole("button", { name: "Load models", exact: true })
      .click();
    await expect
      .poll(() => fixture.modelRequests)
      .toEqual([{ authorization: undefined }, { authorization: undefined }]);
    const savedAfter = await window.evaluate(() =>
      (globalThis as unknown as WorkspaceWindow).atelierDesktop.ai.get(),
    );
    expect(savedAfter).toEqual(savedBefore);
    await expect(save).toHaveCount(0);
    const configured = await window.evaluate(() =>
      (globalThis as unknown as WorkspaceWindow).atelierDesktop.ai.get(),
    );
    expect(configured).toMatchObject({
      provider: "ollama",
      baseUrl: fixture.baseUrl,
      model: fixture.model,
      configured: true,
      hasKey: false,
    });
    await mkdir("output/qa", { recursive: true });
    await window.screenshot({
      path: "output/qa/ollama-provider-settings.png",
      animations: "disabled",
    });
  } finally {
    await app.close();
  }
});
