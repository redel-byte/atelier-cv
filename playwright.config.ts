import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { chromium, defineConfig, devices } from "@playwright/test";

const reportDir = path.resolve(__dirname, "output/playwright/browser");

function chromiumExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE)
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  if (existsSync(chromium.executablePath())) return undefined;
  // Desktop workspaces may already provide a nearby Chromium revision. Prefer
  // it to downloading another browser; an explicit environment value wins.
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA)
    return undefined;
  const root = path.join(process.env.LOCALAPPDATA, "ms-playwright");
  if (!existsSync(root)) return undefined;
  const installed = readdirSync(root)
    .filter((name) => /^chromium_headless_shell-\d+$/.test(name))
    .sort((a, b) => Number(b.split("-").at(-1)) - Number(a.split("-").at(-1)));
  return installed
    .map((name) =>
      path.join(
        root,
        name,
        "chrome-headless-shell-win64",
        "chrome-headless-shell.exe",
      ),
    )
    .find(existsSync);
}

export default defineConfig({
  testDir: "./tests/e2e",
  // Keep browser tests separate from Vitest's default *.test / *.spec pattern.
  testMatch: "**/*.pw.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ["list"],
    ["html", { outputFolder: path.join(reportDir, "report"), open: "never" }],
    ["json", { outputFile: path.join(reportDir, "results.json") }],
  ],
  outputDir: path.join(reportDir, "artifacts"),
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    viewport: { width: 1600, height: 1100 },
    acceptDownloads: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
    launchOptions: { executablePath: chromiumExecutable() },
  },
  // Start the web app and worker explicitly. This also permits testing the
  // production build, Docker Compose, or a remote self-hosted instance.
});
