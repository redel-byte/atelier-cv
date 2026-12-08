import { z } from "zod";
import { type ResumeDocument } from "./schema";
import { profileTextProblem } from "./section-editing";
import {
  isPositiveSkill,
  skillItems,
  skillMentions,
  skillNormalize,
} from "./skill-tailoring";

const MAX_PROFILE_SKILLS = 3;

export const ProfilePlanSchema = z
  .object({
    kind: z.literal("documented-profile"),
    skills: z
      .array(
        z
          .object({ fieldId: z.string(), text: z.string().min(1).max(120) })
          .strict(),
      )
      .min(1)
      .max(MAX_PROFILE_SKILLS),
    excerpt: z
      .object({ fieldId: z.string(), text: z.string().min(1).max(900) })
      .strict(),
  })
  .strict();
export type ProfilePlan = z.infer<typeof ProfilePlanSchema>;
export type JobSkill = { term: string; aliases: string[]; evidence: string };
function sentence(text: string) {
  return text.trim().match(/^.*?[.!?](?=\s|$)/s)?.[0] ?? text.trim();
}
export function isKeywordProfile(text: string) {
  return /(?:^|[.!?]\s+)(?:competences cles|competences mobilisables pour ce poste|core skills|documented skills for this role)\s*:/i.test(
    skillNormalize(text.trim()),
  );
}
/** Old generated keyword prefixes are presentation, never new career evidence. */
export function profileExcerpt(text: string) {
  let clean = text.trim();
  while (/^(?:Compétences clés|Core skills)\s*:/i.test(clean)) {
    const prefix = clean.match(
      /^(?:Compétences clés|Core skills)\s*:[\s\S]*?\.(?:\s+|$)/i,
    )?.[0];
    if (!prefix) return "";
    clean = clean.slice(prefix.length).trim();
  }
  if (
    /^(?:Compétences mobilisables pour ce poste|Documented skills for this role)\s*:/i.test(
      clean,
    )
  )
    return "";
  // Remove only our generated suffix, preserving the career sentence before it.
  return sentence(clean)
    .replace(/\s+/g, " ")
    .replace(/, (?:avec des compétences en|with skills in) [\s\S]*\.$/i, ".");
}
function skillFacts(doc: ResumeDocument, skills: JobSkill[]) {
  const documented = doc.sections
    .filter((section) => section.visible && section.type === "skills")
    .flatMap((section) => section.entries)
    .flatMap(({ body }) =>
      body
        ? skillItems(body.text, false)
            .filter(isPositiveSkill)
            .map((item) => ({
              fieldId: body.id,
              text: item.replace(/[.!?]$/, ""),
            }))
        : [],
    );
  const facts = new Map<string, ProfilePlan["skills"][number]>();
  for (const skill of skills) {
    const aliases = skill.aliases.map(skillNormalize);
    const fact = documented.find(({ text }) =>
      aliases.includes(skillNormalize(text)),
    );
    if (fact) facts.set(skillNormalize(fact.text), fact);
    if (facts.size >= MAX_PROFILE_SKILLS) break;
  }
  return [...facts.values()];
}

function summaryField(doc: ResumeDocument) {
  return doc.sections
    .find((section) => section.visible && section.type === "summary")
    ?.entries.find((entry) => entry.body)?.body;
}

function profileOpening(doc: ResumeDocument, source: string) {
  const text = profileExcerpt(source);
  if (
    !text ||
    text.length > 900 ||
    profileTextProblem(text, doc.metadata.language)
  )
    return "";

  // Older drafts sometimes copied a project or job description into the profile.
  // The same sentence belongs with its original project or experience entry.
  const opening = skillNormalize(text).replace(/[.!?]$/, "");
  const isDetail = doc.sections.some(
    (section) =>
      (section.type === "projects" || section.type === "experience") &&
      section.entries.some((entry) =>
        [entry.body, ...(entry.bullets ?? [])].some(
          (field) =>
            field &&
            skillNormalize(profileExcerpt(field.text)).replace(/[.!?]$/, "") ===
              opening,
        ),
      ),
  );
  return isDetail ? "" : text;
}
export function createProfilePlan(
  doc: ResumeDocument,
  skills: JobSkill[],
): ProfilePlan | undefined {
  const summary = summaryField(doc);
  const facts = skillFacts(doc, skills);
  if (!summary || !facts.length) return;
  for (const field of [summary, doc.header.headline]) {
    const text = profileOpening(doc, field.text);
    if (!text) continue;
    const plan: ProfilePlan = {
      kind: "documented-profile",
      skills: facts,
      excerpt: { fieldId: field.id, text },
    };
    if (
      !profileTextProblem(renderProfilePlan(doc, plan), doc.metadata.language)
    )
      return plan;
  }
}
export function renderProfilePlan(doc: ResumeDocument, plan: ProfilePlan) {
  const french = doc.metadata.language.toLowerCase().startsWith("fr");
  const opening = plan.excerpt.text.replace(/[.!?]$/, "");
  const additional = plan.skills.filter(
    (fact) => !skillMentions(opening, fact.text),
  );
  if (!additional.length) return `${opening}.`;
  const skills = new Intl.ListFormat(french ? "fr" : "en").format(
    additional.map((f) => f.text),
  );
  return `${opening}, ${french ? "avec des compétences en" : "with skills in"} ${skills}.`;
}
export function profilePlanProblem(
  doc: ResumeDocument,
  jd: string,
  fieldId: string,
  after: string,
  plan: ProfilePlan,
  skills: JobSkill[],
): string | undefined {
  const summary = summaryField(doc);
  if (!summary || summary.id !== fieldId)
    return "A profile suggestion must target the existing profile section.";
  const allowed = skillFacts(doc, skills);
  if (
    new Set(plan.skills.map((f) => skillNormalize(f.text))).size !==
      plan.skills.length ||
    plan.skills.some(
      (f) => !allowed.some((a) => a.fieldId === f.fieldId && a.text === f.text),
    )
  )
    return "A profile suggestion used an undocumented or unrelated skill.";
  const field = [summary, doc.header.headline].find(
    (candidate) => candidate.id === plan.excerpt.fieldId,
  );
  if (
    !field ||
    !plan.excerpt.text.trim() ||
    profileOpening(doc, field.text) !== plan.excerpt.text
  )
    return "A profile suggestion used an unverified resume excerpt.";
  if (after !== renderProfilePlan(doc, plan))
    return "A profile suggestion introduced wording outside its verified source plan.";
  if (!skills.length || !jd.trim())
    return "A profile suggestion needs job-description evidence.";
  return profileTextProblem(after, doc.metadata.language);
}
