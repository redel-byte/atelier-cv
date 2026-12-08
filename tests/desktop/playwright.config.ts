import { defineConfig } from "@playwright/test";
import path from "node:path";

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.desktop.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 150_000,
  expect: { timeout: 25_000 },
  retries: 0,
  outputDir: "../../test-results/desktop",
  reporter: [
    ["list"],
    [
      "html",
      {
        outputFolder: path.resolve(
          __dirname,
          "../../playwright-report/desktop",
        ),
        open: "never",
      },
    ],
    [
      "json",
      {
        outputFile: path.resolve(
          __dirname,
          "../../test-results/desktop-results.json",
        ),
      },
    ],
  ],
});
