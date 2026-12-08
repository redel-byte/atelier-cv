import { z } from "zod";
const IdentifierSchema = z
  .string()
  .min(1)
  .max(150)
  .regex(
    /^[a-zA-Z0-9_-]+$/,
    "IDs must contain only letters, numbers, underscores and hyphens.",
  );

export const StyleSchema = z.object({
  fontSizePt: z.number().min(6).max(48).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  align: z.enum(["left", "center", "right", "justify"]).optional(),
  lineHeight: z.number().min(0.8).max(2).optional(),
});
export const ProvenanceSchema = z.object({
  page: z.number().int().min(1),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  confidence: z.number().min(0).max(1),
  font: z.string().optional(),
  size: z.number().optional(),
});
export const FieldSchema = z.object({
  id: IdentifierSchema,
  text: z.string().max(18000),
  url: z.string().max(2000).optional(),
  style: StyleSchema.optional(),
  provenance: ProvenanceSchema.optional(),
});
export const EntrySchema = z.object({
  id: IdentifierSchema,
  kind: z.enum([
    "paragraph",
    "skill",
    "project",
    "education",
    "experience",
    "languages",
  ]),
  title: FieldSchema.optional(),
  subtitle: FieldSchema.optional(),
  date: FieldSchema.optional(),
  body: FieldSchema.optional(),
  bullets: z.array(FieldSchema).max(50).optional(),
});
export const SectionSchema = z.object({
  id: IdentifierSchema,
  type: z.enum([
    "summary",
    "skills",
    "experience",
    "projects",
    "education",
    "soft-skills",
    "languages",
    "custom",
    "certificates",
    "volunteering",
    "references",
  ]),
  title: FieldSchema,
  visible: z.boolean(),
  locked: z.boolean(),
  pageBreakBefore: z.boolean().optional(),
  entries: z.array(EntrySchema).max(80),
  style: StyleSchema.optional(),
});
export const NodeSchema = z.object({
  id: IdentifierSchema,
  xMm: z.number().min(0).max(210),
  yMm: z.number().min(0).max(297),
  widthMm: z.number().min(20).max(210),
  locked: z.boolean(),
});
export const ResumeDocumentSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: IdentifierSchema,
    metadata: z.object({
      title: z.string().max(200),
      language: z.string().max(10),
      updatedAt: z.string(),
    }),
    templateId: z.enum(["original", "modern", "minimal"]),
    page: z.object({
      format: z.enum(["A4", "Letter"]),
      marginsMm: z.object({
        top: z.number().min(3).max(35),
        right: z.number().min(3).max(35),
        bottom: z.number().min(3).max(35),
        left: z.number().min(3).max(35),
      }),
    }),
    theme: z.object({
      accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      fontFamily: z.enum(["Latin Modern", "Helvetica", "Times"]),
      fontSizePt: z.number().min(8).max(14),
      lineHeight: z.number().min(0.85).max(1.7),
      sectionSpacing: z.number().min(0).max(24),
      sectionAfter: z.number().min(0).max(15),
      entrySpacing: z.number().min(0).max(20),
      headingSizePt: z.number().min(10).max(24),
    }),
    header: z.object({
      id: IdentifierSchema,
      name: FieldSchema,
      headline: FieldSchema,
      contacts: z.array(FieldSchema).max(12),
      photoVisible: z.boolean(),
      photoSizeMm: z.number().min(15).max(55),
      photoFit: z.enum(["contain", "cover"]),
      photoAssetId: IdentifierSchema.optional(),
    }),
    sections: z.array(SectionSchema).max(30),
    assets: z
      .array(
        z.object({
          id: IdentifierSchema,
          name: z.string().max(200),
          mime: z.enum(["image/png", "image/jpeg"]),
          width: z.number().optional(),
          height: z.number().optional(),
        }),
      )
      .max(20),
    layout: z.object({
      mode: z.enum(["structured", "freeform"]),
      nodes: z.array(NodeSchema).max(31),
    }),
    source: z
      .object({
        code: z.string().max(512000),
        enabled: z.boolean(),
        autoCompile: z.boolean(),
        baseFingerprint: z.string().max(100),
        updatedAt: z.string(),
      })
      .optional(),
    importSource: z
      .object({
        name: z.string(),
        mode: z.enum(["template", "preserve"]),
        warnings: z.array(z.string()).max(100),
      })
      .optional(),
  })
  .superRefine((doc, ctx) => {
    const ids = [
      doc.header.name.id,
      doc.header.headline.id,
      ...doc.header.contacts.map((f) => f.id),
      ...doc.sections.flatMap((s) => [
        s.id,
        s.title.id,
        ...s.entries.flatMap((e) => [
          e.id,
          ...[e.title, e.subtitle, e.date, e.body, ...(e.bullets ?? [])]
            .filter(Boolean)
            .map((f) => f!.id),
        ]),
      ]),
    ];
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: "custom", message: "Document IDs must be unique." });
  });

export type Field = z.infer<typeof FieldSchema>;
export type FieldStyle = z.infer<typeof StyleSchema>;
export type Entry = z.infer<typeof EntrySchema>;
export type Section = z.infer<typeof SectionSchema>;
export type LayoutNode = z.infer<typeof NodeSchema>;
export type ResumeDocument = z.infer<typeof ResumeDocumentSchema>;
export type AssetPayload = {
  id: string;
  data: string;
  mime: "image/png" | "image/jpeg";
};
export const AssetPayloadSchema = z.object({
  id: IdentifierSchema,
  data: z
    .string()
    .max(8_500_000)
    .regex(/^[a-zA-Z0-9+/]*={0,2}$/),
  mime: z.enum(["image/png", "image/jpeg"]),
});
export function allFields(doc: ResumeDocument): Field[] {
  return [
    doc.header.name,
    doc.header.headline,
    ...doc.header.contacts,
    ...doc.sections.flatMap((s) => [
      s.title,
      ...s.entries.flatMap((e) =>
        [e.title, e.subtitle, e.date, e.body, ...(e.bullets ?? [])].filter(
          (f): f is Field => !!f,
        ),
      ),
    ]),
  ];
}
export function findField(doc: ResumeDocument, id: string) {
  return allFields(doc).find((f) => f.id === id);
}
export function fieldSection(doc: ResumeDocument, id: string) {
  return doc.sections.find(
    (s) =>
      s.id === id ||
      s.title.id === id ||
      s.entries.some(
        (e) =>
          e.id === id ||
          [e.title, e.subtitle, e.date, e.body, ...(e.bullets ?? [])].some(
            (f) => f?.id === id,
          ),
      ),
  );
}
export function uid() {
  return crypto.randomUUID();
}
export function newField(text: string): Field {
  return { id: uid(), text };
}
export function cloneDocument(
  doc: ResumeDocument,
  title: string,
): ResumeDocument {
  return {
    ...structuredClone(doc),
    id: uid(),
    metadata: { ...doc.metadata, title, updatedAt: new Date().toISOString() },
  };
}
