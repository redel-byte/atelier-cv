import { expect, test } from "@playwright/test";
import { editHeadline, openAIView, openEditor, openWorkspace } from "./helpers";

test("keyboard navigation opens settings and restores focus after closing import", async ({
  page,
}) => {
  await openEditor(page);
  const navigation = page.getByRole("navigation", { name: "Workspaces" });
  const settings = navigation.getByRole("button", { name: "Settings" });
  await settings.focus();
  await expect(settings).toBeFocused();
  await settings.press("Enter");
  await expect(settings).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeVisible();

  const appearance = page.getByRole("button", {
    name: "General and appearance",
    exact: true,
  });
  await appearance.press("Enter");
  await page
    .getByRole("combobox", { name: "Interface theme" })
    .selectOption("dark");
  await expect(page.locator(".studio")).toHaveClass(/dark-ui/);
  await page
    .getByRole("button", { name: "Artificial intelligence" })
    .press("Enter");
  await expect(
    page.getByRole("heading", { name: "AI provider settings", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Privacy and local data" })
    .press("Enter");
  await expect(
    page.getByRole("button", { name: "Back up current project" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to workspace" }).press("Enter");
  await expect(
    navigation.getByRole("button", { name: "Editor", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#resume-paper")).toBeVisible();

  await navigation.getByRole("button", { name: "Documents" }).press("Enter");
  await expect(
    page.getByRole("heading", { name: "Documents", exact: true }),
  ).toBeVisible();
  const importResume = page.getByRole("button", {
    name: "Import",
    exact: true,
  });
  await importResume.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(importResume).toBeFocused();

  await navigation.getByRole("button", { name: "AI assistant" }).press("Enter");
  const tablist = page.getByRole("tablist", { name: "AI workflows" });
  const chat = tablist.getByRole("tab", { name: "Chat", exact: true });
  const tailoring = tablist.getByRole("tab", {
    name: "Job Tailoring",
    exact: true,
  });
  const review = tablist.getByRole("tab", {
    name: "Suggestion Review",
    exact: true,
  });
  await chat.press("ArrowRight");
  await expect(tailoring).toBeFocused();
  await expect(tailoring).toHaveAttribute("aria-selected", "true");
  await tailoring.press("End");
  await expect(review).toBeFocused();
  await expect(review).toHaveAttribute("aria-selected", "true");
});

test("documents keep renamed copies separate across reloads", async ({
  page,
}) => {
  await openEditor(page);
  const title = page.getByRole("textbox", {
    name: "Document title",
    exact: true,
  });
  const originalName = await title.inputValue();
  const originalHeadline = "Cloud systems engineer";
  const editedHeadline = "Database engineering lead";
  await editHeadline(page, originalHeadline);

  await openWorkspace(page, "Documents");
  await page.getByRole("button", { name: "Duplicate current resume" }).click();
  await expect(title).toHaveValue(`${originalName} — Copy`);
  await title.fill("Database engineer application");
  await editHeadline(page, editedHeadline);
  await expect(
    page.getByText("All changes saved", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(title).toHaveValue("Database engineer application");
  const headline = page.getByRole("textbox", {
    name: "Job title",
    exact: true,
  });
  await expect(headline).toHaveText(editedHeadline);

  await openWorkspace(page, "Documents");
  const documents = page.getByRole("main", { name: "Documents", exact: true });
  await documents
    .getByRole("button", { name: new RegExp(originalName) })
    .click();
  await expect(title).toHaveValue(originalName);
  await expect(headline).toHaveText(originalHeadline);
});

test("GitHub preferences can be reused without opting into evidence implicitly", async ({
  page,
}) => {
  const payloads: Array<{
    github: string;
    githubMcp: boolean;
    jd: string;
    messages: { role: string; content: string }[];
    previousDraft?: unknown;
  }> = [];
  const projectEvidence = "The service processes telemetry in Go.";
  await page.route("**/api/ai/chat", async (route) => {
    payloads.push(route.request().postDataJSON());
    const withEvidence = payloads.length === 2;
    await route.fulfill({
      json: {
        draft: {
          reply: withEvidence
            ? projectEvidence
            : "Review the existing document facts.",
          edits: [],
          projects: withEvidence
            ? [
                {
                  repositoryId: "workspace-fixture/telemetry",
                  reason: "Shows documented service experience.",
                  bullets: [projectEvidence],
                  evidence: [
                    {
                      sourceId: "workspace-fixture/telemetry",
                      quote: projectEvidence,
                    },
                  ],
                },
              ]
            : [],
        },
        sources: withEvidence
          ? [
              {
                id: "workspace-fixture/telemetry",
                name: "telemetry",
                url: "https://github.com/workspace-fixture/telemetry",
                text: projectEvidence,
              },
            ]
          : [],
        model: "workspace-fixture",
      },
    });
  });
  await openEditor(page);
  await openWorkspace(page, "Settings");
  await page.getByRole("button", { name: "Integrations", exact: true }).click();
  await page
    .getByRole("textbox", { name: "GitHub profile", exact: true })
    .fill("https://github.com/workspace-fixture");
  await page
    .getByRole("button", { name: "Save GitHub preferences", exact: true })
    .click();
  await expect(
    page.getByText("GitHub preferences saved on this device."),
  ).toBeVisible();
  await page.reload();
  await openWorkspace(page, "AI assistant");

  const message = page.getByLabel("Message your CV assistant");
  const log = page.getByRole("log", { name: "CV conversation" });
  await expect(
    page.getByRole("textbox", { name: "Job description" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "GitHub profile" }),
  ).toHaveCount(0);
  await message.fill("Check my existing experience first.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(log).toContainText("Review the existing document facts.");
  expect(payloads[0]).toMatchObject({ github: "", githubMcp: false, jd: "" });

  await openAIView(page, "Job Tailoring");
  const jd = page.getByRole("textbox", {
    name: "Job description",
    exact: true,
  });
  const job =
    "Platform engineer with experience implementing dependable storage services.";
  await jd.fill(job);
  await openAIView(page, "Evidence & Context");
  await expect(
    page.getByRole("textbox", { name: "GitHub profile", exact: true }),
  ).toHaveValue("workspace-fixture");
  const chatEvidence = page.getByRole("checkbox", {
    name: "Include GitHub evidence in chat",
    exact: true,
  });
  const tailoringEvidence = page.getByRole("checkbox", {
    name: "Include GitHub evidence in job analysis",
    exact: true,
  });
  await expect(chatEvidence).not.toBeChecked();
  await expect(tailoringEvidence).not.toBeChecked();
  await chatEvidence.check();
  await expect(tailoringEvidence).not.toBeChecked();
  await openAIView(page, "Job Tailoring");
  await expect(jd).toHaveValue(job);
  await openAIView(page, "Chat");
  await expect(log).toContainText("Check my existing experience first.");
  await message.fill("Find relevant public portfolio projects.");
  await openWorkspace(page, "Editor");
  await openWorkspace(page, "AI assistant");
  await expect(message).toHaveValue("Find relevant public portfolio projects.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(log).toContainText("Find relevant public portfolio projects.");
  await expect.poll(() => payloads.length).toBe(2);
  expect(payloads[1]).toMatchObject({
    github: "workspace-fixture",
    githubMcp: false,
  });
  await expect(log).toContainText(projectEvidence);
  await expect(
    page.getByRole("button", { name: "Review 1 suggestion", exact: true }),
  ).toBeVisible();

  await openAIView(page, "Evidence & Context");
  await chatEvidence.uncheck();
  await openAIView(page, "Chat");
  const localPrompt = "Focus on the document without repository evidence.";
  await message.fill(localPrompt);
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.poll(() => payloads.length).toBe(3);
  expect(payloads[2]).toMatchObject({
    github: "",
    githubMcp: false,
    messages: [{ role: "user", content: localPrompt }],
  });
  expect(payloads[2].previousDraft).toBeUndefined();
});
