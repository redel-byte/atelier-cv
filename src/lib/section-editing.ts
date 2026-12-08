import type { ResumeDocument } from "./schema";
import { projectTechnologies } from "./github-projects";

export const resumeSectionInstructions = `Keep information in its correct section and use only verified facts. A requirement in the job description is not candidate evidence.
Profile: one short professional paragraph, around 40–70 words when the evidence supports it. Summarize professional title or status, specialization, relevant strengths, career objective or value. Use no first-person pronouns in French. Keep technology references brief. Leave contact details, project features, educational history, detailed duties and metrics out of the profile.
Technical skills: use concise, relevant categories whose items are verified technologies or methods. Keep descriptions, personal qualities, institutions, spoken languages and proficiency claims out of technical lists.
Professional experience: describe verified employment or internships. Keep employer, role and dates intact. Prioritize concrete responsibilities and achievements with action verbs. Aim for 2–5 concise bullets when evidence is available. Never present a personal or academic project as employment.
Projects: keep project identity, type, purpose, contributions, functionalities, technologies and links tied to that project. Lead with the purpose and the relevant implementation. Use metrics, personal contributions, and commercial status only when its sources explicitly support them.
Education: preserve real institutions, titles, dates and enrollment or completion status. Keep the newest entries first when ordering education.
Transferable skills: use short expressions for 4–6 relevant interpersonal abilities when supported. Keep technologies, certifications, duties and spoken languages elsewhere.
Languages: preserve the spoken or written language and its established proficiency. The résumé language establishes no proficiency. Do not convert levels to CEFR without evidence.
When given a job description, identify the role, required and preferred skills, professional experience and interpersonal abilities. Compare these to verified evidence and report gaps separately. Improve relevant project and experience wording as well as the profile. Use relevant keywords only for documented facts. Ask for clarification about facts that lack evidence or a correct destination.`;

export function profileTextProblem(text: string, language: string, doc?: ResumeDocument) {
  const trimmed = text.trim();
  if (
    trimmed.split(/\s+/).length > 75 ||
    /\r?\n\s*\r?\n|(?:^|\n)\s*[-*•]\s+/.test(trimmed)
  )
    return "The profile should be one short professional paragraph.";
  if (
    language.toLowerCase().startsWith("fr") &&
    /\b(?:je|moi|mon|ma|mes|nous|notre|nos)\b|\bj['’]/iu.test(trimmed)
  )
    return "Use a professional French profile without first-person pronouns.";
  if (
    /[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|\+\d[\d .()-]{7,}\d/iu.test(trimmed) ||
    /\d+\s*(?:%|ans?\b|years?\b)/iu.test(trimmed) ||
    /(?:^|[.!?]\s+)(?:compétences clés|core skills|technologies|stack|exemple de mission|project example)\s*:/iu.test(trimmed)
  )
    return "Keep contact details, lists and detailed project or work evidence out of the profile.";
  if (projectTechnologies(trimmed).length > 4)
    return "Keep technology lists in Technical skills and Projects.";
  if (doc) {
    const value = trimmed.toLowerCase();
    const contacts = [doc.header.name, ...doc.header.contacts];
    if (contacts.some((field) => field.text.trim().length > 5 && value.includes(field.text.trim().toLowerCase())))
      return "Keep names and contact details out of the profile.";
    const containsDetail = doc.sections
      .filter((section) => section.visible && (section.type === "experience" || section.type === "projects"))
      .some((section) => section.entries.some((entry) =>
        [entry.body, ...(entry.bullets ?? [])].some((field) =>
          field?.text.split(/(?<=[.!?])\s+|\r?\n/).some((part) => {
            const sentence = part.trim().toLowerCase().replace(/[.!?]$/, "");
            return sentence.length >= 60 && value.includes(sentence);
          }),
        ),
      ));
    if (containsDetail) return "Keep detailed project and work descriptions in their own sections.";
  }
}

export function sectionForField(doc: ResumeDocument, fieldId: string) {
  for (const section of doc.sections) {
    if (!section.visible) continue;
    const entry = section.entries.find((item) =>
      [item.body, ...(item.bullets ?? [])].some((field) => field?.id === fieldId),
    );
    if (entry) return { section, entry };
  }
}

export function sectionWordingProblem(doc: ResumeDocument, fieldId: string, wording: string) {
  const target = sectionForField(doc, fieldId);
  if (!target) return "Choose an editable field in a visible resume section.";
  const type = target.section.type;
  if (type === "summary") return profileTextProblem(wording, doc.metadata.language, doc);
  if (type === "education" || type === "languages")
    return "Education details and language levels are preserved during automatic tailoring.";
  if (type === "skills" || type === "soft-skills") {
    if (wording.split(/[,;|\n]/).some((item) => item.trim().split(/\s+/).length > 10))
      return "Keep each skill as a short expression.";
    if (type === "soft-skills" && projectTechnologies(wording).some((term) => term.toLowerCase() !== "go"))
      return "Keep technologies in the technical skills or project sections.";
  }
}
