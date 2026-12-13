import { expect, test } from "@playwright/test";
import { unzipSync, strFromU8 } from "fflate";
import { exportDownload, openEditor, openWorkspace } from "./helpers";

test("global styles can be reset independently of page setup", async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Styles", exact: true }).click();
  const paperSize = page.getByRole("combobox", { name: "Paper size" });
  const font = page.getByRole("combobox", { name: "Font family" });
  const starterSize = await paperSize.inputValue();
  const starterFont = await font.inputValue();
  await paperSize.selectOption("Letter");
  await font.selectOption("Helvetica");
  await page.getByRole("button", { name: "Reset styles", exact: true }).click();
  await expect(font).toHaveValue(starterFont);
  await expect(paperSize).toHaveValue("Letter");
  await font.selectOption("Helvetica");
  await page
    .getByRole("button", { name: "Reset page and styles", exact: true })
    .click();
  await expect(paperSize).toHaveValue(starterSize);
  await expect(font).toHaveValue(starterFont);
});

test("photo upload, fit, dimensions and source package preserve an actual image asset", async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Assets", exact: true }).click();
  // A generated 2×2 PNG whose chunk checksums have been verified.
  const pixel = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFUlEQVR4nGMUt477z8DAwMAEIkAYABjhAbP/jnevAAAAAElFTkSuQmCC",
    "base64",
  );
  await page.getByLabel("Profile photo file", { exact: true }).setInputFiles({
    name: "test-photo.png",
    mimeType: "image/png",
    buffer: pixel,
  });
  await expect(
    page
      .locator("#resume-paper")
      .getByRole("img", { name: "Profile", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("spinbutton", { name: "Photo dimensions", exact: true })
    .fill("24");
  await page.getByLabel("Photo fit", { exact: true }).selectOption("cover");
  await expect(page.locator("#resume-paper .resume-photo img")).toHaveCSS(
    "object-fit",
    "cover",
  );
  const source = unzipSync(await exportDownload(page, /^LaTeX \+ assets/));
  expect(source["photo.png"]).toBeTruthy();
  expect(source["photo.png"].byteLength).toBeGreaterThan(50);
  const document = JSON.parse(strFromU8(source["resume.json"]));
  expect(document.header.photoSizeMm).toBe(24);
  expect(document.header.photoFit).toBe("cover");
  expect(document.header.photoAssetId).toBe(document.assets[0].id);
  await page
    .getByRole("checkbox", { name: "Show photo", exact: true })
    .uncheck();
  await expect(page.locator("#resume-paper .resume-photo")).toHaveCount(0);
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(page.locator("#resume-paper .resume-photo")).toBeVisible();
});

test("custom sections, free canvas locking and keyboard snapping update canonical geometry", async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Add section", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "Add a section",
    exact: true,
  });
  await dialog
    .getByRole("textbox", { name: "New section title", exact: true })
    .fill("Certifications");
  await dialog
    .getByLabel("Section type", { exact: true })
    .selectOption("certificates");
  await dialog
    .getByRole("button", { name: "Add section", exact: true })
    .click();
  await expect(page.locator("#resume-paper > section")).toHaveCount(8);
  await expect(
    page
      .locator("#resume-paper")
      .getByRole("textbox", { name: "Section heading", exact: true })
      .last(),
  ).toHaveText("Certifications");
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(page.locator("#resume-paper > section")).toHaveCount(7);

  await page
    .getByLabel("Layout mode", { exact: true })
    .selectOption("freeform");
  const firstLayer = page
    .locator(".layer-section")
    .first()
    .locator("> .layer-row .layer-name");
  await firstLayer.click();
  await expect(
    page.getByRole("spinbutton", { name: "X position", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("checkbox", { name: "Lock position", exact: true })
    .uncheck();
  await page
    .getByRole("spinbutton", { name: "X position", exact: true })
    .fill("12");
  await firstLayer.click();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("spinbutton", { name: "X position", exact: true }),
  ).toHaveValue("12.5");
  const project = JSON.parse(
    (await exportDownload(page, /^Editable project/)).toString(),
  );
  expect(project.document.layout.mode).toBe("freeform");
  expect(project.document.layout.nodes[0]).toMatchObject({
    xMm: 12.5,
    locked: false,
  });
  await page
    .getByLabel("Layout mode", { exact: true })
    .selectOption("structured");
  await expect(page.locator("#resume-paper")).not.toHaveClass(/freeform/);
});

test("reimporting a project remaps document and photo IDs without overwriting the original", async ({
  page,
}) => {
  await openEditor(page);
  const pixel = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFUlEQVR4nGMUt477z8DAwMAEIkAYABjhAbP/jnevAAAAAElFTkSuQmCC",
    "base64",
  );
  await page.getByLabel("Profile photo file", { exact: true }).setInputFiles({
    name: "original-photo.png",
    mimeType: "image/png",
    buffer: pixel,
  });
  await expect(page.locator("#resume-paper .resume-photo img")).toBeVisible();
  const original = JSON.parse(
    (await exportDownload(page, /^Editable project/)).toString(),
  );
  const originalId = original.document.id;
  const originalPhotoId = original.document.header.photoAssetId;
  const originalPhoto = original.assets[0].data;
  const incoming = structuredClone(original);
  const replacementPhoto = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#2F6658";
    context.fillRect(0, 0, 2, 2);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  expect(replacementPhoto).not.toBe(originalPhoto);
  incoming.document.metadata.title = "Imported collision copy";
  incoming.document.header.headline.text = "Imported project kept separate";
  // Deliberately retain all exported IDs and replace only the asset bytes.
  incoming.assets[0].data = replacementPhoto;
  await openWorkspace(page, "Documents");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Import a file", { exact: true }).setInputFiles({
    name: "same-ids.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(incoming)),
  });
  await page
    .getByRole("button", { name: "Review reconstruction", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Use editable reconstruction", exact: true })
    .click();
  await expect(page.locator(".import-modal")).toHaveCount(0);
  await expect(
    page
      .locator("#resume-paper")
      .getByRole("textbox", { name: "Job title", exact: true }),
  ).toHaveText(incoming.document.header.headline.text);
  const imported = JSON.parse(
    (await exportDownload(page, /^Editable project/)).toString(),
  );
  expect(imported.document.id).not.toBe(originalId);
  expect(imported.document.header.photoAssetId).not.toBe(originalPhotoId);
  expect(imported.assets[0].id).toBe(imported.document.header.photoAssetId);
  expect(imported.assets[0].data).toBe(replacementPhoto);
  await openWorkspace(page, "Documents");
  const resumes = page.locator(".documents-list > button");
  await expect(resumes).toHaveCount(2);
  await resumes
    .filter({
      has: page.getByText(original.document.metadata.title, { exact: true }),
    })
    .click();
  const restored = JSON.parse(
    (await exportDownload(page, /^Editable project/)).toString(),
  );
  expect(restored.document.id).toBe(originalId);
  expect(restored.document.header.headline.text).toBe(
    original.document.header.headline.text,
  );
  expect(restored.document.header.photoAssetId).toBe(originalPhotoId);
  expect(restored.assets[0].data).toBe(originalPhoto);
});
