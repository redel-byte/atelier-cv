import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  Tab,
  TabStopType,
  TextRun,
  UnderlineType,
  type IParagraphOptions,
  type IStylesOptions,
} from "docx";
import { safeUrl } from "./latex";
import {
  ResumeDocumentSchema,
  type Entry,
  type Field,
  type FieldStyle,
  type ResumeDocument,
} from "./schema";

export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const fonts = {
  "Latin Modern": "Cambria",
  Helvetica: "Arial",
  Times: "Times New Roman",
};
const alignments = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};
const pt = (points: number) => Math.round(points * 20);
const mm = (millimeters: number) => pt((millimeters * 72) / 25.4);
const lineSpacing = (ratio: number) => Math.round(ratio * 240);
const fontSize = (points: number) => Math.round(points * 2);
const bullet = { reference: "resume-bullets", level: 0 };

function xmlText(text: string) {
  // XML 1.0 excludes most ASCII controls and unpaired UTF-16 surrogates.
  return text.replace(
    /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
    "�",
  );
}

function linkTarget(field: Field) {
  if (field.url) return safeUrl(field.url);
  const text = field.text.trim();
  if (/^(?:https?:\/\/|mailto:|tel:)/i.test(text)) return safeUrl(text);
  if (/^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/u.test(text))
    return safeUrl(`mailto:${text}`);
  if (/^(?:www\.|(?:github|linkedin)\.com\/)/i.test(text))
    return safeUrl(`https://${text}`);
}

function fieldRuns(field: Field, defaults?: FieldStyle) {
  const style = { ...defaults, ...field.style };
  const url = linkTarget(field);
  const size =
    style.fontSizePt === undefined ? undefined : fontSize(style.fontSizePt);
  const runs = xmlText(field.text)
    .split(/\r\n?|\n/)
    .flatMap((line, index) =>
      line.split(/(\t)/).map(
        (part, position) =>
          new TextRun({
            ...(part === "\t" ? { children: [new Tab()] } : { text: part }),
            break: index && position === 0 ? 1 : undefined,
            style: url ? "Hyperlink" : undefined,
            bold: style.bold,
            boldComplexScript: style.bold,
            italics: style.italic,
            italicsComplexScript: style.italic,
            color: style.color?.slice(1),
            size,
            sizeComplexScript: size,
          }),
      ),
    );
  return url ? [new ExternalHyperlink({ children: runs, link: url })] : runs;
}

function fieldParagraph(
  field: Field,
  options: IParagraphOptions,
  defaults?: FieldStyle,
) {
  const style = { ...defaults, ...field.style };
  return new Paragraph({
    widowControl: true,
    ...options,
    alignment: style.align ? alignments[style.align] : options.alignment,
    spacing:
      style.lineHeight === undefined
        ? options.spacing
        : { ...options.spacing, line: lineSpacing(style.lineHeight) },
    children: fieldRuns(field, defaults),
  });
}

const hasText = (field?: Field): field is Field => !!field?.text.trim();
const hasParagraphStyle = (field?: Field) =>
  field?.style?.align !== undefined || field?.style?.lineHeight !== undefined;

// A conservative width estimate leaves room for font substitution in Word.
function fitsOnOneLine(
  first: Field,
  second: Field,
  width: number,
  defaultSize: number,
) {
  const size = Math.max(
    first.style?.fontSizePt ?? 0,
    second.style?.fontSizePt ?? 0,
    defaultSize,
  );
  return (
    !/[\r\n\t]/u.test(first.text + second.text) &&
    (first.text.length + second.text.length + 3) * pt(size) * 0.85 < width
  );
}

