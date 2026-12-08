import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { editHeadline, openEditor } from "./helpers";

const qa = path.resolve("output/qa");

test("desktop first-run and edited authoritative PDF preview render without browser errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openEditor(page);
  await page.evaluate(() => document.fonts.ready);
  await mkdir(qa, { recursive: true });
  await expect(page.locator("#resume-paper > section")).toHaveCount(7);
  await page.screenshot({
    path: path.join(qa, "editor-desktop.png"),
    fullPage: true,
  });
  await editHeadline(page, "Développeur logiciel — aperçu PDF vérifié");
  await page.getByRole("button", { name: "PDF preview", exact: true }).click();
  await expect(
    page.locator(".canvas-stage .pdf-page canvas").first(),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".canvas-stage .textLayer").first()).toContainText(
    "aperçu PDF vérifié",
  );
  await page.screenshot({
    path: path.join(qa, "compiled-preview.png"),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("mobile first-run keeps a usable canvas and accessible editing controls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  await page.evaluate(() => document.fonts.ready);
  await mkdir(qa, { recursive: true });
  await page.screenshot({
    path: path.join(qa, "editor-mobile.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await expect(
    page.getByRole("button", { name: "Export resume", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Zoom level", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
