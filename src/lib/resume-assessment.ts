import { type ResumeDocument } from "./schema";
import type { JobSkill } from "./profile-tailoring";
import { isPositiveSkill, skillMentions } from "./skill-tailoring";

export type TailoringAxis = "profile" | "technical" | "transversal";
export type ResumeAssessment = {
  verdict: "strong" | "partial" | "limited" | "insufficient-evidence";
  summary: string;
  strengths: string[];
  transferable: string[];
  gaps: string[];
  actions: string[];
  modelPrioritized?: boolean;
  axes: {
    key: TailoringAxis;
    label: string;
    status: "suggested" | "aligned" | "needs-evidence" | "missing";
    summary: string;
    proposalIds: string[];
  }[];
};
export function assessmentCatalog(assessment?: ResumeAssessment) {
  return {
    strengths: (assessment?.strengths ?? [])
      .slice(0, 6)
      .map((text, index) => ({ id: `s${index + 1}`, text })),
    gaps: (assessment?.gaps ?? [])
      .slice(0, 12)
      .map((text, index) => ({ id: `g${index + 1}`, text })),
  };
}
export function prioritizeAssessment(
  assessment: ResumeAssessment,
  priorities: { strengthIds?: string[]; priorityGapIds?: string[] },
) {
  const catalog = assessmentCatalog(assessment);
  const reorder = (
    values: string[],
    ids: string[] | undefined,
    entries: { id: string; text: string }[],
  ) => {
    if (!ids?.length) return values;
    const selected = ids.map(
      (id) => entries.find((entry) => entry.id === id)!.text,
    );
    return [
      ...selected,
      ...values.filter((value) => !selected.includes(value)),
    ];
  };
  return {
    ...assessment,
    strengths: reorder(
      assessment.strengths,
      priorities.strengthIds,
      catalog.strengths,
    ),
    gaps: reorder(assessment.gaps, priorities.priorityGapIds, catalog.gaps),
    ...(priorities.strengthIds?.length || priorities.priorityGapIds?.length
      ? { modelPrioritized: true }
      : {}),
  };
}
type Input = {
  coverage: number;
  keywords: {
    term: string;
    matched: boolean;
    related?: boolean;
    required?: boolean;
  }[];
  gaps: string[];
  proposals: { id: string; axis?: string; fieldId: string }[];
};

