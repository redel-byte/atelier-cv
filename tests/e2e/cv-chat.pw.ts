import { expect, test } from "@playwright/test";
import { openEditor } from "./helpers";

test("the main analysis shows GitHub suggestions with independent decisions in the Assistant", async ({
  page,
}) => {
  await page.route("**/api/ai", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      githubMcp: true,
      github: "",
      useProvider: true,
    });
    await route.fulfill({
      json: {
        role: "Full Stack Developer",
        provider: "local",
        coverage: 50,
        keywords: [],
        gaps: [],
        proposals: [],
        warnings: [],
        projects: {
          source: "mcp",
          repositoryCount: 12,
          inspected: 5,
          warnings: [],
          suggestions: ["invoice-demo", "billing-demo"].map((name) => ({
            name,
            id: `candidate/${name}`,
            url: `https://github.com/candidate/${name}`,
            description:
              "Gestion des factures. Technologies du projet : PHP, Laravel et Docker.",
            evidence: ["composer.json dependencies: laravel/framework"],
            technologies: ["PHP", "Laravel", "Docker"],
          })),
        },
      },
    });
  });
  await openEditor(page);
  await page
    .locator(".right-tabs")
    .getByRole("button", { name: /^Assistant/ })
    .click();
  await page
    .getByRole("checkbox", { name: "Use my GitHub repositories via local MCP" })
    .check();
  await page
    .getByRole("textbox", { name: "Job description", exact: true })
    .fill(
      "Full Stack Developer\nWe are looking for Laravel php and Docker experience. Build accessible web interfaces and maintain reliable APIs. AWS is preferred.",
    );
  await page
    .getByRole("button", { name: "Analyze job description", exact: true })
    .click();
  const projects = page.getByRole("region", {
    name: "GitHub project suggestions",
  });
  await expect(projects).toContainText(
    "GitHub MCP inspected 5 of 12 repositories.",
  );
  await expect(
    page.getByRole("region", { name: "AI suggestions", exact: true }),
  ).toHaveCount(0);
  await projects.getByRole("button", { name: "Refuse billing-demo" }).click();
  const margin = page.getByRole("complementary", {
    name: "Suggestion beside your resume",
  });
  await margin.getByText("Project", { exact: true }).click();
  await expect(margin.getByText("invoice-demo", { exact: true })).toBeVisible();
  await margin.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(projects.getByText("Accepted", { exact: true })).toBeVisible();
  await expect(projects.getByText("Refused", { exact: true })).toBeVisible();
  await expect(
    page.locator("#resume-paper").getByText("invoice-demo", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("#resume-paper").getByText("billing-demo", { exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(
    page.locator("#resume-paper").getByText("invoice-demo", { exact: true }),
  ).toHaveCount(0);
});

test("shows GitHub MCP matches when Ollama cannot draft a revision", async ({
  page,
}) => {
  await page.route("**/api/ai/chat", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      githubMcp: true,
      github: "",
    });
    await route.fulfill({
      status: 502,
      json: {
        error: "Ollama could not load the model.",
        catalog: {
          inspected: 2,
          repositoryCount: 5,
          truncated: false,
          warnings: [],
          projects: [
            {
              id: "candidate/private-api",
              name: "private-api",
              url: "https://github.com/candidate/private-api",
              private: true,
              technologies: ["TypeScript"],
            },
          ],
        },
      },
    });
  });
  await openEditor(page);
  await page
    .locator(".right-tabs")
    .getByRole("button", { name: /^Assistant/ })
    .click();
  const useMcp = page.getByRole("checkbox", {
    name: "Use my GitHub repositories via local MCP",
  });
  await useMcp.check();
  await page
    .getByRole("textbox", { name: "Job description", exact: true })
    .fill("Build and maintain backend services with TypeScript.");
  await page
    .getByLabel("Message your CV assistant")
    .fill("Find projects for this job.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".cv-chat").getByRole("alert")).toContainText(
    "Ollama could not load the model.",
  );
  await page.getByText("GitHub repository candidates", { exact: true }).click();
  await expect(page.getByRole("link", { name: "private-api" })).toBeVisible();
  await expect(page.getByText("(private) · TypeScript")).toBeVisible();
  await useMcp.uncheck();
  await expect(page.getByRole("link", { name: "private-api" })).toHaveCount(0);
});

