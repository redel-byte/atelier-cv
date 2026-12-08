import {
  test,
  expect,
  _electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import { mkdtemp, readFile, stat, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

type RuntimeWindow = Window & {
  atelierDesktop?: {
    isDesktop: boolean;
    platform: string;
    storage: (
      operation: string,
      args?: Record<string, unknown>,
    ) => Promise<unknown>;
  };
};
const launch = async (profile: string): Promise<ElectronApplication> => {
  const packaged = process.env.ATELIER_DESKTOP_EXE;
  const environment: Record<string, string> = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  environment.ATELIER_USER_DATA_DIR = profile;
  if (packaged) {
    // The app must use its bundled runtimes, not development PATH entries.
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
};

async function editor(app: ElectronApplication): Promise<Page> {
  const window = await app.firstWindow();
  await expect(window.locator("#resume-paper")).toBeVisible();
  return window;
}

async function ownedChildren(pid: number): Promise<number[]> {
  if (process.platform !== "win32") return [];
  const output = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `@(Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${pid}' | Select-Object -ExpandProperty ProcessId) | ConvertTo-Json -Compress`,
    ],
    { encoding: "utf8", windowsHide: true },
  );
  if (!output.trim()) return [];
  const result = JSON.parse(output) as number | number[];
  return Array.isArray(result) ? result : [result];
}

function processAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function chooseSavePath(app: ElectronApplication, filePath: string) {
  await app.evaluate(({ dialog }, destination) => {
    dialog.showSaveDialog = async () => ({
      canceled: false,
      filePath: destination,
    });
    dialog.showSaveDialogSync = () => destination;
  }, filePath);
}

async function saveViaMenu(
  window: Page,
  app: ElectronApplication,
  name: RegExp,
  destination: string,
) {
  await chooseSavePath(app, destination);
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

test("Windows window uses fictional content, isolated renderer, real native PDF/project saves, and owned-service cleanup", async () => {
  const profile = await mkdtemp(path.join(tmpdir(), "atelier-desktop-native-"));
  const outputs = path.join(profile, "exports");
  await mkdir(outputs);
  const app = await launch(profile);
  const childPids: number[] = [];
  try {
    const window = await editor(app);
    const applicationKind = await app.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      appPath: app.getAppPath(),
    }));
    expect(applicationKind.packaged).toBe(
      Boolean(process.env.ATELIER_DESKTOP_EXE),
    );
    if (process.env.ATELIER_DESKTOP_EXE)
      expect(applicationKind.appPath).toMatch(/app\.asar$/);
    const exceptions: string[] = [];
    window.on("pageerror", (error) => exceptions.push(error.message));
    const visible = await window.locator("#resume-paper").innerText();
    expect(visible).toContain("ALEX MORGAN");
    expect(visible).toContain("alex.morgan@example.com");
    expect(visible).toMatch(/exemple|example/i);
    const runtime = await window.evaluate(() => ({
      desktop: (globalThis as unknown as RuntimeWindow).atelierDesktop
        ?.isDesktop,
      platform: (globalThis as unknown as RuntimeWindow).atelierDesktop
        ?.platform,
      node: typeof (globalThis as unknown as { require?: unknown }).require,
      process: typeof (globalThis as unknown as { process?: unknown }).process,
    }));
    expect(runtime).toEqual({
      desktop: true,
      platform: "win32",
      node: "undefined",
      process: "undefined",
    });
    const prefs = await app.evaluate(({ BrowserWindow, app }) => {
      return {
        count: BrowserWindow.getAllWindows().length,
        renderers: app
          .getAppMetrics()
          .filter((metric) => metric.type === "Tab")
          .map((metric) => ({ sandboxed: metric.sandboxed })),
      };
    });
    expect(prefs.count).toBe(1);
    expect(prefs.renderers.length).toBeGreaterThan(0);
    expect(prefs.renderers.every((renderer) => renderer.sandboxed)).toBe(true);
    const status = await window.evaluate(async () =>
      (await fetch("/api/health")).json(),
    );
    expect(status).toMatchObject({ ok: true, compiler: true, parser: true });
    childPids.push(...(await ownedChildren(app.process().pid!)));
    expect(childPids.length).toBeGreaterThan(0);

    const headline = window.getByRole("textbox", {
      name: "Job title",
      exact: true,
    });
    const changed = "Application Windows — export vérifié";
    await headline.dblclick();
    await headline.fill(changed);
    await headline.press("Tab");
    await expect(headline).toHaveText(changed);
    await window
      .getByRole("button", { name: "PDF preview", exact: true })
      .click();
    await expect(window.locator(".pdf-page canvas").first()).toBeVisible({
      timeout: 75_000,
    });
    await expect
      .poll(() => window.locator(".textLayer span").count())
      .toBeGreaterThan(0);
    const pdfPath = path.join(outputs, "desktop-resume.pdf");
    await saveViaMenu(window, app, /^PDF document/, pdfPath);
    const pdf = await readFile(pdfPath);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const extracted = await window.evaluate(
      async (bytes) => {
        const response = await fetch("/api/import", {
          method: "POST",
          headers: { "Content-Type": "application/pdf" },
          body: new Uint8Array(bytes),
        });
        if (!response.ok)
          throw Error(`Real PDF extraction returned ${response.status}`);
        return response.json();
      },
      [...pdf],
    );
    expect(
      extracted.pages
        .flatMap((page: { lines: { text: string }[] }) =>
          page.lines.map((line) => line.text),
        )
        .join(" "),
    ).toContain(changed);
    const jsonPath = path.join(outputs, "desktop-resume.json");
    await saveViaMenu(window, app, /^Editable project/, jsonPath);
    const project = JSON.parse(await readFile(jsonPath, "utf8"));
    expect(project.document.header.headline.text).toBe(changed);
    expect(project.document.header.name.text).toBe("ALEX MORGAN");

    const invalid = await window.evaluate(async () => {
      try {
        await (globalThis as unknown as RuntimeWindow).atelierDesktop!.storage(
          "__invalid_desktop_operation__",
        );
        return false;
      } catch {
        return true;
      }
    });
    expect(invalid).toBe(true);
    await mkdir("output/qa", { recursive: true });
    await window.screenshot({ path: "output/qa/windows-desktop.png" });
    expect(exceptions).toEqual([]);
  } finally {
    await app.close();
  }
  for (const pid of childPids)
    await expect.poll(() => processAlive(pid), { timeout: 15_000 }).toBe(false);
});

