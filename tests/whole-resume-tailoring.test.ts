import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  analyzeJob,
  analyzeWithProvider,
  validateProposal,
} from "../src/lib/ai";
import { parseSeed } from "../src/lib/seed";
import { findField } from "../src/lib/schema";
const seed = () =>
  parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
const jd =
  "Full Stack Developer\nRequired: Python, SQL, React, Node.js and Docker. Build accessible web interfaces and reliable APIs. Teamwork and organisation are essential; communication and problem solving matter. AWS is preferred.";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("whole-resume job tailoring", () => {
  it("offers grounded profile, technical and transversal edits with a general compatibility assessment", () => {
    const doc = seed(),
      original = structuredClone(doc);
    const result = analyzeJob(doc, jd);
    for (const axis of ["profile", "technical", "transversal"]) {
      const proposal = result.proposals.find(
        (proposal) => proposal.axis === axis,
      );
      expect(proposal, axis).toBeDefined();
      expect(validateProposal(proposal, doc, jd).proposal).toBeDefined();
      expect(proposal!.after).not.toMatch(/AWS|expert|senior/i);
      expect(
        result.assessment!.axes.find((item) => item.key === axis),
      ).toMatchObject({ status: "suggested" });
    }
    expect(result.assessment!.summary).toBeTruthy();
    expect(result.assessment!.strengths.length).toBeGreaterThan(1);
    expect(result.assessment!.gaps).toContain("AWS");
    expect(doc).toEqual(original);
  });
  it("creates a useful exact-source technical focus even when matches are already ordered", () => {
    const doc = seed();
    const row = doc.sections.find((section) => section.type === "skills")!
      .entries[0].body!;
    row.text = "Python, SQL, HTML5, CSS3";
    const proposal = analyzeJob(doc, jd).proposals.find(
      (proposal) => proposal.fieldId === row.id,
    )!;
    expect(proposal.after).toBe("Python, SQL");
    expect(proposal.listPlan?.items).toEqual(["Python", "SQL"]);
    expect(validateProposal(proposal, doc, jd).proposal).toBeDefined();
    expect(
      validateProposal({ ...proposal, after: "Python, SQL, AWS" }, doc, jd)
        .proposal,
    ).toBeUndefined();
    const forged = structuredClone(proposal);
    forged.listPlan!.items.push("AWS");
    forged.after = "Python, SQL, AWS";
    expect(validateProposal(forged, doc, jd).proposal).toBeUndefined();
  });
  it("does not accumulate generated profile prefixes on repeated tailoring", () => {
    const doc = seed();
    const summary = doc.sections.find((section) => section.type === "summary")!
      .entries[0].body!;
    summary.text =
      "Compétences clés : Docker. Compétences clés : Python, scikit-learn.";
    const first = analyzeJob(doc, jd).proposals.find(
      (proposal) => proposal.profilePlan,
    )!;
    expect(first.after).not.toMatch(/Compétences clés/);
    expect(first.after).toContain("Développeur logiciel Full Stack");
    summary.text = first.after;
    const second = analyzeJob(doc, jd).proposals.find(
      (proposal) => proposal.profilePlan,
    );
    expect(second).toBeUndefined();
  });
  it("reports missing soft-skill evidence instead of inventing personal qualities", () => {
    const doc = seed();
    const soft = doc.sections.find(
      (section) => section.type === "soft-skills",
    )!;
    soft.entries[0].body!.text = "Créativité.";
    const result = analyzeJob(doc, jd);
    expect(
      result.proposals.some((proposal) => proposal.axis === "transversal"),
    ).toBe(false);
    expect(
      result.assessment!.axes.find((axis) => axis.key === "transversal")!
        .status,
    ).toBe("needs-evidence");
    expect(
      result.assessment!.gaps.some((gap) => gap.includes("teamwork")),
    ).toBe(true);
  });
  it("retains a concise profile and reviewable drafts for all documented axes when Ollama selects none", async () => {
    const doc = seed();
    vi.stubEnv("AI_PROVIDER", "ollama");
    vi.stubEnv("AI_BASE_URL", "http://127.0.0.1:11434/v1");
    vi.stubEnv("AI_MODEL", "qwen3:8b");
    let sent = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, options: RequestInit) => {
        sent = String(options.body);
        return Response.json({
          choices: [{ message: { content: '{"selectedIds":[]}' } }],
        });
      }),
    );
    const result = await analyzeWithProvider(doc, jd);
    const profile = result.proposals.find(
      (proposal) => proposal.axis === "profile",
    )!;
    expect(profile.profilePlan).toBeDefined();
    expect(profile.after).not.toMatch(/exemple de mission|projet d'exemple/i);
    expect(
      result.proposals.filter((proposal) => proposal.axis === "profile"),
    ).toHaveLength(1);
    expect(
      result.proposals.some((proposal) => proposal.axis === "technical"),
    ).toBe(true);
    expect(
      result.proposals.some((proposal) => proposal.axis === "transversal"),
    ).toBe(true);
    const input = JSON.parse(JSON.parse(sent).messages[1].content);
    expect(
      input.candidates.find(
        (candidate: { axis: string }) => candidate.axis === "profile",
      ).after,
    ).toBe(profile.after.slice(0, 200));
    expect(
      result.assessment!.axes.every((axis) =>
        axis.proposalIds.every((id) =>
          result.proposals.some((proposal) => proposal.id === id),
        ),
      ),
    ).toBe(true);
    const technical = result.proposals.find((proposal) => proposal.listPlan)!;
    findField(doc, technical.fieldId)!.text = "A changed skill source";
    expect(validateProposal(technical, doc, jd).error).toContain("stale");
  });
  it("does not count negated technologies or the JS suffix in Node.js as documented JavaScript", () => {
    const doc = seed();
    doc.sections = doc.sections.filter(
      (section) => section.type === "summary" || section.type === "skills",
    );
    doc.sections.find(
      (section) => section.type === "summary",
    )!.entries[0].body!.text = "Développeur logiciel.";
    const skills = doc.sections.find((section) => section.type === "skills")!;
    skills.entries = skills.entries.slice(0, 1);
    skills.entries[0].body!.text = "No Python experience, SQL";
    const result = analyzeJob(
      doc,
      "Backend role\nRequired: Python and Node.js.",
    );
    expect(
      result.keywords.find((keyword) => keyword.term === "Python")!.matched,
    ).toBe(false);
    expect(
      result.keywords.some((keyword) => keyword.term === "JavaScript"),
    ).toBe(false);
    expect(result.proposals.some((proposal) => proposal.profilePlan)).toBe(
      false,
    );
  });
  it("rechecks the documented profile title and derives proposal axes from the actual target", () => {
    const doc = seed();
    doc.sections.find(
      (section) => section.type === "summary",
    )!.entries[0].body!.text = "Compétences clés : Python, SQL.";
    const p = analyzeJob(doc, jd).proposals.find(
      (proposal) => proposal.profilePlan,
    )!;
    expect(p).toBeDefined();
    expect(
      validateProposal({ ...p, axis: "transversal" }, doc, jd).proposal?.axis,
    ).toBe("profile");
    expect(p.profilePlan!.excerpt.fieldId).toBe(doc.header.headline.id);
    doc.header.headline.text = "A changed professional title";
    expect(validateProposal(p, doc, jd).proposal).toBeUndefined();
  });
  it("uses model-ranked whole-CV evidence priorities without accepting invented facts", async () => {
    const doc = seed(),
      offer = jd + " TensorFlow and Kubernetes are required.";
    const original = analyzeJob(doc, offer).assessment!;
    expect(original.gaps.length).toBeGreaterThan(2);
    vi.stubEnv("AI_PROVIDER", "ollama");
    vi.stubEnv("AI_BASE_URL", "http://127.0.0.1:11434/v1");
    vi.stubEnv("AI_MODEL", "qwen3:8b");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          choices: [
            {
              message: {
                content:
                  '{"selectedIds":["c1","c2","c3"],"priorityGapIds":["g3","g1"],"strengthIds":["s2"]}',
              },
            },
          ],
        }),
      ),
    );
    const result = await analyzeWithProvider(doc, offer);
    expect(result.assessment!.gaps.slice(0, 2)).toEqual([
      original.gaps[2],
      original.gaps[0],
    ]);
    expect(result.assessment!.strengths[0]).toBe(original.strengths[1]);
    expect(result.assessment!.modelPrioritized).toBe(true);
    expect([...result.assessment!.gaps].sort()).toEqual(
      [...original.gaps].sort(),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          choices: [
            {
              message: {
                content: '{"selectedIds":[],"priorityGapIds":["g999"]}',
              },
            },
          ],
        }),
      ),
    );
    await expect(analyzeWithProvider(doc, offer)).rejects.toThrow(
      /invalid candidate selection/,
    );
  });
});
