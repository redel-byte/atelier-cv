import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  exportDownload,
  extractPdf,
  extractedText,
  openEditor,
} from "./helpers";

test("review an unrelated PDF, reconstruct editable text, change it and export a new PDF", async ({
  page,
  request,
}) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page
    .getByLabel("Import a file", { exact: true })
    .setInputFiles(path.resolve("fixtures/english_two_column.pdf"));
  await page
    .getByRole("button", { name: "Review reconstruction", exact: true })
    .click();
  await page.getByText(/reconstruction notes$/).click();
  await expect(
    page.getByText(/multiple columns|reading order/i).first(),
  ).toBeVisible();
  await expect(page.locator(".pdf-page canvas").first()).toBeVisible();
  await page
    .getByRole("button", { name: "Use editable reconstruction", exact: true })
    .click();
  const text = page
    .locator("#resume-paper [data-field]")
    .filter({ hasText: "Software engineer building reliable data services" })
    .first();
  await expect(text).toBeVisible();
  await text.click();
  const replacement =
    "Software engineer building reliable data services. Reconstruction workflow verified.";
  await page
    .getByRole("textbox", { name: "Selected text", exact: true })
    .fill(replacement);
  await expect(text).toHaveText(replacement);
  const pdf = await exportDownload(page, /^PDF document/);
  expect(extractedText(await extractPdf(request, pdf))).toContain(
    "Reconstruction workflow verified.",
  );
});

test("JD analysis exposes evidence and gaps, supports reject/accept and preserves the original variant", async ({
  page,
}) => {
  await page.route("**/api/ai", async (route) => {
    const input = route.request().postDataJSON();
    const response = await route.fetch({
      postData: { ...input, github: "", useProvider: false },
    });
    await route.fulfill({ response });
  });
  await openEditor(page);
  const originalTitle = await page
    .getByRole("textbox", { name: "Document title", exact: true })
    .inputValue();
  const originalSummary = await page
    .locator('#resume-paper [data-field="section-summary-body"]')
    .innerText();
  await page
    .locator(".right-tabs")
    .getByRole("button", { name: /^Assistant/ })
    .click();
  await page
    .getByRole("textbox", { name: "Job description", exact: true })
    .fill(
      "Full-stack Python Engineer\nRequired: React, Python, PostgreSQL and Docker. Experience with SQL data services and machine learning. Optional: TypeScript, Terraform and AWS. Must have 8 years experience.",
    );
  await page
    .getByRole("button", { name: "Analyze job description", exact: true })
    .click();
  await page.getByText("Resume assessment", { exact: true }).click();
  await page.getByText("Keyword evidence", { exact: true }).click();
  await expect(page.getByText(/Terraform/).last()).toBeVisible();
  await expect(page.getByText(/heuristic|ATS ranking/i).first()).toBeVisible();
  const reject = page.getByRole("button", {
    name: "Refuse suggestion",
    exact: true,
  });
  const accept = page.getByRole("button", {
    name: "Accept suggestion",
    exact: true,
  });
  await expect(reject.first()).toBeVisible();
  const count = await accept.count();
  expect(count).toBeGreaterThanOrEqual(2);
  await page
    .getByText("Current wording and evidence", { exact: true })
    .first()
    .click();
  await expect(
    page.getByText(originalSummary, { exact: true }).last(),
  ).toBeVisible();
  await reject.last().click();
  await expect(accept).toHaveCount(count - 1);
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).toHaveText(originalSummary);
  await accept.first().click();
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).not.toHaveText(originalSummary);
  await expect(
    page.getByRole("textbox", { name: "Document title", exact: true }),
  ).toHaveValue(/^Resume Variant — /);
  await page.getByRole("button", { name: "Compare PDF", exact: true }).click();
  const compare = page.getByRole("dialog", {
    name: "Original and tailored",
    exact: true,
  });
  await expect(compare.locator("canvas")).toHaveCount(2, { timeout: 60_000 });
  await expect(compare.locator(".textLayer").first()).toContainText(
    originalSummary.slice(0, 30),
  );
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).toHaveText(originalSummary);
  await page
    .getByRole("button", { name: "My resumes", exact: true })
    .first()
    .click();
  const resumes = page.locator(".documents-list > button");
  await expect(resumes).toHaveCount(2);
  await resumes
    .filter({ has: page.getByText(originalTitle, { exact: true }) })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Document title", exact: true }),
  ).toHaveValue(originalTitle);
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).toHaveText(originalSummary);
});
