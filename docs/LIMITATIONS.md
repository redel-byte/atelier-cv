# Windows desktop update

The Windows distribution now bundles Electron/Node and a frozen Python worker, uses native save dialogs and stores documents under `%APPDATA%/Atelier CV/workspace` through narrow IPC. Its starter is wholly fictional. Earlier browser/IndexedDB/private-starter limitations below apply only to the optional legacy web development mode. MiKTeX or TeX Live is still required for genuine PDF export. See [current desktop setup and tested boundaries](DESKTOP.md).

# Current scope and limitations

This implementation is an independently authored, self-hostable editor. Semantic JSON feeds both the pdfLaTeX pipeline and the native Word generator. See [architecture](../ARCHITECTURE.md), [research and licenses](RESEARCH.md), and [setup/feature matrix](../README.md).

## Visual editing and export

- The DOM editor is an immediate, approximate canvas. Browser font shaping, line breaking, justified spacing and page flow can differ from TeX. PDF preview is authoritative. The original fixture has a one-page PDF baseline; automated regression checks compare major vertical anchors, page geometry, text and links, rather than claiming identical pixels.
- Structured mode flows into additional PDF pages and supports deliberate page breaks. The fast editor is a continuously growing paper view, not a complete TeX pagination simulator. Review every compiled page before export.
- Free canvas supports section boxes on the first page with 0.5 mm positioning, width and position locks. It does not support arbitrary per-glyph transforms, rotation, grouping, stacking controls, rich shape composition or automatic multi-page flow. Overlap/reading-order warnings are explicit. A section can overlap another; the application does not guarantee an ATS-safe order after arbitrary movement.
- Fonts are Latin Modern, Helvetica and Times. French diacritics and common Latin symbols are supported. Arabic/RTL, CJK and arbitrary emoji need a future LuaLaTeX/XeLaTeX template and suitable embedded fonts. Unsupported glyphs may produce a compiler error; errors retain the last successful preview.
- Field formatting is semantic/plain text with field-level bold, italic, color, size, line-height and supported alignment. It is not a general rich-text editor with arbitrary mixed spans. Contacts are editable fields/URLs; contact count and line wrapping follow the known header subset. There is no arbitrary HTML/TeX injection path.
- The Windows LaTeX workspace edits and compiles a separate main.tex draft with supported packages, custom text/layout macros and the current photo.png. It does not support arbitrary external files, multi-file projects, bibliography tools, shell commands or lossless reconstruction into visual fields. Public web source execution is disabled by default. See [source compilation](SOURCE_COMPILATION.md).
- JSON project export includes separate asset payloads in the outer package, and the canonical document references asset IDs. Source ZIP includes TeX and assets.
- DOCX uses the visual resume's visible fields and section order in a single column, with Word-compatible font substitutes. Photos and free-canvas positions are omitted. Installed fonts and each word processor determine glyph coverage and pagination. Native text and headings support local extraction checks, and individual ATS results can vary.
- Active LaTeX drafts can export to Word when their generated structure is intact and edits are confined to supported field text and existing link targets. For other source changes, the menu offers a separate Word export from the Editor draft.

## PDF reconstruction

- Digital PDFs with selectable text are supported up to 10 MB / 10 pages. Extraction retains glyph-derived lines, fonts, sizes, colors, source-page bounding boxes, links and image metadata. The reconstruction infers standard French/English resume headings, skills, dates, paragraphs and entries; review is required.
- Two-column PDFs receive glyph-gutter detection and reading-order warnings. Complex layouts, sidebars without whitespace gutters, tables, charts, unusual encodings and vector outlines can be grouped incorrectly. Unknown sections may become a custom section. You can correct extracted text in Import Review before saving.
- “Preserve styling” is approximate. Supported font families and field sizes/colors are mapped; dark header backgrounds and arbitrary graphic compositions are not recreated. The reliable option rebuilds the content into the selected semantic template.
- Embedded photo bytes are not automatically restored. Upload the original photo separately. Hyperlinks are retained where bounding boxes can be associated with fields.
- Scanned/image-only PDFs are detected with a clear OCR fallback message. An OCR engine is not installed or invoked by this app. Create a searchable PDF with a trusted local OCR tool, then import it; verify every uncertain result. Password-protected PDFs must be unlocked externally first.
- Hyphenation, ligatures and superscripts may need manual correction. A PDF is a painted page, so recovering its original source-quality design is not guaranteed.

