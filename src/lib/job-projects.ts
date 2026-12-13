import { newField, uid, type ResumeDocument } from "./schema";
import {
  matchingProjectTechnologies,
  projectRelevance,
  type GithubProject,
} from "./github-projects";

export type ProjectSuggestion = {
  id: string;
  name: string;
  url: string;
  private?: boolean;
  description: string;
  subtitle?: string;
  technologies: string[];
  evidence: string[];
};

export type ProjectDiscovery = {
  source: "mcp" | "public";
  repositoryCount?: number;
  inspected?: number;
  truncated?: boolean;
  suggestions: ProjectSuggestion[];
  warnings: string[];
};

const commonSpelling: Record<string, string> = {
  php: "PHP",
  laravel: "Laravel",
  docker: "Docker",
  aws: "AWS",
  api: "API",
  apis: "API",
  rest: "REST",
  restful: "REST",
  sql: "SQL",
  mysql: "MySQL",
  postgresql: "PostgreSQL",
  javascript: "JavaScript",
  typescript: "TypeScript",
  "next.js": "Next.js",
  react: "React",
  python: "Python",
  "node.js": "Node.js",
  supabase: "Supabase",
};

const stackHeading = /^(?:tech(?:nology)? stack|technologies?|stack technique|built with)\b/;
const featureHeading = /^(?:features|main features|fonctionnalites|principales fonctionnalites|capabilities)\b/;
const overviewHeading = /^(?:overview|about|description|introduction|presentation|objectif|purpose|contexte|solution)\b/;
const noiseHeading = /^(?:getting started|install(?:ation)?|quick start|setup|usage|configuration|deployment|prerequisites?|requirements?|dependances|roadmap|todo|license|licence|contribut(?:e|ing)|documentation|testing|support|credits|changelog)\b/;
const template = /\b(?:template|boilerplate|starter (?:kit|project)|coming soon|lorem ipsum|your (?:project|app)|todo|placeholder|replace (?:this|with)|example (?:app|project|repository))\b|\b(?:laravel|django|react|vue|next\.js) is a\b/i;
const command = /^(?:\$ |>\s|npm |npx |pnpm |yarn |pip |python -m |composer (?:install|update|require)\b|php artisan |docker(?: compose)? (?:run|up|pull|build)\b|git (?:clone|pull|checkout)\b|cd |curl |sudo |brew |chmod |clone |run |execute |navigate |install |download |follow |copy |paste |visit |cloner |lancer |exécuter |installer )/i;
const tentative = /\b(?:coming soon|roadmap|todo|planned|will (?:add|support|use|include)|could (?:use|support)|optional|recommended|future|prochainement|à venir|prévu(?:e)?s?|envisag(?:é|ée|ées)?|optionnel(?:le)?s?)\b/i;
const unsupported = /\b(?:I|we|je|nous|my|our|mon|ma|mes|nos)\b|\bj['’]|\b(?:commercial(?:e)?|paid clients?|production-grade|enterprise-grade|award-winning|best-in-class)\b|\d\s*(?:[%€$]|percent\b|x\b)|[$€]\s*\d|\b\d[\d,.]*\s+(?:million|billion|users?|utilisateurs?|clients?|seconds?|secondes?|ms)\b/i;

function plainText(text: string): string {
  return text
    .trim()
    .replace(/^[-*+]\s+|^\d+\.\s+/g, "")
    .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, "$1")
    .replace(/\x60/g, "")
    .replace(/\s+/g, " ");
}

