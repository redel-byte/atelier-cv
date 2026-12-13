import { defineConfig } from "@playwright/test";
import path from "node:path";

const reportDir = path.resolve(__dirname, "../../output/playwright/desktop");

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.desktop.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 150_000,
  expect: { timeout: 25_000 },
  retries: 0,
  outputDir: path.join(reportDir, "artifacts"),
  reporter: [
    ["list"],
    [
      "html",
      { outputFolder: path.join(reportDir, "report"), open: "never" },
    ],
    [
      "json",
      { outputFile: path.join(reportDir, "results.json") },
    ],
  ],
});