## Career assistant

- The default mode is deterministic local keyword/evidence analysis. It has no LLM dependency and makes no external provider request. Its technology dictionary is finite and strongest for software/data resumes. Coverage is a transparent heuristic, not a guaranteed ATS score or hiring prediction.
- Documented matches, related experience and missing/unverified requirements are separate. Missing requirements remain gaps, not new claimed qualifications. Local edits shorten existing complete sentences or reorder existing skill items.
- An OpenAI-compatible provider (including an appropriately configured Ollama endpoint) is optional. Configure it through Help > AI provider settings, then explicitly enable its checkbox in Assistant. Credentials are Windows-protected; model discovery and a neutral connection probe are available. A connection test does not establish that the model supports grounded structured proposals; see [AI setup](AI_SETUP.md). Contact fields are omitted and recognizable contact strings are redacted across the request. This is data minimization, not a guarantee that every identifying fact in prose is anonymous. Provider terms, retention and charges remain the operator's responsibility.
- Provider output must match the proposal schema, quote actual resume/JD evidence and match the current field value. Automatic eligibility is intentionally conservative: complete original sentences or unchanged comma-separated skill-list items. Unsupported paraphrases, new metrics/qualifications and cross-field claim transfer are rejected with a visible explanation. Broad generative rewriting and cover letters are future work.
- Accept/reject is per proposal. First acceptance creates a distinct tailored variant; the source document remains saved. Comparison compiles both versions. Keyword coverage can be re-analyzed after edits; there is no continuous inferred hiring model.

## Persistence, deployment and security

- Windows documents, assets, source drafts and named versions live in native app-data storage. Browser development uses IndexedDB. There are no accounts, collaboration, cloud sync or cross-device recovery. Normal draft autosave is debounced and flushed on close. Download JSON backups before clearing application/browser data or changing devices. Session undo history is memory-only; named versions and source drafts survive reload.
- The shipped starter and public regression fixtures are fictional. The app is designed for local use and comes without a public deployment or authentication gateway.
- Native Windows/WSL development runs trusted generated TeX using local MiKTeX/TeX Live. A subprocess timeout is not a security sandbox. Use the supplied nonroot, read-only, resource-bounded Docker worker on its internal network for deployment. Do not expose the worker API or mount the Docker socket. Public multi-tenant hosting needs additional authentication, quotas, per-job isolation and operational security review.
- Docker network isolation prevents the worker's ordinary external egress; its private API remains reachable by the web container. TeX shell escape is disabled, executable source/packages are allowlisted, temporary jobs are removed and sizes/time/concurrency are bounded. This configuration is defense in depth, not a claim of a formally verified TeX sandbox.
- Docker Compose could not be launched in the authoring environment because Docker Desktop's daemon was unavailable. Configuration and native workflows can be checked separately; container build/runtime still require verification on an active Linux Docker engine.
- There is no deployment to a public service, paid provider dependency, URL job-description fetcher, automatic job application, email sending or external resume publication.

## Future work

1. OCR with explicit local model download/processing controls and confidence review.
2. Rich semantic inline spans, custom heading inference, more robust table/column parsing and automatic image recovery.
3. Unicode/RTL engine templates and full pagination in the editing canvas.
4. Multi-page free canvas, per-object transform constraints, grouping and richer alignment guides.
5. Optional accounts/sync, authenticated hosted deployments, job quotas and stronger per-job isolation.
6. Expanded profession dictionaries and carefully validated evidence-based paraphrasing.
