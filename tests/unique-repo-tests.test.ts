import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { GithubProject } from "../src/lib/github-projects";
import {
  checkProjectSuggestion,
  suggestRepositoryProjects,
  updateSuggestedProject,
} from "../src/lib/job-projects";
import { parseSeed } from "../src/lib/seed";

const job = "Looking for a developer with PHP, Laravel, Docker, and AWS.";
const repository: GithubProject = {
  id: "candidate/factures",
  name: "factures",
  url: "https://github.com/candidate/factures",
  description: "Outil de gestion des factures",
  languages: ["PHP"],
  topics: [],
  manifest: "composer.json dependencies: laravel/framework\nDockerfile indicates Docker",
  readme: [
    "# Factures",
    "Solution de suivi des factures et paiements.",
    "## Fonctionnalités",
    "- Export des factures au format PDF.",
    "- AWS est prévu dans une future version.",
    "- 50% moins de coûts pour les clients.",
    "- Documentation sur [un site](https://example.com).",
    "## Installation",
    "Déployé avec AWS.",
  ].join("\n"),
  fork: false,
};

function resume() {
  return parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
}

describe("repository project adaptation", () => {
  it("updates the matching project and preserves authored content, dates, and bullets", () => {
    const document = resume();
    const section = document.sections.find(({ type }) => type === "projects")!;
    section.entries.push({
      id: "own_project",
      kind: "project",
      title: { id: "own_project_title", text: "Gestion de factures", url: repository.url },
      subtitle: { id: "own_project_type", text: "Projet académique" },
      date: { id: "own_project_date", text: "2025" },
      body: { id: "own_project_body", text: "Conception du tableau de suivi des paiements." },
      bullets: [{ id: "own_project_bullet", text: "Saisie des règlements." }],
    });
    const initialCount = section.entries.length;
    const baseline = structuredClone(document);
    const [suggestion] = suggestRepositoryProjects(document, [repository], job);
    expect(suggestion).toMatchObject({
      description: "Conception du tableau de suivi des paiements. Fonctionnalité : Export des factures au format PDF.",
      subtitle: "Projet académique · PHP, Laravel et Docker",
      technologies: ["PHP", "Laravel", "Docker"],
    });
    expect(suggestion.evidence).toContain("Export des factures au format PDF.");
    expect(JSON.stringify(suggestion)).not.toMatch(/AWS|example\.com|50%/);
    checkProjectSuggestion(document, baseline, suggestion);
    updateSuggestedProject(document, suggestion);
    expect(section.entries).toHaveLength(initialCount);
    expect(section.entries.at(-1)).toMatchObject({
      title: { id: "own_project_title", text: "Gestion de factures", url: repository.url },
      subtitle: { id: "own_project_type", text: suggestion.subtitle },
      date: { id: "own_project_date", text: "2025" },
      body: { id: "own_project_body", text: suggestion.description },
      bullets: [{ id: "own_project_bullet", text: "Saisie des règlements." }],
    });
    expect(suggestRepositoryProjects(document, [repository], job)).toEqual([]);
  });

  it("moves a verified legacy stack into the subtitle and does not publish a private link", () => {
    const document = resume();
    const section = document.sections.find(({ type }) => type === "projects")!;
    section.entries.push({
      id: "old_project",
      kind: "project",
      title: { id: "old_project_title", text: repository.name },
      body: { id: "old_project_body", text: "Outil de gestion des factures. Technologies du projet : PHP, Laravel et Docker." },
    });
    const [suggestion] = suggestRepositoryProjects(document, [{ ...repository, private: true, readme: "" }], job);
    expect(suggestion).toMatchObject({
      description: "Outil de gestion des factures.",
      subtitle: "PHP, Laravel et Docker",
    });
    updateSuggestedProject(document, suggestion);
    expect(section.entries.at(-1)?.title?.url).toBeUndefined();
  });

  it("skips template, setup, and fenced content without inventing a body", () => {
    const document = resume();
    const [suggestion] = suggestRepositoryProjects(document, [{
      ...repository,
      description: "A Laravel starter project",
      readme: [
        "# Template", "",
        "Laravel is a web application framework with expressive syntax.", "",
        "## Configuration", "",
        "Project deployed with AWS.",
        "~~~text", "## Fonctionnalités", "Utilise AWS et un outil de paiement.", "~~~",
      ].join("\n"),
    }], job);
    expect(suggestion.description).toBe("");
    expect(suggestion.subtitle).toBe("PHP, Laravel et Docker");
    expect(JSON.stringify(suggestion)).not.toMatch(/AWS|template|starter/i);
    expect(suggestRepositoryProjects(document, [{ ...repository, url: "https://example.com/candidate/factures" }], job)).toEqual([]);
  });
});
