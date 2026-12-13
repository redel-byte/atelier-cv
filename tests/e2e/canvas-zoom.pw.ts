import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { openEditor } from "./helpers";

const zoomLevel = (page: Page) =>
  page.getByLabel("Zoom level", { exact: true });
const currentZoom = async (page: Page) =>
  Number(await zoomLevel(page).inputValue());

async function settleWheel(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function canvasPoint(page: Page) {
  const box = await page.locator(".canvas-scroll").boundingBox();
  expect(box).not.toBeNull();
  return { x: box!.x + box!.width * 0.68, y: box!.y + box!.height * 0.58 };
}

// Zoom and navigation do not require a running LaTeX worker. Use an actual
// checked-in PDF so PDF rendering is still exercised in the browser.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const pdf = await readFile(path.resolve("fixtures/example_resume.pdf"));
  await page.route(/\/api\/compile(?:-source)?$/, (route) =>
    route.fulfill({
      json: { pdf: pdf.toString("base64"), pages: 1, warnings: [], tex: "" },
    }),
  );
});

test("mouse wheel enlarges only the resume and leaves sidebar scrolling alone", async ({
  page,
}) => {
  await openEditor(page);
  const chrome = page.locator(".topbar");
  const sidebar = page.locator(".left-sidebar");
  const chromeBefore = await chrome.boundingBox();
  const sidebarBefore = await sidebar.boundingBox();
  const paper = page.locator("#resume-paper");
  const paperBefore = await paper.boundingBox();
  const initial = await currentZoom(page);
  const point = await canvasPoint(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, -120);
  await expect.poll(() => currentZoom(page)).toBeGreaterThan(initial);
  const enlarged = await currentZoom(page);
  expect((await paper.boundingBox())!.width).toBeGreaterThan(
    paperBefore!.width,
  );
  expect(await chrome.boundingBox()).toEqual(chromeBefore);
  expect(await sidebar.boundingBox()).toEqual(sidebarBefore);
  expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);

  await page.mouse.wheel(0, 120);
  await expect.poll(() => currentZoom(page)).toBeLessThan(enlarged);
  const reduced = await currentZoom(page);
  await sidebar.hover({ position: { x: 30, y: 100 } });
  await page.mouse.wheel(0, -240);
  await settleWheel(page);
  await expect(zoomLevel(page)).toHaveValue(String(reduced));
});

test("wheel zoom keeps the document point beneath the cursor while scrolled", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 850 });
  await openEditor(page);
  await zoomLevel(page).selectOption("125");
  await page.locator(".canvas-scroll").evaluate((element) => {
    element.scrollLeft = 180;
    element.scrollTop = 260;
  });
  const point = await canvasPoint(page);
  await page.mouse.move(point.x, point.y);

  for (const delta of [-80, 80]) {
    const before = await page.locator(".canvas-stage").boundingBox();
    const zoomBefore = await currentZoom(page);
    const scaleBefore = await page
      .locator(".paper-transform")
      .evaluate(
        (element) =>
          new DOMMatrixReadOnly(getComputedStyle(element).transform).a,
      );
    const documentPoint = {
      x: (point.x - before!.x) / scaleBefore,
      y: (point.y - before!.y) / scaleBefore,
    };
    await page.mouse.wheel(0, delta);
    await expect.poll(() => currentZoom(page)).not.toBe(zoomBefore);
    await settleWheel(page);
    const after = await page.locator(".canvas-stage").boundingBox();
    // Read the exact transform scale rather than the rounded percentage label.
    const scaleAfter = await page
      .locator(".paper-transform")
      .evaluate(
        (element) =>
          new DOMMatrixReadOnly(getComputedStyle(element).transform).a,
      );
    expect(
      Math.abs(after!.x + documentPoint.x * scaleAfter - point.x),
    ).toBeLessThan(2);
    expect(
      Math.abs(after!.y + documentPoint.y * scaleAfter - point.y),
    ).toBeLessThan(2);
  }
});