test("chat revisions can be refined, reviewed, applied and undone", async ({
  page,
}) => {
  const requests: Record<string, any>[] = [];
  await page.route("**/api/ai/chat", async (route) => {
    const payload = route.request().postDataJSON();
    requests.push(payload);
    const source = payload.document.sections.find(
      (s: any) => s.type === "summary",
    ).entries[0].body;
    const sourceText =
      "REST API built with Python and PostgreSQL. Docker packaging and integration tests.";
    await route.fulfill({
      json: {
        draft: {
          reply:
            requests.length === 1
              ? "I selected your API project because it demonstrates the backend technologies this role requires."
              : "Here is a more concise introduction with the same supporting evidence.",
          edits: [
            {
              fieldId: source.id,
              after:
                requests.length === 1
                  ? "Développement de services API Python avec PostgreSQL, Docker et tests d’intégration."
                  : "Services API Python et PostgreSQL, avec Docker et tests d’intégration.",
              reason: "Highlight supported backend experience for the role.",
              evidence: [
                { sourceId: "candidate/api-service", quote: sourceText },
              ],
            },
          ],
          projects: [
            {
              repositoryId: "candidate/api-service",
              reason: "Matches Python, SQL and API responsibilities.",
              bullets: [
                "API Python avec stockage PostgreSQL.",
                "Conteneurisation Docker et tests d’intégration.",
              ],
              evidence: [
                { sourceId: "candidate/api-service", quote: sourceText },
              ],
            },
          ],
        },
        sources: [
          {
            id: "candidate/api-service",
            name: "api-service",
            url: "https://github.com/candidate/api-service",
            text: sourceText,
          },
        ],
        catalog: {
          repositoryCount: 20,
          projects: [{ name: "api-service" }],
          truncated: false,
          warnings: [],
        },
      },
    });
  });
  await openEditor(page);
  await page
    .locator(".right-tabs")
    .getByRole("button", { name: /^Assistant/ })
    .click();
  await page
    .getByRole("textbox", { name: "Job description", exact: true })
    .fill(
      "Backend engineer: build Python APIs with PostgreSQL, Docker and integration tests.",
    );
  await page.getByLabel("GitHub profile", { exact: true }).fill("candidate");
  const before = await page
    .locator('#resume-paper [data-field="section-summary-body"]')
    .innerText();
  await page
    .getByLabel("Message your CV assistant")
    .fill(
      "Select my strongest GitHub projects and rewrite my CV professionally.",
    );
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(
    page.getByText("Review your CV revision", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).toHaveText(before);
  await page
    .getByLabel("Message your CV assistant")
    .fill("Make the introduction more concise.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator("#chat-edit-0")).toHaveValue(
    "Services API Python et PostgreSQL, avec Docker et tests d’intégration.",
  );
  expect(requests[1].previousDraft.edits).toHaveLength(1);
  expect(requests[1].messages).toHaveLength(3);
  expect(requests[0].github).toBe("candidate");
  expect(requests[0].jd).toContain("Backend engineer");
  await page
    .locator(".cv-chat-review")
    .screenshot({ path: "output/qa/cv-chat-review.png" });
  await page
    .locator(".cv-chat-review > details")
    .getByRole("button", { name: "Accept", exact: true })
    .click();
  await page
    .locator(".cv-chat-project")
    .getByRole("button", { name: "Accept", exact: true })
    .click();
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).toHaveText(
    "Services API Python et PostgreSQL, avec Docker et tests d’intégration.",
  );
  await expect(
    page.locator("#resume-paper").getByText("api-service", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await page.getByRole("button", { name: /^Undo \(/ }).click();
  await expect(
    page.locator('#resume-paper [data-field="section-summary-body"]'),
  ).toHaveText(before);
  await expect(
    page.locator("#resume-paper").getByText("api-service", { exact: true }),
  ).toHaveCount(0);
});

test("failed chat messages stay available to retry", async ({ page }) => {
  await page.route("**/api/ai/chat", (route) =>
    route.fulfill({
      status: 502,
      json: { error: "The AI provider is unavailable. Try again." },
    }),
  );
  await openEditor(page);
  await page
    .locator(".right-tabs")
    .getByRole("button", { name: /^Assistant/ })
    .click();
  await page
    .getByLabel("Message your CV assistant")
    .fill("Improve my introduction.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".cv-chat").getByRole("alert")).toContainText(
    "provider is unavailable",
  );
  await expect(page.getByLabel("Message your CV assistant")).toHaveValue(
    "Improve my introduction.",
  );
});