function entryParagraphs(
  entry: Entry,
  width: number,
  defaultSize: number,
  style: FieldStyle | undefined,
  before: number,
) {
  const { title, date, subtitle, body } = entry;
  const bullets = (entry.bullets ?? []).filter(hasText);
  const paragraphs: Paragraph[] = [];
  const hasDetails = hasText(subtitle) || hasText(body) || bullets.length > 0;
  const intro = { style: "ResumeEntryTitle", spacing: { before } };
  const dateStyle = {
    ...style,
    italic:
      entry.kind === "experience" || entry.kind === "project"
        ? true
        : style?.italic,
  };
  let inlineDate = false;
  let inlineSkill = false;
  if (hasText(title)) {
    inlineDate =
      hasText(date) &&
      fitsOnOneLine(title, date, width, style?.fontSizePt ?? defaultSize) &&
      !hasParagraphStyle(title) &&
      !hasParagraphStyle(date) &&
      !style?.align &&
      !style?.lineHeight;
    inlineSkill =
      entry.kind === "skill" &&
      !hasText(date) &&
      !hasText(subtitle) &&
      hasText(body) &&
      !hasParagraphStyle(title) &&
      !hasParagraphStyle(body);

    if (inlineDate && date) {
      paragraphs.push(
        new Paragraph({
          ...intro,
          widowControl: true,
          keepNext: hasDetails,
          tabStops: [{ type: TabStopType.RIGHT, position: width }],
          children: [
            ...fieldRuns(title, style),
            new TextRun({ children: [new Tab()] }),
            ...fieldRuns(date, { ...dateStyle, bold: dateStyle.bold ?? false }),
          ],
        }),
      );
    } else if (inlineSkill && body) {
      paragraphs.push(
        new Paragraph({
          style: "ResumeBody",
          widowControl: true,
          spacing: {
            before,
            line: style?.lineHeight && lineSpacing(style.lineHeight),
          },
          alignment: style?.align ? alignments[style.align] : undefined,
          children: [
            ...fieldRuns(title, { ...style, bold: style?.bold ?? true }),
            new TextRun(" – "),
            ...fieldRuns(body, style),
          ],
        }),
      );
    } else {
      paragraphs.push(
        fieldParagraph(
          title,
          { ...intro, keepNext: hasText(date) || hasDetails },
          style,
        ),
      );
    }
  }

  if (hasText(date) && !inlineDate)
    paragraphs.push(
      fieldParagraph(
        date,
        {
          style: "ResumeDate",
          spacing: paragraphs.length ? undefined : { before },
          keepNext: hasDetails,
        },
        dateStyle,
      ),
    );
  if (hasText(subtitle))
    paragraphs.push(
      fieldParagraph(
        subtitle,
        {
          style: "ResumeSubtitle",
          spacing: paragraphs.length ? undefined : { before },
          keepNext: hasText(body) || bullets.length > 0,
        },
        style,
      ),
    );
  if (hasText(body) && !inlineSkill)
    paragraphs.push(
      fieldParagraph(
        body,
        {
          style: "ResumeBody",
          spacing: paragraphs.length ? undefined : { before },
        },
        style,
      ),
    );
  for (const item of bullets)
    paragraphs.push(
      fieldParagraph(
        item,
        {
          style: "ResumeBullet",
          spacing: paragraphs.length ? undefined : { before },
          numbering: bullet,
        },
        style,
      ),
    );
  return paragraphs;
}

function resumeStyles(doc: ResumeDocument): IStylesOptions {
  const t = doc.theme;
  const accent = t.accent.slice(1);
  const font = fonts[t.fontFamily];
  const size = fontSize(t.fontSizePt);
  const headingSize = fontSize(t.headingSizePt);
  const titleSize = fontSize(Math.max(t.headingSizePt + 6, 22));
  const language = /^[a-z]{2,3}(?:[-][a-z\d]{2,4})*$/i.test(
    doc.metadata.language,
  )
    ? { value: doc.metadata.language }
    : undefined;
  return {
    default: {
      document: {
        run: { font, size, sizeComplexScript: size, color: "222222", language },
        paragraph: { spacing: { line: lineSpacing(t.lineHeight), after: 0 } },
      },
      title: {
        basedOn: "Normal",
        next: "ResumeHeadline",
        quickFormat: true,
        run: { size: titleSize, sizeComplexScript: titleSize, bold: true },
        paragraph: { spacing: { after: pt(3) }, keepNext: true },
      },
      heading1: {
        basedOn: "Normal",
        next: "ResumeBody",
        quickFormat: true,
        run: {
          size: headingSize,
          sizeComplexScript: headingSize,
          bold: true,
          color: accent,
        },
        paragraph: {
          outlineLevel: 0,
          spacing: { before: pt(t.sectionSpacing), after: pt(t.sectionAfter) },
          border:
            doc.templateId === "minimal"
              ? undefined
              : {
                  bottom: {
                    style: BorderStyle.SINGLE,
                    size: 4,
                    color: accent,
                    space: 1,
                  },
                },
        },
      },
      hyperlink: {
        run: { color: accent, underline: { type: UnderlineType.SINGLE } },
      },
    },
    paragraphStyles: [
      {
        id: "ResumeHeadline",
        name: "Resume Headline",
        basedOn: "Normal",
        quickFormat: true,
        run: { color: accent, size: fontSize(t.fontSizePt + 2) },
        paragraph: { spacing: { after: pt(4) }, keepNext: true },
      },
      {
        id: "ResumeContact",
        name: "Resume Contact",
        basedOn: "Normal",
        quickFormat: true,
        paragraph: { spacing: { after: pt(1) } },
      },
      {
        id: "ResumeEntryTitle",
        name: "Resume Entry Title",
        basedOn: "Normal",
        next: "ResumeBody",
        quickFormat: true,
        run: { bold: true },
      },
      {
        id: "ResumeDate",
        name: "Resume Date",
        basedOn: "Normal",
        quickFormat: true,
        paragraph: { alignment: AlignmentType.RIGHT },
      },
      {
        id: "ResumeSubtitle",
        name: "Resume Subtitle",
        basedOn: "Normal",
        quickFormat: true,
        run: { italics: true },
      },
      {
        id: "ResumeBody",
        name: "Resume Body",
        basedOn: "Normal",
        quickFormat: true,
      },
      {
        id: "ResumeBullet",
        name: "Resume Bullet",
        basedOn: "Normal",
        quickFormat: true,
      },
    ],
  };
}

