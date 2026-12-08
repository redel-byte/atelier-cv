import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import {
  downloadBytes,
  editHeadline,
  exportDownload,
  openEditor,
} from "./helpers";

test("downloads the current visual resume as an editable Word file without the PDF worker", async ({
  page,
}) => {
  await page.route("**/api/compile*", (route) => route.abort());
  await openEditor(page);
  const headline = "Ingénieure logiciel & données — édition Word";
  await editHeadline(page, headline);
  await page
    .getByRole("button", { name: "Export resume", exact: true })
    .click();
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Word document/ }).click();
  const download = await event;
  expect(download.suggestedFilename()).toMatch(/\.docx$/);
  const parts = unzipSync(await downloadBytes(download));
  const parsed = await page.evaluate(
    (xmlParts) =>
      xmlParts.map(([name, part]) => {
        const xml = new DOMParser().parseFromString(part, "application/xml");
        return {
          name,
          errors: xml.getElementsByTagName("parsererror").length,
          text: [
            ...xml.getElementsByTagNameNS(
              "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
              "t",
            ),
          ].map((node) => node.textContent),
        };
      }),
    Object.entries(parts)
      .filter(([name]) => /\.(?:xml|rels)$/.test(name))
      .map(([name, part]) => [name, strFromU8(part)]),
  );
  for (const part of parsed) expect(part.errors).toBe(0);
  expect(
    parsed.find((part) => part.name === "word/document.xml")?.text,
  ).toContain(headline);
});

test("offers the separate visual resume when the active LaTeX has unsupported edits", async ({
  page,
}) => {
  await page.route("**/api/compile*", (route) => route.abort());
  await openEditor(page);
  await editHeadline(page, "Visual draft for Word");
  await page.getByRole("button", { name: "LaTeX workspace", exact: true }).click();
  const source = page.locator(".cm-content[contenteditable=true]");
  await expect(source).toBeVisible();
  await source.press("Control+End");
  await page.keyboard.insertText(String.raw`\customCommand`);
  await expect(source).toContainText(String.raw`\customCommand`);

  await page
    .getByRole("button", { name: "Export resume", exact: true })
    .click();
  await page.getByRole("button", { name: /^Word document/ }).click();
  await expect(
    page.getByText(/This LaTeX draft has changes Word export cannot read/),
  ).toBeVisible();
  const parts = unzipSync(
    await exportDownload(page, /^Word from visual resume/),
  );
  expect(strFromU8(parts["word/document.xml"])).toContain(
    "Visual draft for Word",
  );
});
