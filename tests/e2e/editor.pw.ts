import { expect, test } from "@playwright/test";
import { unzipSync, strFromU8 } from "fflate";
import {
  exportDownload,
  editHeadline,
  extractPdf,
  extractedText,
  openEditor,
} from "./helpers";

test("direct editing, inspector, reversible styles and project order survive autosave", async ({
  page,
}) => {
  await openEditor(page);
  const title = page.getByRole("textbox", { name: "Job title", exact: true });
  const before = await title.innerText();
  const changed = "Ingénieur logiciel & IA";
  await editHeadline(page, changed);
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(title).toHaveText(before);
  await page.getByRole("button", { name: /^Redo \(/ }).click();
  await expect(title).toHaveText(changed);

  const firstSkill = page.locator('#resume-paper [data-field="skill-1-body"]');
  const originalSkills = await firstSkill.innerText();
  const newSkills = originalSkills + ", TypeScript";
  await firstSkill.click();
  await page
    .getByRole("textbox", { name: "Selected text", exact: true })
    .fill(newSkills);
  await expect(firstSkill).toHaveText(newSkills);
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(firstSkill).toHaveText(originalSkills);
  await page.getByRole("button", { name: /^Redo \(/ }).click();
  await expect(firstSkill).toHaveText(newSkills);

  await page.getByRole("button", { name: "Styles", exact: true }).click();
  await page.getByRole("button", { name: "Use #2F6658", exact: true }).click();
  await expect(page.locator("#resume-paper")).toHaveCSS("--accent", "#2F6658");
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(page.locator("#resume-paper")).toHaveCSS("--accent", "#173B5E");
  await page.getByRole("button", { name: /^Redo \(/ }).click();
  await expect(page.locator("#resume-paper")).toHaveCSS("--accent", "#2F6658");

  const projects = page.locator(
    '#resume-paper [data-section="section-projects"] [data-entry]',
  );
  const firstId = await projects.first().getAttribute("data-entry");
  await projects
    .first()
    .getByRole("textbox", { name: "Entry title", exact: true })
    .click();
  await page.getByRole("button", { name: "Down", exact: true }).click();
  await expect(projects.nth(1)).toHaveAttribute("data-entry", firstId!);
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(projects.first()).toHaveAttribute("data-entry", firstId!);
  await page.getByRole("button", { name: /^Redo \(/ }).click();
  await expect(projects.nth(1)).toHaveAttribute("data-entry", firstId!);

  await expect(
    page.getByText("All changes saved", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(title).toHaveText(changed);
  await expect(firstSkill).toHaveText(newSkills);
  await expect(page.locator("#resume-paper")).toHaveCSS("--accent", "#2F6658");
  await expect(projects.nth(1)).toHaveAttribute("data-entry", firstId!);
});

test("keyboard sorting changes semantic section order and undo restores it", async ({
  page,
}) => {
  await openEditor(page);
  const sections = page.locator("#resume-paper > section");
  const initial = await sections.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-section")),
  );
  const handle = page.getByRole("button", { name: "Drag Profil", exact: true });
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[id^="DndLiveRegion"]')).toContainText(
    "over droppable area section-skills",
  );
  await page.keyboard.press("Space");
  await expect(sections.nth(1)).toHaveAttribute("data-section", initial[0]!);
  await page.keyboard.press("Control+z");
  await expect(sections.first()).toHaveAttribute("data-section", initial[0]!);
  await page.keyboard.press("Control+Shift+z");
  await expect(sections.nth(1)).toHaveAttribute("data-section", initial[0]!);
});

test("typing in the middle of a paragraph retains the caret across a line break", async ({
  page,
}) => {
  await openEditor(page);
  const paragraph = page.locator(
    '#resume-paper [data-field="section-summary-body"]',
  );
  const prefix = "A detailed career summary with verified evidence. ";
  const suffix =
    "The remaining text must stay after the inserted words and line break. ".repeat(
      3,
    );
  await paragraph.dblclick();
  await paragraph.fill(prefix + suffix);
  await paragraph.evaluate((element, offset) => {
    const range = document.createRange();
    range.setStart(element.firstChild!, offset);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  }, prefix.length);
  await page.keyboard.type("Inserted words. ");
  expect(await paragraph.innerText()).toBe(
    prefix + "Inserted words. " + suffix,
  );
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("A new line. ");
  expect(await paragraph.innerText()).toBe(
    prefix + "Inserted words. \nA new line. " + suffix,
  );
  await paragraph.press("Tab");
  await paragraph.click();
  await expect(
    page.getByRole("textbox", { name: "Selected text", exact: true }),
  ).toHaveValue(prefix + "Inserted words. \nA new line. " + suffix);
});

test("pointer dragging a section updates semantic order and supports undo", async ({
  page,
}) => {
  await openEditor(page);
  const sections = page.locator("#resume-paper > section");
  const source = page.getByRole("button", { name: "Drag Profil", exact: true });
  const target = page.locator(".layer-section").nth(1);
  const start = await source.boundingBox();
  const finish = await target.boundingBox();
  expect(start).not.toBeNull();
  expect(finish).not.toBeNull();
  await page.mouse.move(
    start!.x + start!.width / 2,
    start!.y + start!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    start!.x + start!.width / 2,
    start!.y + start!.height / 2 + 10,
    { steps: 2 },
  );
  await expect(source).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(
    finish!.x + finish!.width / 2,
    finish!.y + finish!.height / 2,
    { steps: 10 },
  );
  await expect(page.locator('[id^="DndLiveRegion"]')).toContainText(
    "over droppable area section-skills",
  );
  await page.mouse.up();
  await expect(sections.nth(1)).toHaveAttribute(
    "data-section",
    "section-summary",
  );
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(sections.first()).toHaveAttribute(
    "data-section",
    "section-summary",
  );
});

test("JSON, source ZIP and genuine LaTeX PDF downloads reflect the edited document", async ({
  page,
  request,
}) => {
  await openEditor(page);
  const changed = "Architecte logiciel — export vérifié";
  await editHeadline(page, changed);
  const project = JSON.parse(
    (await exportDownload(page, /^Editable project/)).toString(),
  );
  expect(project.format).toBe("atelier-cv-project");
  expect(project.version).toBe(1);
  expect(project.document.header.headline.text).toBe(changed);

  const source = unzipSync(await exportDownload(page, /^LaTeX \+ assets/));
  expect(Object.keys(source)).toContain("resume.tex");
  expect(strFromU8(source["resume.tex"])).toContain("Architecte logiciel");
  expect(
    JSON.parse(strFromU8(source["resume.json"])).header.headline.text,
  ).toBe(changed);
  const pdf = await exportDownload(page, /^PDF document/);
  const extracted = await extractPdf(request, pdf);
  expect(extractedText(extracted)).toContain(changed);
  expect(extracted.pages[0].width).toBeCloseTo(595.28, 0);
  expect(extracted.pages[0].height).toBeCloseTo(841.89, 0);
  expect(extracted.pages[0].links.length).toBeGreaterThan(0);
});