/** A transparent assessment of the complete document, never a hiring/ATS prediction. */
export function buildAssessment(
  doc: ResumeDocument,
  jd: string,
  analysis: Input,
  softRequirements: JobSkill[],
): ResumeAssessment {
  const fr = doc.metadata.language.toLowerCase().startsWith("fr");
  const matches = analysis.keywords.filter((keyword) => keyword.matched);
  const related = analysis.keywords.filter(
    (keyword) => !keyword.matched && keyword.related,
  );
  const missingRequired = analysis.keywords.filter(
    (keyword) => !keyword.matched && keyword.required,
  );
  const consequentialGaps = analysis.gaps.filter((gap) =>
    /seniority|years?|ans?\b|experience/i.test(gap),
  );
  const verdict: ResumeAssessment["verdict"] =
    !analysis.keywords.length && !softRequirements.length
      ? "insufficient-evidence"
      : analysis.coverage >= 75 &&
          !missingRequired.length &&
          !consequentialGaps.length
        ? "strong"
        : analysis.coverage >= 35
          ? "partial"
          : "limited";
  const matchNames = matches.map((keyword) => keyword.term).join(", ");
  const strengths: string[] = matches.length
    ? [
        fr
          ? `Compétences documentées correspondant à l'offre : ${matchNames}.`
          : `Documented skills matching the offer: ${matchNames}.`,
      ]
    : [];
  const relevantWork = doc.sections
    .filter(
      (section) => section.type === "projects" || section.type === "experience",
    )
    .flatMap((section) => section.entries)
    .filter((entry) =>
      matches.some((keyword) =>
        skillMentions(
          [
            entry.title?.text,
            entry.subtitle?.text,
            entry.body?.text,
            ...(entry.bullets ?? []).map((field) => field.text),
          ].join(" "),
          keyword.term,
        ),
      ),
    );
  if (relevantWork.length)
    strengths.push(
      fr
        ? `${relevantWork.length} expérience(s) ou projet(s) apportent du contexte aux compétences correspondantes. Mettez en avant votre contribution vérifiable.`
        : `${relevantWork.length} experience/project entries give context to matching skills. Emphasize your verifiable contribution.`,
    );
  const softFields = doc.sections
    .filter((section) => section.type === "soft-skills")
    .flatMap((section) =>
      section.entries.flatMap((entry) => (entry.body ? [entry.body] : [])),
    );
  const softMatches = softRequirements.filter((skill) =>
    softFields.some(
      (field) =>
        isPositiveSkill(field.text) &&
        skill.aliases.some((alias) => skillMentions(field.text, alias)),
    ),
  );
  if (softMatches.length)
    strengths.push(
      fr
        ? `Compétences transversales présentes dans le CV : ${softMatches.map((skill) => skill.term).join(", ")}.`
        : `Interpersonal requirements documented in the CV: ${softMatches.map((skill) => skill.term).join(", ")}.`,
    );
  const transferable = related.map((keyword) =>
    fr
      ? `${keyword.term} : des outils proches sont documentés, mais cette compétence précise reste à confirmer.`
      : `${keyword.term}: related tools are documented, but this specific requirement remains unverified.`,
  );
  const gaps = [...analysis.gaps];
  for (const skill of softRequirements.filter(
    (skill) => !softMatches.includes(skill),
  ))
    gaps.push(
      fr
        ? `${skill.term} — aucun exemple vérifiable dans ce CV`
        : `${skill.term} — no supporting example in this resume`,
    );
  const axes: ResumeAssessment["axes"] = (
    [
      { key: "profile", type: "summary", label: fr ? "Profil" : "Profile" },
      {
        key: "technical",
        type: "skills",
        label: fr ? "Compétences techniques" : "Technical skills",
      },
      {
        key: "transversal",
        type: "soft-skills",
        label: fr ? "Compétences transversales" : "Transversal skills",
      },
    ] as const
  ).map(({ key, type, label }) => {
    const exists = doc.sections.some(
      (section) =>
        section.type === type &&
        section.entries.some((entry) => !!entry.body?.text.trim()),
    );
    const proposalIds = analysis.proposals
      .filter((proposal) => proposal.axis === key)
      .map((proposal) => proposal.id);
    const relevant =
      key === "transversal" ? softMatches.length : matches.length;
    const status = !exists
      ? "missing"
      : proposalIds.length
        ? "suggested"
        : relevant || (key === "transversal" && !softRequirements.length)
          ? "aligned"
          : "needs-evidence";
    const summary =
      status === "suggested"
        ? fr
          ? "Des modifications fondées sur le CV sont prêtes à être relues dans l'éditeur."
          : "Source-backed changes are ready to review in the editor."
        : status === "missing"
          ? fr
            ? "Cette section n'existe pas. Ajoutez vos informations réelles avant de la personnaliser."
            : "This section is missing. Add your real information before tailoring it."
          : status === "aligned"
            ? fr
              ? "Aucune modification utile supplémentaire sans ajouter de faits. Conservez le contenu ou précisez vos exemples."
              : "No additional useful edit without adding facts. Keep the content or add more specific examples."
            : fr
              ? "Ajoutez des compétences ou exemples réels correspondant à l'offre. Aucune qualification n'est inventée."
              : "Add genuine skills or examples relevant to the offer. No qualifications are invented.";
    return { key, label, status, summary, proposalIds };
  });
  const actions = axes
    .filter((axis) => axis.status === "suggested")
    .map((axis) =>
      fr
        ? `Relire et adapter les propositions pour ${axis.label.toLowerCase()}.`
        : `Review and edit the suggestions for ${axis.label.toLowerCase()}.`,
    );
  if (gaps.length)
    actions.push(
      fr
        ? "Confirmer les exigences manquantes avec des exemples réels ; ne pas les ajouter si elles ne sont pas acquises."
        : "Verify missing requirements with genuine examples; do not add qualifications you do not have.",
    );
  if (!relevantWork.length)
    actions.push(
      fr
        ? "Décrire une réalisation ou responsabilité pertinente avec les outils et résultats que vous pouvez justifier."
        : "Describe a relevant achievement or responsibility with tools and outcomes you can substantiate.",
    );
  const summaries = fr
    ? {
        strong:
          "Le CV présente une correspondance documentée solide avec les critères reconnus de l'offre. Vérifiez aussi le domaine, les responsabilités et les exigences non couvertes par cette analyse.",
        partial:
          "Le CV correspond à une partie des critères de l'offre. Les compétences présentes peuvent être mieux mises en valeur, mais les écarts ci-dessous restent à vérifier.",
        limited:
          "La correspondance documentée est limitée pour cette offre. La reformulation seule ne remplace pas les compétences ou l'expérience manquantes.",
        "insufficient-evidence":
          "Cette offre contient trop peu de critères reconnus pour conclure sur la compatibilité. Comparez manuellement les responsabilités et ajoutez vos preuves pertinentes.",
      }
    : {
        strong:
          "The resume has strong documented alignment with recognized requirements in the offer. Also review the domain, responsibilities and requirements outside this analysis.",
        partial:
          "The resume matches part of the offer. Existing strengths can be presented more clearly, while the gaps below remain to be verified.",
        limited:
          "Documented alignment with this offer is limited. Rewording alone cannot replace missing skills or experience.",
        "insufficient-evidence":
          "Too few recognized requirements were found to assess fit. Compare the responsibilities manually and add relevant evidence.",
      };
  void jd;
  return {
    verdict,
    summary: summaries[verdict],
    strengths,
    transferable,
    gaps: [...new Set(gaps)],
    actions,
    axes,
  };
}
