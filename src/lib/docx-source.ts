import { generateLatex, latexEscape, safeUrl } from "./latex";
import { allFields, type ResumeDocument } from "./schema";

const fieldMarker = /(ATELIERCVFIELD\d+END)/g;
const languageSeparator = String.raw` \quad\textbar\quad `;
const escapedCharacters = new Map(
  Array.from(
    "\\{}%$&_#^~²³–—\u00a0‘’“”•→≤≥×€\n",
    (character) => [latexEscape(character), character] as const,
  ),
);
const escapedTokens = new RegExp(
  [...escapedCharacters.keys(), languageSeparator]
    .sort((a, b) => b.length - a.length)
    .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|"),
  "g",
);

function readField(value: string, isUrl: boolean) {
  return value.replace(escapedTokens, (token) => {
    if (token === languageSeparator) return " | ";
    // Literal ASCII punctuation is significant in link targets.
    if (isUrl && !token.startsWith("\\")) return token;
    return escapedCharacters.get(token) ?? token;
  });
}

function documentBody(code: string) {
  return code.slice(code.indexOf("\\begin{document}"));
}

/**
 * Project text/link edits in generated TeX onto the visual fields. The surrounding
 * TeX must still match the generator, and re-emitting the edited fields must
 * reproduce the entire active body. This never executes TeX or drops raw macros.
 */
export function resumeFromActiveLatex(
  doc: ResumeDocument,
): ResumeDocument | undefined {
  if (!doc.source?.enabled) return doc;
  const source = doc.source.code.replace(/\r\n/g, "\n");
  const baseline = generateLatex(doc);
  if (source === baseline) return doc;
  const body = "\\begin{document}";
  const start = source.indexOf(body);
  if (
    start !== baseline.indexOf(body) ||
    source.slice(0, start) !== baseline.slice(0, start)
  )
    return undefined;

  const template = structuredClone(doc);
  const edited = structuredClone(doc);
  const originals = allFields(doc);
  const edits = allFields(edited);
  const languageFields = new Set(
    doc.sections.flatMap((section) =>
      section.entries
        .filter((entry) => entry.kind === "languages")
        .map((entry) => entry.body?.id),
    ),
  );
  const readers = new Map<string, (raw: string) => void>();

  allFields(template).forEach((field, i) => {
    const original = originals[i];
    field.text = `ATELIERCVFIELD${i * 2}END`;
    readers.set(field.text, (raw) => {
      // Preserve the exact structured spelling when TeX hasn't changed this field.
      const oldText = languageFields.has(original.id)
        ? original.text
            .split(/\s*\|\s*/)
            .map(latexEscape)
            .join(languageSeparator)
        : latexEscape(original.text);
      if (raw !== oldText) edits[i].text = readField(raw, false);
    });
    if (safeUrl(original.url)) {
      const marker = `ATELIERCVFIELD${i * 2 + 1}END`;
      field.url = `https://example.invalid/${marker}`;
      // The URL slot includes the sentinel host so a user can change domains.
      readers.set(marker, (raw) => {
        edits[i].url = readField(raw, true);
      });
    }
  });

  const lines = documentBody(source).split("\n");
  const templateLines = documentBody(generateLatex(template))
    .replace(/https:\/\/example\.invalid\/(?=ATELIERCVFIELD\d+END)/g, "")
    .split("\n");
  if (lines.length !== templateLines.length) return undefined;

  for (const [i, line] of templateLines.entries()) {
    const [prefix, ...parts] = line.split(fieldMarker);
    const actual = lines[i];
    if (!actual.startsWith(prefix)) return undefined;
    let cursor = prefix.length;
    for (let j = 0; j < parts.length; j += 2) {
      const [marker, separator] = [parts[j], parts[j + 1]];
      const end =
        j === parts.length - 2
          ? actual.endsWith(separator)
            ? actual.length - separator.length
            : -1
          : actual.indexOf(separator, cursor);
      if (end < cursor) return undefined;
      readers.get(marker)?.(actual.slice(cursor, end));
      cursor = end + separator.length;
    }
    if (cursor !== actual.length) return undefined;
  }

  return documentBody(generateLatex(edited)) === documentBody(source)
    ? edited
    : undefined;
}
