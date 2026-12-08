import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allFields, ResumeDocumentSchema } from "../src/lib/schema";
import { createAnonymousSample, parseSeed, texToText } from "../src/lib/seed";

const fixture = readFileSync(
  new URL("../fixtures/example_resume.tex", import.meta.url),
  "utf8",
);

describe("authoritative starter parser", () => {
  it("parses a schema-valid deterministic A4 document and all seven sections", () => {
    const doc = parseSeed(fixture);
    expect(ResumeDocumentSchema.safeParse(doc).success).toBe(true);
    expect(parseSeed(fixture)).toEqual(doc);
    expect(doc.page).toEqual({
      format: "A4",
      marginsMm: { top: 5, right: 8, bottom: 5, left: 8 },
    });
    expect(doc.theme.accent).toBe("#173B5E");
    expect(doc.theme.fontSizePt).toBe(11);
    expect(doc.header.photoSizeMm).toBe(30);
    expect(doc.sections.map((s) => s.title.text)).toEqual([
      "Profil",
      "Compétences techniques",
      "Expérience professionnelle",
      "Projets réalisés",
      "Formation",
      "Compétences transversales",
      "Langues",
    ]);
    expect(doc.sections.map((s) => s.entries.length)).toEqual([
      1, 11, 1, 3, 2, 1, 1,
    ]);
    expect(doc.sections.every((s) => s.visible && s.locked)).toBe(true);
    expect(new Set(allFields(doc).map((f) => f.id)).size).toBe(
      allFields(doc).length,
    );
  });

  it("extracts header and all hyperlink destinations without a hardcoded content copy", () => {
    const doc = parseSeed(fixture);
    expect(doc.header.name.text).toBe("ALEX MORGAN");
    expect(doc.header.headline.text).toBe("Développeur logiciel Full Stack");
    expect(doc.header.contacts).toHaveLength(4);
    const sourceUrls = [...fixture.matchAll(/\\href\{([^}]+)\}/g)].map(
      (match) => match[1],
    );
    expect(allFields(doc).flatMap((f) => (f.url ? [f.url] : []))).toEqual(
      sourceUrls,
    );
    const changedFixture = fixture
      .replace("ALEX MORGAN", "SAMPLE AUTHOR")
      .replace(
        "Développeur logiciel Full Stack",
        String.raw`Architecte logiciel \& IA`,
      )
      .replaceAll("alex.morgan@example.com", "new@example.org");
    const changed = parseSeed(changedFixture);
    expect(changed.header.name.text).toBe("SAMPLE AUTHOR");
    expect(changed.header.headline.text).toBe("Architecte logiciel & IA");
    expect(changed.header.contacts[0]).toMatchObject({
      text: "new@example.org",
      url: "mailto:new@example.org",
    });
    expect(changed.metadata.title).toContain("SAMPLE AUTHOR");
  });

  it("preserves skill rows, all project descriptions, dates, education and accented text", () => {
    const doc = parseSeed(fixture);
    expect(doc.sections[1].entries[10].body?.text).toBe(
      "VS Code, Postman, terminal, suivi de versions",
    );
    const work = doc.sections[2].entries[0];
    expect(work.title?.text).toBe("Développeur logiciel – Entreprise Exemple");
    expect(work.date?.text).toBe("2024 – 2025");
    expect(work.body?.text).toContain(
      "validation des formulaires, écriture de tests et documentation",
    );
    const projects = doc.sections[3].entries;
    expect(projects[0].title?.text).toBe("Atlas – Gestion de projets");
    expect(projects[0].body?.text).toContain("filtres et vues par statut");
    expect(projects[1].body?.text).toContain(
      "calcul d'indicateurs et visualisation des tendances",
    );
    expect(projects[2].date?.text).toBe("2024");
    expect(projects[2].body?.text).toContain(
      "notes avec classement par thème et recherche",
    );
    expect(doc.sections[4].entries[0].body?.text).toBe(
      "École Exemple | Parcours fictif",
    );
    expect(doc.sections[4].entries[1].date?.text).toBe("2023");
    expect(doc.sections[4].entries[1].body?.text).toBe("Établissement Exemple");
    expect(doc.sections[6].entries[0].body?.text).toBe(
      "Français (niveau à préciser) | Anglais (niveau à préciser) | Autre langue (à compléter)",
    );
  });

  it("decodes nested known TeX without stripping escaped text or link labels", () => {
    expect(
      texToText(
        String.raw`\textbf{A \textit{nested \& accented é} label} \href{https://example.org}{link} R\textsuperscript{2}`,
      ),
    ).toBe("A nested & accented é label link R²");
    expect(
      texToText(
        String.raw`one -- two --- three \textbar\ four \% \_ \# \{ok\}`,
      ),
    ).toBe("one – two — three | four % _ # {ok}");
    expect(() => texToText(String.raw`\textbf{broken`)).toThrow("Unclosed");
    expect(() => parseSeed("not a document")).toThrow("document environment");
  });

  it("copies formatting into an anonymous sample without sharing state", () => {
    const original = parseSeed(fixture);
    original.header.name.text = "Test Source Author";
    const sample = createAnonymousSample(original);
    expect(sample.header.name.text).toBe("ALEX MORGAN");
    expect(sample.page).toEqual(original.page);
    expect(sample.theme).toEqual(original.theme);
    expect(sample.page.marginsMm).not.toBe(original.page.marginsMm);
    expect(sample.theme).not.toBe(original.theme);
    expect(original.header.name.text).toBe("Test Source Author");
    expect(ResumeDocumentSchema.safeParse(sample).success).toBe(true);
  });
});
