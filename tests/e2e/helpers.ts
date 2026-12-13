import { readFile } from "node:fs/promises";
import {
  expect,
  type APIRequestContext,
  type Download,
  type Page,
} from "@playwright/test";
import type { ExtractedPdf } from "../../src/lib/import";
import type { ResumeDocument } from "../../src/lib/schema";

export async function openEditor(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("textbox", { name: "Job title", exact: true }),
  ).toBeVisible();
}

export async function openWorkspace(
  page: Page,
  name:
    "Documents" | "Editor" | "LaTeX workspace" | "AI assistant" | "Settings",
) {
  await page
    .getByRole("navigation", { name: "Workspaces", exact: true })
    .getByRole("button", { name, exact: true })
    .click();
}

export async function openAIView(
  page: Page,
  name: "Chat" | "Job Tailoring" | "Evidence & Context" | "Suggestion Review",
) {
  await page.getByRole("tab", { name, exact: true }).click();
}

export async function editHeadline(page: Page, value: string) {
  const field = page.getByRole("textbox", { name: "Job title", exact: true });
  await field.dblclick();
  await expect(field).toHaveAttribute("contenteditable", "true");
  await field.fill(value);
  await field.press("Tab");
  await expect(field).toHaveText(value);
}

export async function downloadBytes(download: Download): Promise<Buffer> {
  expect(await download.failure()).toBeNull();
  const file = await download.path();
  expect(file).toBeTruthy();
  return readFile(file!);
}

export async function clickDownload(page: Page, name: string | RegExp) {
  const event = page.waitForEvent("download");
  await page
    .getByRole("button", { name, exact: typeof name === "string" })
    .click();
  return downloadBytes(await event);
}

export async function exportDownload(page: Page, name: RegExp) {
  await page
    .getByRole("button", { name: "Export resume", exact: true })
    .click();
  const event = page.waitForEvent("download");
  await page.locator(".export-menu").getByRole("button", { name }).click();
  return downloadBytes(await event);
}

export async function extractPdf(
  request: APIRequestContext,
  bytes: Buffer,
): Promise<ExtractedPdf> {
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  const response = await request.post("/api/import", {
    data: bytes,
    headers: { "content-type": "application/pdf" },
    timeout: 60_000,
  });
  expect(
    response.ok(),
    `PDF extraction returned HTTP ${response.status()}`,
  ).toBe(true);
  return response.json() as Promise<ExtractedPdf>;
}

export function extractedText(extracted: ExtractedPdf) {
  return extracted.pages.flatMap((p) => p.lines.map((l) => l.text)).join("\n");
}

export async function compile(
  request: APIRequestContext,
  document: ResumeDocument,
) {
  const response = await request.post("/api/compile", {
    data: { document, assets: [] },
    timeout: 70_000,
  });
  const result = (await response.json()) as {
    pdf?: string;
    tex?: string;
    pages?: number;
    warnings?: string[];
    error?: string;
  };
  expect(
    response.ok(),
    result.error ?? `Compilation returned HTTP ${response.status()}`,
  ).toBe(true);
  expect(result.pdf).toBeTruthy();
  return {
    pdf: Buffer.from(result.pdf!, "base64"),
    tex: result.tex!,
    pages: result.pages!,
    warnings: result.warnings!,
  };
}
