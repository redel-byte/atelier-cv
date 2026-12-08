// Deliberately separate from CI: this check loads an installed local model.
const { _electron, expect } = require("@playwright/test");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");

const base = "http://127.0.0.1:11434";
const model = process.env.ATELIER_OLLAMA_MODEL || "qwen3:8b";
const output = path.resolve("output/qa");
const sparseCase = process.env.ATELIER_OLLAMA_CASE === "sparse-ml";
const axesCase = process.env.ATELIER_OLLAMA_CASE === "axes";
const evidencePrefix = sparseCase
  ? "ollama-tailoring-live"
  : axesCase
    ? "ollama-axes-live"
    : "ollama-live";
const resultFile = path.join(output, `${evidencePrefix}-result.json`);
const evidence = {
  startedAt: new Date().toISOString(),
  endpoint: base,
  model,
  fixture: "Fresh isolated Windows profile; fictional Alex Morgan resume only",
  originalUnchanged: null,
  screenshot: null,
};

async function json(endpoint, options = {}, timeout = 10_000) {
  const response = await fetch(`${base}${endpoint}`, {
    ...options,
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok)
    throw Error(`Local Ollama ${endpoint} returned HTTP ${response.status}.`);
  return response.json();
}

const normalized = (text) =>
  text
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[\s\u00ad\-–—]+/g, "");