test("wheel limits, horizontal scrolling and existing zoom controls remain usable", async ({
  page,
}) => {
  await openEditor(page);
  await zoomLevel(page).selectOption("150");
  let point = await canvasPoint(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, -1200);
  await settleWheel(page);
  await expect(zoomLevel(page)).toHaveValue("150");

  await page.mouse.wheel(180, 0);
  await settleWheel(page);
  await expect(zoomLevel(page)).toHaveValue("150");
  await zoomLevel(page).selectOption("30");
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, 1200);
  await settleWheel(page);
  await expect(zoomLevel(page)).toHaveValue("30");

  await zoomLevel(page).selectOption("75");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(zoomLevel(page)).toHaveValue("85");
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect(zoomLevel(page)).toHaveValue("75");
  await page.getByRole("button", { name: "Fit page", exact: true }).click();
  expect(await currentZoom(page)).toBeGreaterThan(0);
  expect(await currentZoom(page)).toBeLessThanOrEqual(100);
  const fitted = await currentZoom(page);
  point = await canvasPoint(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, -120);
  await expect.poll(() => currentZoom(page)).toBeGreaterThan(fitted);
});

test("short-window Fit page stays fitted on wheel down and Control-wheel zoom stays on canvas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1485, height: 570 });
  await openEditor(page);
  await page.getByRole("button", { name: "Fit page", exact: true }).click();
  const fitted = await currentZoom(page);
  expect(fitted).toBeLessThan(30);
  const paper = page.locator("#resume-paper");
  const fittedWidth = (await paper.boundingBox())!.width;
  const point = await canvasPoint(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, 120);
  await settleWheel(page);
  expect(await currentZoom(page)).toBeLessThanOrEqual(fitted);
  expect((await paper.boundingBox())!.width).toBeLessThanOrEqual(fittedWidth);
  await page.mouse.wheel(0, -120);
  await expect.poll(() => currentZoom(page)).toBeGreaterThan(fitted);

  const chrome = page.locator(".topbar");
  const chromeBefore = await chrome.boundingBox();
  const initial = await currentZoom(page);
  await page.keyboard.down("Control");
  try {
    await page.mouse.wheel(0, -120);
  } finally {
    await page.keyboard.up("Control");
  }
  await expect.poll(() => currentZoom(page)).toBeGreaterThan(initial);
  expect(await chrome.boundingBox()).toEqual(chromeBefore);
  expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);
});

test("middle mouse dragging pans the enlarged resume without blocking text editing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 850 });
  await openEditor(page);
  await zoomLevel(page).selectOption("150");
  const surface = page.locator(".canvas-scroll");
  await surface.evaluate((element) => {
    element.scrollLeft = 120;
    element.scrollTop = 180;
  });
  const before = await surface.evaluate((element) => ({
    x: element.scrollLeft,
    y: element.scrollTop,
  }));
  const point = await canvasPoint(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(point.x - 75, point.y - 95, { steps: 8 });
  await page.mouse.up({ button: "middle" });
  await expect
    .poll(() => surface.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(before.x + 50);
  await expect
    .poll(() => surface.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(before.y + 70);

  await surface.evaluate((element) => {
    element.scrollLeft = 0;
    element.scrollTop = 0;
  });
  const headline = page.getByRole("textbox", {
    name: "Job title",
    exact: true,
  });
  await headline.dblclick();
  await expect(headline).toHaveAttribute("contenteditable", "true");
  await headline.fill("Mouse zoom still allows editing");
  await headline.press("Tab");
  await expect(headline).toHaveText("Mouse zoom still allows editing");
});

test("PDF preview uses the same mouse zoom without rescaling editor chrome", async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole("button", { name: "PDF preview", exact: true }).click();
  const pdf = page.locator(".canvas-stage .pdf-page").first();
  await expect(pdf.locator("canvas")).toBeVisible();
  const before = await pdf.boundingBox();
  const initial = await currentZoom(page);
  const point = await canvasPoint(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, -120);
  await expect.poll(() => currentZoom(page)).toBeGreaterThan(initial);
  await expect
    .poll(async () => (await pdf.boundingBox())!.width)
    .toBeGreaterThan(before!.width);
  await page
    .getByRole("button", { name: "Visual canvas", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Job title", exact: true }),
  ).toBeVisible();
});
