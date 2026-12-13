import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { editHeadline, openEditor, openWorkspace } from "./helpers";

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

test("workspace panels and LaTeX divider remain usable at narrow and desktop sizes", async ({
  page,
}) => {
  const qaAfter = path.join(qa, "frontend-after");
  await mkdir(qaAfter, { recursive: true });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openEditor(page);
  await page.evaluate(() => document.fonts.ready);
  const paper = page.locator("#resume-paper");
  const panels = [
    {
      toggle: page.getByRole("button", { name: "Toggle left sidebar" }),
      close: page.getByRole("button", { name: "Close left sidebar" }),
      panel: page.locator(".left-sidebar"),
    },
    {
      toggle: page.getByRole("button", { name: "Toggle right sidebar" }),
      close: page.getByRole("button", { name: "Close right sidebar" }),
      panel: page.locator(".right-sidebar"),
    },
  ];
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
    [1024, 768],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(paper).toBeVisible();
    await expect(page.getByLabel("Zoom level", { exact: true })).toBeVisible();
    if (width > 760) {
      for (const { toggle, panel } of panels) {
        if ((await toggle.getAttribute("aria-expanded")) === "false")
          await toggle.press("Enter");
        await expect(panel).toBeVisible();
      }
    }
    await page.screenshot({ path: path.join(qaAfter, `editor-${width}.png`) });
    for (const { toggle, close, panel } of panels) {
      if ((await toggle.getAttribute("aria-expanded")) === "false")
        await toggle.press("Enter");
      await expect(panel).toBeVisible();
      await close.press("Enter");
      await expect(panel).toBeHidden();
      await expect(toggle).toBeFocused();
      await expect(paper).toBeVisible();
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
  }

  await openWorkspace(page, "LaTeX workspace");
  const divider = page.getByRole("separator", {
    name: "Resize source and PDF panes",
  });
  await expect(divider).toHaveAttribute("aria-orientation", "horizontal");
  await expect(divider).toHaveAttribute("aria-valuenow", "49");
  await divider.press("ArrowDown");
  await expect(divider).toHaveAttribute("aria-valuenow", "52");
  const projectFiles = page.getByRole("button", {
    name: "Toggle project files",
  });
  await expect(projectFiles).toHaveAttribute("aria-expanded", "false");
  await projectFiles.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Project files" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Close project files" })
    .press("Enter");
  await expect(projectFiles).toHaveAttribute("aria-expanded", "false");
  await page.screenshot({ path: path.join(qaAfter, "latex-390.png") });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(divider).toHaveAttribute("aria-orientation", "vertical");
  await divider.press("ArrowRight");
  await expect(divider).toHaveAttribute("aria-valuenow", "54");
  await page.screenshot({ path: path.join(qaAfter, "latex-1440.png") });
});
