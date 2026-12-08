import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { parseSeed } from "../src/lib/seed";
import {
  analyzeJob,
  analyzeWithProvider,
  validateProposal,
} from "../src/lib/ai";
const job =
  "Role Description\nRequired: Python, scikit-learn, TensorFlow, PyTorch, NLP, RAG, Azure and AWS. Build machine learning systems.";
function sparse() {
  const d = parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
  const summary = d.sections.find((s) => s.type === "summary")!;
  summary.entries[0].body!.text =
    "Développeur logiciel orienté applications web.";
  const skills = d.sections.find((s) => s.type === "skills")!;
  skills.entries = skills.entries.slice(0, 1);
  skills.entries[0].body!.text = "Python, scikit-learn";
  d.sections = [summary, skills];
  return d;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("job-focused documented profile", () => {
  it("updates a one-sentence profile even when its skills are already ordered", () => {
    const d = sparse();
    const before = structuredClone(d);
    const p = analyzeJob(d, job).proposals.find((p) => p.profilePlan)!;
    expect(p).toBeDefined();
    expect(p.after).toContain("Python et scikit-learn");
    expect(p.after).not.toMatch(/TensorFlow|PyTorch|Azure|AWS|senior|5 years/i);
    expect(p.after).not.toMatch(/\b(?:je|mon|ma|mes|nous|notre|nos)\b/i);
    expect(validateProposal(p, d, job).proposal).toEqual(p);
    expect(d).toEqual(before);
  });
  it("rejects invented facts, changed citations, unsupported wording and stale source", () => {
    const d = sparse();
    const p = analyzeJob(d, job).proposals.find((p) => p.profilePlan)!;
    const invented = structuredClone(p);
    invented.profilePlan!.skills.push({
      fieldId: p.profilePlan!.skills[0].fieldId,
      text: "TensorFlow",
    });
    expect(validateProposal(invented, d, job).proposal).toBeUndefined();
    expect(
      validateProposal(
        { ...p, after: p.after + " Expert with 10 years of AWS." },
        d,
        job,
      ).proposal,
    ).toBeUndefined();
    const invalid = structuredClone(p);
    invalid.profilePlan!.excerpt.fieldId = d.header.name.id;
    expect(validateProposal(invalid, d, job).proposal).toBeUndefined();
    const stale = structuredClone(d);
    stale.sections[0].entries[0].body!.text += " Changed.";
    expect(validateProposal(p, stale, job).proposal).toBeUndefined();
  });
  it("calls Ollama for this formerly statistics-only case and keeps a reviewable profile draft", async () => {
    const d = sparse();
    vi.stubEnv("AI_PROVIDER", "ollama");
    vi.stubEnv("AI_MODEL", "qwen3:8b");
    vi.stubEnv("AI_BASE_URL", "http://127.0.0.1:11434/v1");
    const fetcher = vi.fn(async () =>
      Response.json({
        choices: [{ message: { content: '{"selectedIds":[]}' } }],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const result = await analyzeWithProvider(d, job);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.provider).toBe("qwen3:8b");
    expect(
      result.proposals.some(
        (p) => p.profilePlan && p.after.includes("scikit-learn"),
      ),
    ).toBe(true);
  });
  it("does not turn negative or absent skills into profile claims", () => {
    const d = sparse();
    d.sections[1].entries[0].body!.text =
      "No Python experience, No scikit-learn";
    expect(analyzeJob(d, job).proposals.some((p) => p.profilePlan)).toBe(false);
  });
  it("keeps detailed project text in Projects even when an older draft copied it into the profile", () => {
    const d = sparse();
    const projects = parseSeed(
      readFileSync("fixtures/example_resume.tex", "utf8"),
    ).sections.find((section) => section.type === "projects")!;
    const body = projects.entries[0].body!;
    body.text =
      "Développement d'une plateforme Python de suivi des commandes pour le projet Atlas.";
    d.sections.push(projects);
    d.sections[0].entries[0].body!.text = body.text;
    const p = analyzeJob(d, job).proposals.find(
      (proposal) => proposal.profilePlan,
    )!;
    expect(p.profilePlan!.excerpt.fieldId).toBe(d.header.headline.id);
    expect(p.after).not.toMatch(/Atlas|commandes/);
    expect(validateProposal(p, d, job).proposal).toBeDefined();
    const forged = structuredClone(p);
    forged.profilePlan!.excerpt = { fieldId: body.id, text: body.text };
    expect(validateProposal(forged, d, job).proposal).toBeUndefined();
  });
  it("uses a title when French summary wording is first-person and limits the technology references", () => {
    const d = sparse();
    d.sections[0].entries[0].body!.text = "Je développe des applications web.";
    d.sections[1].entries[0].body!.text =
      "Python, scikit-learn, TensorFlow, PyTorch, AWS";
    const p = analyzeJob(d, job).proposals.find(
      (proposal) => proposal.profilePlan,
    )!;
    expect(p.after).toContain("Python, scikit-learn et TensorFlow");
    expect(p.after).not.toMatch(/\bJe\b|PyTorch|AWS/);
  });
  it("does not use skills from hidden sections in a profile draft", () => {
    const d = sparse();
    d.sections[1].visible = false;
    expect(analyzeJob(d, job).proposals.some((p) => p.profilePlan)).toBe(false);
  });
  it("rejects a profile when its cited skills changed after analysis", () => {
    const d = sparse();
    const p = analyzeJob(d, job).proposals.find((p) => p.profilePlan)!;
    d.sections[1].entries[0].body!.text = "JavaScript";
    expect(validateProposal(p, d, job).proposal).toBeUndefined();
  });
});
