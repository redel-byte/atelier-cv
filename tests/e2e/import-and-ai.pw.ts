import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  exportDownload,
  extractPdf,
  extractedText,
  openAIView,
  openEditor,
  openWorkspace,
} from "./helpers";

test("review an unrelated PDF, reconstruct editable text, change it and export a new PDF", async ({
  page,
  request,
}) => {
  await openEditor(page);
  await openWorkspace(page, "Documents");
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
  const attempts: { useProvider: boolean; github: string; githubMcp: boolean }[] = [];
  await page.route("**/api/ai", async (route) => {
    const request = route.request().postDataJSON();
    attempts.push({
      useProvider: request.useProvider,
      github: request.github,
      githubMcp: request.githubMcp,
    });
    if (request.useProvider) {
      await route.fulfill({ status: 502, json: { error: "Fixture model unavailable" } });
      return;
    }
    await route.continue();
  });
  await openEditor(page);
  const originalTitle = await page
    .getByRole("textbox", { name: "Document title", exact: true })
    .inputValue();
  const originalSummary = await page
    .locator('#resume-paper [data-field="section-summary-body"]')
    .innerText();
  await openWorkspace(page, "AI assistant");
  await openAIView(page, "Job Tailoring");
  await page
    .getByRole("textbox", { name: "Job description", exact: true })
    .fill(
      "Full-stack Python Engineer\nRequired: React, Python, PostgreSQL and Docker. Experience with SQL data services and machine learning. Optional: TypeScript, Terraform and AWS. Must have 8 years experience.",
    );
  await page
    .getByRole("button", { name: "Analyze job description", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Analysis results", exact: true }),
  ).toBeVisible();
  expect(attempts).toEqual([
    { useProvider: true, github: "", githubMcp: false },
    { useProvider: false, github: "", githubMcp: false },
  ]);
  await expect(page.getByText("The configured model could not finish.", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Job description", exact: true }),
  ).toHaveCount(0);
  const assessment = page.getByRole("region", {
    name: "Resume job compatibility",
  });
  await expect(assessment).toBeVisible();
  await page.getByText("Keyword evidence", { exact: true }).click();
  await expect(page.getByText(/Terraform/).last()).toBeVisible();
  await expect(assessment.getByText(/ATS score/i)).toBeVisible();
  await openAIView(page, "Suggestion Review");
  const reject = page.getByRole("button", {
    name: "Reject suggestion",
    exact: true,
  });
  const accept = page.getByRole("button", {
    name: "Accept suggestion",
    exact: true,
  });
  await expect(reject.first()).toBeVisible();
  const count = await accept.count();
  expect(count).toBeGreaterThanOrEqual(2);
  await page.getByText("Supporting evidence", { exact: true }).first().click();
  const firstSuggestion = page.getByRole("article").first();
  await expect(
    firstSuggestion.getByText(originalSummary, { exact: true }),
  ).toBeVisible();
  await expect(
    firstSuggestion.getByRole("heading", { name: "Resume", exact: true }),
  ).toBeVisible();
  await reject.last().click();
  await expect(accept).toHaveCount(count - 1);
  await openWorkspace(page, "Editor");
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).toHaveText(originalSummary);
  await openWorkspace(page, "AI assistant");
  await openAIView(page, "Suggestion Review");
  await accept.first().click();
  await openWorkspace(page, "Editor");
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).not.toHaveText(originalSummary);
  await expect(
    page.getByRole("textbox", { name: "Document title", exact: true }),
  ).toHaveValue(/^Resume Variant — /);
  await openWorkspace(page, "AI assistant");
  await openAIView(page, "Suggestion Review");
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
  await openWorkspace(page, "Editor");
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).toHaveText(originalSummary);
  await openWorkspace(page, "Documents");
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