test("full native close and reopen keeps the same document even when the service origin changes", async () => {
  const profile = await mkdtemp(
    path.join(tmpdir(), "atelier-desktop-persist-"),
  );
  let app: ElectronApplication | undefined = await launch(profile);
  const changed = "Windows desktop — draft survives application restart";
  let firstOrigin = "";
  try {
    const window = await editor(app);
    firstOrigin = new URL(window.url()).origin;
    const headline = window.getByRole("textbox", {
      name: "Job title",
      exact: true,
    });
    await headline.dblclick();
    await headline.fill(changed);
    // Close promptly: this exercises the native flush handshake as well as
    // ordinary debounced autosave, rather than waiting for a save-state label.
    await app.close();
    app = undefined;
    app = await launch(profile);
    const reopened = await editor(app);
    await expect(
      reopened.getByRole("textbox", { name: "Job title", exact: true }),
    ).toHaveText(changed);
    expect(
      await reopened.evaluate(
        () =>
          (globalThis as unknown as RuntimeWindow).atelierDesktop?.isDesktop,
      ),
    ).toBe(true);
    expect(firstOrigin).toMatch(/^http:\/\/127\.0\.0\.1:/);
    expect(new URL(reopened.url()).origin).toMatch(/^http:\/\/127\.0\.0\.1:/);
  } finally {
    if (app) await app.close();
  }
});