function descriptionLine(raw: string): string {
  if (/\[[^\]]*\]\(|https?:\/\/|www\.|<[^>]+>|^\s*(?:#|>|\||!|:)/i.test(raw))
    return "";
  const line = plainText(raw).split(/(?<=[.!?])\s+/)[0];
  if (
    line.length < 10 ||
    line.length > 280 ||
    !line.includes(" ") ||
    command.test(line) ||
    template.test(line) ||
    tentative.test(line) ||
    unsupported.test(line) ||
    /\b(?:ignore (?:the |all |previous |prior )?instructions|system prompt)\b/i.test(line)
  ) return "";
  return line;
}

function readmeDetails(readme: string) {
  const overview: string[] = [];
  const features: string[] = [];
  const stack: string[] = [];
  let section: "overview" | "features" | "stack" | "ignore" = "overview";
  let fence: string | undefined;
  const lines = readme.replace(/<!--[\s\S]*?(?:-->|$)/g, "").split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const delimiter = line.trimStart().match(/^(\x60{3,}|~{3,})/)?.[1];
    if (delimiter) {
      if (fence) {
        if (delimiter[0] === fence[0] && delimiter.length >= fence.length) fence = undefined;
      } else {
        fence = delimiter;
      }
      continue;
    }
    if (fence || /^\s{4}|^\t/.test(line)) continue;
    const markdownHeading = line.match(/^\s*(#{1,6})\s+(.+)/);
    const underline = line.trim() && lines[index + 1]?.trim().match(/^(=+|-{2,})$/);
    if (markdownHeading || underline) {
      const label = (markdownHeading?.[2] ?? line.trim()).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      const topLevel = markdownHeading?.[1] === "#" || (underline && underline[0][0] === "=");
      if (stackHeading.test(label)) section = "stack";
      else if (featureHeading.test(label)) section = "features";
      else if (overviewHeading.test(label) || (topLevel && !noiseHeading.test(label))) section = "overview";
      else section = "ignore";
      if (underline) index++;
      continue;
    }
    if (section === "stack") {
      const text = plainText(line);
      if (text && text.length <= 180 && !/[<>\[\]|]/.test(text) &&
          !/https?:\/\/|www\./i.test(text) && !command.test(text) &&
          !tentative.test(text) && !template.test(text)) stack.push(text);
    } else if (section !== "ignore") {
      const text = descriptionLine(line);
      if (text) (section === "features" ? features : overview).push(text);
    }
  }
  return { overview, features, stack };
}

function technologyClaims(lines: string[]) {
  return lines.flatMap((line) => {
    const claim = line.match(/\b(?:built (?:with|using|on)|written in|developed with|powered by|implemented (?:in|with)|uses|développé[e]? (?:avec|en)|basé[e]? sur|utilise)\s+(.+)/i);
    return claim ? [{ text: line, technologies: claim[1] }] : [];
  });
}

function sentence(text: string) {
  return /[.!?]$/.test(text) ? text : text + ".";
}

function repositoryLink(url: string): string | undefined {
  try {
    const link = new URL(url);
    if (
      /^https?:$/.test(link.protocol) &&
      link.hostname === "github.com" &&
      !link.username && !link.password && !link.port &&
      /^\/[a-z\d-]+\/[a-z\d_.-]+\/?$/i.test(link.pathname)
    ) return "https://github.com" + link.pathname.replace(/\/$/, "");
  } catch {}
  return undefined;
}

export function suggestRepositoryProjects(
  doc: ResumeDocument,
  repositories: GithubProject[],
  job: string,
): ProjectSuggestion[] {
  const french = doc.metadata.language.toLowerCase().startsWith("fr");
  const list = new Intl.ListFormat(french ? "fr" : "en");
  return repositories
    .flatMap((project) => {
      const url = repositoryLink(project.url);
      if (project.fork || !url) return [];
      const readme = readmeDetails(project.readme);
      const summary = descriptionLine(project.description);
      const technicalSources = [
        ...project.languages,
        ...(project.frameworks ?? []),
        ...(project.manifest ?? "").split(/\r?\n/).filter(Boolean),
        ...readme.stack,
      ];
      const claims = technologyClaims([summary, ...readme.overview, ...readme.features]);
      const technicalEvidence = [...technicalSources, ...claims.map(({ technologies }) => technologies)].join("\n");
      const matches = matchingProjectTechnologies(technicalEvidence, job).map(
        (term) => commonSpelling[term.toLowerCase()] ?? term,
      );
      const stack = [...new Set(matches)];
      if (!stack.length) return [];

      const existing = findSuggestedProjectEntry(doc, {
        name: project.name,
        url,
      });
      const current = existing?.body?.text.trim() ?? "";
      // Keep manually authored details. Only migrate the app's old stack suffix
      // when the repository still verifies every item in that line.
      const previousStack = /(?:^|(?<=[.!?])\s+)(?:Technologies du projet|Project technologies)\s*:\s*([^\n]+)\.$/.exec(current);
      const previousTerms = previousStack?.[1].split(/,\s*|\s+(?:et|and)\s+/) ?? [];
      const migrated = previousStack && previousTerms.every((term) =>
        matchingProjectTechnologies(technicalEvidence, term).length > 0,
      );
      const priorDescription = migrated ? current.slice(0, previousStack.index).trim() : current;
      const allTerms = [...new Set([...stack, ...(migrated ? previousTerms : [])].map(
        (term) => commonSpelling[term.toLowerCase()] ?? term,
      ))];
      const currentSubtitle = existing?.subtitle?.text.trim() ?? "";
      const missingTerms = allTerms.filter((term) => !matchingProjectTechnologies(currentSubtitle, term).length);
      const subtitle = [currentSubtitle, list.format(missingTerms)].filter(Boolean).join(" · ");

      const purpose = summary || readme.overview[0];
      const mainText = priorDescription || (purpose ? sentence(purpose) : "");
      const feature = readme.features
        .filter((line) => !mainText.toLowerCase().includes(line.toLowerCase().replace(/[.!?]$/, "")))
        .sort((a, b) => projectRelevance(b, job) - projectRelevance(a, job))
        .find((line) => mainText.length + line.length <= 360);
      const description = feature
        ? [mainText, sentence((french ? "Fonctionnalité : " : "Feature: ") + feature)].filter(Boolean).join(" ")
        : mainText;
      if (description === current && subtitle === currentSubtitle) return [];
      const evidence = [...new Set([
        purpose,
        feature,
        ...technicalSources.filter((line) => matchingProjectTechnologies(line, job).length),
        ...claims.filter(({ technologies }) => matchingProjectTechnologies(technologies, job).length).map(({ text }) => text),
      ].filter((line): line is string => !!line))].slice(0, 5).map((line) => line.slice(0, 320));
      return [{
        score: projectRelevance(technicalEvidence, job),
        suggestion: {
          id: project.id,
          name: project.name,
          url,
          private: project.private,
          description,
          subtitle,
          technologies: stack,
          evidence,
        },
      }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ suggestion }) => suggestion);
}

export function findSuggestedProjectEntry(
  doc: ResumeDocument,
  project: Pick<ProjectSuggestion, "name" | "url">,
) {
  const url = repositoryLink(project.url)?.toLowerCase();
  if (!url) return undefined;
  return doc.sections
    .filter((section) => section.visible && section.type === "projects")
    .flatMap((section) => section.entries)
    .find((entry) =>
      entry.title?.url
        ? repositoryLink(entry.title.url)?.toLowerCase() === url
        : entry.title?.text.trim().toLowerCase() === project.name.toLowerCase(),
    );
}

export function checkProjectSuggestion(
  doc: ResumeDocument,
  baseline: ResumeDocument,
  project: ProjectSuggestion,
) {
  if (
    JSON.stringify(findSuggestedProjectEntry(doc, project)) !==
    JSON.stringify(findSuggestedProjectEntry(baseline, project))
  )
    throw Error(
      "This project changed after analysis. Run the analysis again before accepting.",
    );
  if (!findSuggestedProjectEntry(doc, project)) {
    const section = doc.sections.find(
      (value) => value.type === "projects" && value.visible,
    );
    if (section ? section.entries.length >= 80 : doc.sections.length >= 30)
      throw Error("The resume has reached its section or project limit.");
  }
}

export function updateSuggestedProject(
  doc: ResumeDocument,
  project: ProjectSuggestion,
) {
  const url = repositoryLink(project.url);
  if (!url) throw Error("The project must have a valid GitHub repository URL.");
  const existing = findSuggestedProjectEntry(doc, project);
  if (existing) {
    if (existing.body) existing.body.text = project.description;
    else if (project.description) existing.body = newField(project.description);
    if (project.subtitle) {
      if (existing.subtitle) existing.subtitle.text = project.subtitle;
      else existing.subtitle = newField(project.subtitle);
    }
    if (existing.title && !existing.title.url && !project.private)
      existing.title.url = url;
    return;
  }
  let section = doc.sections.find(
    (value) => value.type === "projects" && value.visible,
  );
  if (!section) {
    section = {
      id: uid(),
      type: "projects",
      visible: true,
      locked: false,
      entries: [],
      title: newField(
        doc.metadata.language.toLowerCase().startsWith("fr")
          ? "Projets"
          : "Projects",
      ),
    };
    doc.sections.push(section);
  }
  const title = newField(project.name);
  if (!project.private) title.url = url;
  section.entries.push({
    id: uid(),
    kind: "project",
    title,
    ...(project.subtitle ? { subtitle: newField(project.subtitle) } : {}),
    ...(project.description ? { body: newField(project.description) } : {}),
  });
}
