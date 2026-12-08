import { z } from "zod";
import { findField, type ResumeDocument } from "./schema";
import type { JobSkill } from "./profile-tailoring";

export const softSkillGroups = [
  [
    "teamwork",
    "team work",
    "collaboration",
    "collaborative",
    "travail en équipe",
    "équipe",
    "collaboratif",
  ],
  ["communication", "communicate", "communiquer", "communication skills"],
  [
    "organisation",
    "organization",
    "organisational",
    "organizational",
    "organisé",
    "organisée",
    "prioritisation",
    "prioritization",
  ],
  [
    "problem solving",
    "problem-solving",
    "résolution de problèmes",
    "résolution de problème",
    "esprit analytique",
    "analytical thinking",
  ],
  ["autonomy", "autonomous", "autonomie", "autonome", "independent"],
  ["adaptability", "adaptable", "adaptabilité", "adaptation"],
  [
    "attention to detail",
    "rigueur",
    "rigoureux",
    "rigoureuse",
    "detail-oriented",
  ],
  ["initiative", "proactive", "proactif", "proactivité"],
  ["creativity", "créativité", "creative", "créatif"],
  ["leadership", "mentoring", "mentorat"],
  ["time management", "gestion du temps", "respect des délais", "deadlines"],
  ["critical thinking", "esprit critique"],
];
export const skillNormalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function skillMentions(text: string, alias: string) {
  const escaped = skillNormalize(alias).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `(?<![\\p{L}\\p{N}${skillNormalize(alias) === "js" ? "." : ""}])${escaped}(?![\\p{L}\\p{N}])`,
    "u",
  ).test(skillNormalize(text));
}
export function isPositiveSkill(text: string) {
  return !/\b(?:not|never|without|no|sans|aucune?|pas)\b/i.test(text);
}
export function skillItems(text: string, soft: boolean) {
  const list = soft ? text.split(/\.(?=\s|$)/)[0] : text;
  return list
    .split(soft ? /[,;|\n]|\s+(?:et|and)\s+/i : /[,;|\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}
export function jobSkillOrder(jd: string, skills: JobSkill[]) {
  const normalized = skillNormalize(jd);
  return [...skills].sort((a, b) => {
    const position = (skill: JobSkill) =>
      Math.min(
        ...skill.aliases.map((alias) => {
          const index = normalized.indexOf(skillNormalize(alias));
          return index < 0 ? Infinity : index;
        }),
      );
    return position(a) - position(b);
  });
}
export const ListPlanSchema = z
  .object({
    kind: z.literal("documented-list"),
    sectionType: z.enum(["skills", "soft-skills"]),
    items: z.array(z.string().min(1).max(1000)).min(1).max(100),
  })
  .strict();
export type ListPlan = z.infer<typeof ListPlanSchema>;
export function renderListPlan(plan: ListPlan) {
  return (
    plan.items.join(", ") + (plan.sectionType === "soft-skills" ? "." : "")
  );
}
export function listPlanProblem(
  doc: ResumeDocument,
  fieldId: string,
  after: string,
  plan: ListPlan,
  skills: JobSkill[],
) {
  const section = doc.sections.find(
    (section) =>
      section.type === plan.sectionType &&
      section.entries.some((entry) => entry.body?.id === fieldId),
  );
  const field = findField(doc, fieldId);
  if (!section || !field)
    return "A skills suggestion must target its original skills field.";
  const original = skillItems(field.text, plan.sectionType === "soft-skills");
  if (
    new Set(plan.items).size !== plan.items.length ||
    plan.items.some(
      (item) => !original.includes(item) || !isPositiveSkill(item),
    )
  )
    return "A skills suggestion introduced an undocumented or duplicate skill.";
  if (
    !plan.items.some((item) =>
      skills.some((skill) =>
        skill.aliases.some((alias) => skillMentions(item, alias)),
      ),
    )
  )
    return "A skills suggestion needs a documented skill relevant to this job.";
  // Removing detail is allowed only to focus on documented job-relevant items.
  if (
    plan.items.length < original.length &&
    plan.items.some(
      (item) =>
        !skills.some((skill) =>
          skill.aliases.some((alias) => skillMentions(item, alias)),
        ),
    )
  )
    return "A focused skills suggestion included an unrelated item.";
  if (after !== renderListPlan(plan))
    return "A skills suggestion introduced wording outside its verified source list.";
}