async function run() {
  if (process.env.ATELIER_RUN_OLLAMA_SMOKE !== "1") {
    console.error(
      "Not run. Set ATELIER_RUN_OLLAMA_SMOKE=1 explicitly after other builds/tests finish. This opt-in check loads a local 8B model.",
    );
    process.exitCode = 2;
    return;
  }
  await fs.mkdir(output, { recursive: true });
  const manifest = JSON.parse(await fs.readFile("package.json", "utf8"));
  const executablePath = path.resolve(
    process.env.ATELIER_DESKTOP_EXE || "release/win-unpacked/Atelier CV.exe",
  );
  await fs.access(executablePath);
  evidence.expectedVersion = manifest.version;
  evidence.freePhysicalMemoryMb = Math.round(os.freemem() / 1024 / 1024);
  const tags = await json("/api/tags");
  if (
    !tags.models?.some((entry) => entry.name === model || entry.model === model)
  )
    throw Error(
      `The chosen model (${model}) is not installed. No model was downloaded.`,
    );
  const initial = await json("/api/ps");
  const initialNames = (initial.models || []).map(
    (entry) => entry.name || entry.model,
  );
  evidence.initialLoadedModels = initialNames;
  if (initialNames.some((name) => name !== model))
    throw Error(
      "Another Ollama model is in use. Wait until the service is idle before running this check.",
    );
  if (os.freemem() < 3 * 1024 * 1024 * 1024)
    throw Error(
      "Insufficient free physical memory for an 8B smoke check. No inference was started.",
    );

  const profile = await fs.mkdtemp(
    path.join(os.tmpdir(), "atelier-ollama-live-"),
  );
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([, value]) => typeof value === "string",
    ),
  );
  env.ATELIER_USER_DATA_DIR = profile;
  for (const key of Object.keys(env))
    if (
      /^(AI_BASE_URL|AI_MODEL|AI_API_KEY|AI_PROVIDER|ELECTRON_RUN_AS_NODE|NODE_OPTIONS)$/i.test(
        key,
      )
    )
      delete env[key];
  let app;
  let window;
  let original;
  let inferenceAttempted = false;
  try {
    console.log(
      `Opening packaged ${manifest.version} in an isolated fictional profile.`,
    );
    app = await _electron.launch({
      executablePath,
      args: [],
      cwd: process.cwd(),
      env,
      chromiumSandbox: true,
      timeout: 90_000,
    });
    const application = await app.evaluate(({ app: nativeApp }) => ({
      packaged: nativeApp.isPackaged,
      version: nativeApp.getVersion(),
    }));
    expect(application.packaged).toBe(true);
    expect(application.version).toBe(manifest.version);
    evidence.applicationVersion = application.version;
    window = await app.firstWindow();
    window.setDefaultTimeout(30_000);
    await expect(
      window.getByRole("textbox", { name: "Document title", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      window.getByRole("textbox", { name: "Full name", exact: true }),
    ).toHaveText("ALEX MORGAN", { timeout: 30_000 });
    await expect
      .poll(
        () =>
          window.evaluate(() => window.atelierDesktop.storage("loadActive")),
        { timeout: 30_000 },
      )
      .toBeTruthy();
    original = await window.evaluate(() =>
      window.atelierDesktop.storage("loadActive"),
    );
    expect(original.header.name.text).toBe("ALEX MORGAN");
    if (sparseCase) {
      await app.close();
      app = undefined;
      const sparse = structuredClone(original);
      const summary = sparse.sections.find((s) => s.type === "summary");
      summary.entries[0].body.text =
        "Développeur logiciel orienté applications web.";
      const skills = sparse.sections.find((s) => s.type === "skills");
      skills.entries = skills.entries.slice(0, 1);
      skills.entries[0].body.text = "Python, scikit-learn";
      sparse.sections = [summary, skills];
      const target = path.resolve(
        profile,
        "workspace",
        "documents",
        `${sparse.id}.json`,
      );
      if (!target.startsWith(path.resolve(profile) + path.sep))
        throw Error("Invalid isolated fixture path.");
      await fs.writeFile(target, JSON.stringify(sparse));
      app = await _electron.launch({
        executablePath,
        args: [],
        cwd: process.cwd(),
        env,
        chromiumSandbox: true,
        timeout: 90000,
      });
      window = await app.firstWindow();
      window.setDefaultTimeout(30000);
      await expect(
        window.getByRole("textbox", { name: "Document title", exact: true }),
      ).toBeVisible({ timeout: 45000 });
      original = await window.evaluate(() =>
        window.atelierDesktop.storage("loadActive"),
      );
      evidence.fixture =
        "Isolated fictional one-sentence profile, already-ordered Python/scikit-learn skills, ML job description";
    }

    const settings = await window.evaluate(
      async ({ baseUrl, modelName }) => {
        const saved = await window.atelierDesktop.ai.save({
          provider: "ollama",
          baseUrl,
          model: modelName,
        });
        window.dispatchEvent(
          new CustomEvent("atelier:ai-settings-updated", { detail: saved }),
        );
        return saved;
      },
      { baseUrl: `${base}/v1`, modelName: model },
    );
    expect(settings.provider).toBe("ollama");
    expect(settings.model).toBe(model);
    expect(settings.hasKey).toBe(false);
    expect(settings.configured).toBe(true);
    evidence.configuredWithoutKey = true;

    console.log(
      `Testing the actual native Ollama connection with ${model}; no resume or job data in this probe.`,
    );
    inferenceAttempted = true;
    const probe = await window.evaluate(() => window.atelierDesktop.ai.test());
    expect(probe.ok).toBe(true);
    expect(probe.kind).toBe("provider");
    expect(probe.model).toBe(model);
    expect(probe.response?.trim()).toBeTruthy();
    evidence.probe = {
      ok: probe.ok,
      latencyMs: probe.latencyMs,
      response: probe.response.slice(0, 80),
    };
    console.log(`Native probe passed in ${probe.latencyMs} ms.`);

    await window
      .getByRole("button", { name: "AI assistant", exact: true })
      .click();
    await expect(
      window.getByRole("button", { name: "Local model", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await window
      .getByRole("textbox", { name: "Job description", exact: true })
      .fill(
        sparseCase
          ? "Role Description\nRequired: Python, scikit-learn, TensorFlow, Keras, PyTorch, NLP, RAG, AWS, Azure and monitoring. Build machine learning systems."
          : "Full Stack Developer\nRequired: Python, SQL, React, Node.js and Docker. Build accessible web interfaces and reliable APIs. Teamwork and organisation are essential; communication and problem solving matter. AWS is preferred.",
      );
    const responsePromise = window.waitForResponse(
      (response) =>
        response.url().endsWith("/api/ai") &&
        response.request().method() === "POST",
      { timeout: 150_000 },
    );
    const analysisStart = Date.now();
    console.log(
      "Running real provider-assisted analysis of the fictional resume and sample job description.",
    );
    await window
      .getByRole("button", { name: "Assess existing CV evidence", exact: true })
      .click();
    const response = await responsePromise;
    const analysis = await response.json();
    evidence.analysis = {
      httpStatus: response.status(),
      elapsedMs: Date.now() - analysisStart,
      provider: analysis.provider || null,
      proposalCount: analysis.proposals?.length || 0,
      warnings: Array.isArray(analysis.warnings)
        ? analysis.warnings
            .map((warning) => String(warning).slice(0, 500))
            .slice(0, 8)
        : [],
    };
    if (!response.ok())
      throw Error(
        `Actual Ollama analysis failed: ${String(analysis.error || response.status()).slice(0, 1200)}`,
      );
    expect(analysis.provider).toBe(model);
    expect(Array.isArray(analysis.proposals)).toBe(true);
    if (axesCase) {
      evidence.suggestedAxes = [
        ...new Set(analysis.proposals.map((p) => p.axis)),
      ];
      for (const axis of ["profile", "technical", "transversal"])
        expect(evidence.suggestedAxes).toContain(axis);
      expect(analysis.assessment?.axes?.length).toBe(3);
      expect(analysis.assessment.summary).toBeTruthy();
      evidence.assessmentVerified = true;
      evidence.assessment = {
        verdict: analysis.assessment.verdict,
        modelPrioritized: !!analysis.assessment.modelPrioritized,
        axes: analysis.assessment.axes.map((axis) => ({
          key: axis.key,
          status: axis.status,
        })),
      };
      await expect(
        window.getByRole("region", {
          name: "Resume job compatibility",
          exact: true,
        }),
      ).toBeVisible();
    }
    console.log(
      `Actual analysis returned ${analysis.proposals.length} schema/evidence-validated suggestions in ${evidence.analysis.elapsedMs} ms.`,
    );

    if (analysis.proposals.length) {
      const first =
        analysis.proposals.find((p) => p.profilePlan) || analysis.proposals[0];
      if (sparseCase) {
        expect(first.profilePlan).toBeTruthy();
        expect(first.after).toContain("Python, scikit-learn");
        expect(first.after).not.toMatch(/TensorFlow|Keras|PyTorch|AWS|Azure/);
        evidence.profileSuggestionVerified = true;
      }
      const review = window.getByRole("region", {
        name: "AI suggestions",
        exact: true,
      });
      await expect(review).toBeVisible();
      await expect(
        review.getByRole("textbox", { name: "Proposed text", exact: true }),
      ).toHaveValue(first.after);
      await expect(
        window.locator(`#resume-paper [data-field="${first.fieldId}"]`),
      ).toHaveText(first.after);
      await expect(
        review.getByRole("button", { name: "Accept suggestion", exact: true }),
      ).toBeVisible();
      await window.screenshot({
        path: path.join(output, `${evidencePrefix}-review.png`),
        animations: "disabled",
      });
      evidence.screenshot = `output/qa/${evidencePrefix}-review.png`;
      evidence.liveReviewVisible = true;
      await review
        .getByRole("button", { name: "Preview suggested PDF", exact: true })
        .click();
      await expect
        .poll(
          async () => {
            const text = (
              await window
                .locator(".pdf-canvas-layer .textLayer")
                .allTextContents()
            ).join(" ");
            return normalized(text).includes(normalized(first.after));
          },
          { timeout: 75_000 },
        )
        .toBe(true);
      await window.screenshot({
        path: path.join(output, `${evidencePrefix}-compiled.png`),
        animations: "disabled",
      });
      evidence.compiledProposalVisible = true;
    } else {
      evidence.liveReviewVisible = false;
      evidence.compiledProposalVisible = false;
      await window.screenshot({
        path: path.join(output, "ollama-live-analysis.png"),
        animations: "disabled",
      });
      evidence.screenshot = "output/qa/ollama-live-analysis.png";
      console.log(
        "No proposal passed the factual guards. Transport/analysis completed, but this run does not demonstrate a live-model suggested preview.",
      );
    }
    const after = await window.evaluate(() =>
      window.atelierDesktop.storage("loadActive"),
    );
    evidence.originalUnchanged =
      JSON.stringify(after) === JSON.stringify(original);
    expect(evidence.originalUnchanged).toBe(true);
    evidence.outcome = "passed";
  } catch (error) {
    evidence.outcome = "failed";
    evidence.error =
      error instanceof Error
        ? error.message.slice(0, 1500)
        : String(error).slice(0, 1500);
    if (window && original) {
      try {
        const unchanged = await window.evaluate(() =>
          window.atelierDesktop.storage("loadActive"),
        );
        evidence.originalUnchanged =
          JSON.stringify(unchanged) === JSON.stringify(original);
        await window.screenshot({
          path: path.join(output, "ollama-live-failure.png"),
          animations: "disabled",
        });
        evidence.screenshot = "output/qa/ollama-live-failure.png";
      } catch {
        // Preserve the request error even if the window itself has closed.
      }
    }
    console.error(evidence.error);
    process.exitCode = 1;
  } finally {
    if (app) {
      try {
        await app.close();
      } catch (error) {
        evidence.closeError = String(error.message || error).slice(0, 300);
      }
    }
    if (inferenceAttempted && !initialNames.includes(model)) {
      try {
        await json(
          "/api/generate",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model, keep_alive: 0 }),
          },
          30_000,
        );
        for (let attempt = 0; attempt < 20; attempt++) {
          const status = await json("/api/ps");
          if (
            !(status.models || []).some(
              (entry) => (entry.name || entry.model) === model,
            )
          ) {
            evidence.testModelUnloaded = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      } catch (error) {
        evidence.unloadError = String(error.message || error).slice(0, 300);
      }
    }
    evidence.finishedAt = new Date().toISOString();
    await fs.writeFile(resultFile, JSON.stringify(evidence, null, 2) + "\n");
    console.log(`Sanitized evidence: ${resultFile}`);
  }
}

void run().catch(async (error) => {
  evidence.outcome = "not-started";
  evidence.error = error instanceof Error ? error.message : String(error);
  evidence.finishedAt = new Date().toISOString();
  await fs.mkdir(output, { recursive: true });
  await fs.writeFile(resultFile, JSON.stringify(evidence, null, 2) + "\n");
  console.error(evidence.error);
  process.exitCode = 1;
});