/** Build native, flowing Word content from the same visual model used by LaTeX. */
export async function generateDocx(document: ResumeDocument): Promise<Blob> {
  const doc = ResumeDocumentSchema.parse(document);
  const { name, headline, contacts } = doc.header;
  const { top, right, bottom, left } = doc.page.marginsMm;
  const width = mm(doc.page.format === "A4" ? 210 : 215.9);
  const height = mm(doc.page.format === "A4" ? 297 : 279.4);
  const contentWidth = width - mm(left) - mm(right);
  const children: Paragraph[] = [];
  if (hasText(name))
    children.push(fieldParagraph(name, { heading: HeadingLevel.TITLE }));
  if (hasText(headline))
    children.push(fieldParagraph(headline, { style: "ResumeHeadline" }));
  const contactFields = contacts.filter(hasText);
  for (let index = 0; index < contactFields.length; index++) {
    const contact = contactFields[index];
    const next = contactFields[index + 1];
    if (
      next &&
      !hasParagraphStyle(contact) &&
      !hasParagraphStyle(next) &&
      fitsOnOneLine(contact, next, contentWidth, doc.theme.fontSizePt)
    ) {
      children.push(
        new Paragraph({
          style: "ResumeContact",
          widowControl: true,
          children: [
            ...fieldRuns(contact),
            new TextRun(", "),
            ...fieldRuns(next),
          ],
        }),
      );
      index++;
    } else {
      children.push(fieldParagraph(contact, { style: "ResumeContact" }));
    }
  }

  for (const section of doc.sections.filter((section) => section.visible)) {
    const entries: Paragraph[] = [];
    for (const entry of section.entries)
      entries.push(
        ...entryParagraphs(
          entry,
          contentWidth,
          doc.theme.fontSizePt,
          section.style,
          entries.length ? pt(doc.theme.entrySpacing) : 0,
        ),
      );
    const pageBreakBefore =
      children.length > 0 &&
      doc.layout.mode === "structured" &&
      section.pageBreakBefore;
    if (hasText(section.title)) {
      children.push(
        fieldParagraph(
          section.title,
          {
            heading: HeadingLevel.HEADING_1,
            keepNext: entries.length > 0,
            pageBreakBefore,
          },
          section.style,
        ),
      );
    } else if (pageBreakBefore && entries.length) {
      // A blank title still has an editable heading when it owns a page break.
      children.push(
        fieldParagraph(section.title, {
          heading: HeadingLevel.HEADING_1,
          keepNext: true,
          pageBreakBefore: true,
        }),
      );
    }
    children.push(...entries);
  }

  const file = new Document({
    title: xmlText(doc.metadata.title),
    creator: xmlText(name.text),
    styles: resumeStyles(doc),
    numbering: {
      config: [
        {
          reference: bullet.reference,
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "•",
              style: {
                run: { font: fonts[doc.theme.fontFamily] },
                paragraph: {
                  indent: { left: 320, hanging: 200 },
                  leftTabStop: 320,
                },
              },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width, height },
            margin: {
              top: mm(top),
              right: mm(right),
              bottom: mm(bottom),
              left: mm(left),
            },
          },
        },
        children: children.length
          ? children
          : [new Paragraph({ style: "ResumeBody" })],
      },
    ],
  });
  return new Blob([await Packer.toArrayBuffer(file)], { type: DOCX_MIME });
}
