# Windows desktop delivery — 2026-11-22 update

The Windows desktop application is now the primary product. Electron owns a real application window, native menus and export dialogs, a sandboxed renderer, the embedded Node service and frozen Python worker. End users need no browser, Node or Python installation. Native IPC stores documents/assets/versions atomically in Windows app data, so ephemeral private loopback ports do not affect draft recovery. Closing flushes the draft and terminates only owned services. The runtime starter and PDF regression fixtures contain fictional resumes. An installed MiKTeX/TeX Live remains the PDF compiler prerequisite. See [desktop architecture and actual executable verification](docs/DESKTOP.md).

The earlier web/editor/compiler decisions below remain implementation history; browser-only delivery and the private personal default have been superseded.

Version 1.3 keeps the visual paper, CodeMirror editor and main PDF viewer mounted while modes or panels are hidden. Each main view retains its scroll position; source selection and undo history remain owned by CodeMirror. Left/right panel visibility is tracked per workspace mode, with restore controls outside the panels. Short opacity/transform transitions respect reduced motion. Compiled results have a bounded cache keyed by the effective source mode, generated or handwritten TeX, and photo settings. Manual Recompile still invokes the actual worker. PDF rendering stages a replacement page before swapping it into the viewer, retaining the last displayed page while new output renders.

Version 1.5 integrates suggestion review into the mounted main editor. A transient `ResumeDocument` preview overlays only the selected proposed field while a synchronized textarea and normal paper editing support user revisions. Ordinary changes to other fields continue through canonical editor transactions. Left-side accept/reject controls remain beside that same paper; proposed PDF compilation uses a structured clone even when custom source is enabled. Previewing or rejecting does not apply the proposed change. Acceptance checks the target's current source text and cited evidence, creates a separate variant on first acceptance, and applies either the validated proposal or explicitly edited wording. Other accepted fields remain in that variant. Pending suggestion drafts survive view/panel changes in the current session, but are not project autosave data.

The proposed-PDF clone is separate from the document used by active export actions. Before acceptance, an enabled custom LaTeX source continues to own those exports and its stored source is preserved. First acceptance switches only the tailored variant to structured compilation; the original custom-source document remains available.

Native provider settings expose Local model (Ollama) and API model (OpenAI or a compatible API). The main process privately propagates `AI_PROVIDER`, `AI_BASE_URL`, `AI_MODEL` and `AI_API_KEY` to the running editor service and waits for acknowledgment. Public renderer settings reveal provider/model status, never the saved key. `AI_PROVIDER` selects Ollama's reasoning-disabled request option and longer local inference timeout; official OpenAI and other compatible endpoints retain their respective request dialects. Installed model discovery uses the configured service, with no automatic model download. Save appears only for changed configuration, and clean discovery/testing does not rewrite settings. The installed `qwen3:8b` passed real connection and profile-tailoring checks; hosted credentials still require their own in-app test.

# Atelier CV — implementation architecture

Decision date 2026-11-19. The initial design followed a supplied TeX and PDF layout. The public repository and distributable builds use an original fictional resume.

## Decisions

Build original Next.js App Router / React / strict TypeScript code, with Zustand for transactional document state, Zod at trust boundaries, dnd-kit for accessible sorting, and PDF.js for authoritative compiled preview. The candidate audit is recorded in docs/RESEARCH.md. Do not copy AGPL applications or depend on SwiftLaTeX's older WASM runtime. Native pdfLaTeX already compiles the supplied fixture to one A4 page here.

Versioned semantic JSON is authoritative. Stable IDs identify every field, entry, section and layout node. Text is plain semantic content with field-level styling and validated URL targets; HTML never enters the compiler. An isolated Python service runs pdfLaTeX and pdfplumber. Generated source is deterministic and all text/URLs are escaped. The Windows expert workspace keeps an editable main.tex draft alongside the semantic document and compiles a bounded supported subset using local pdfLaTeX. Generated and source compilation have separate validation paths. Public web deployments keep source execution disabled unless explicitly enabled for trusted development. Arbitrary macros do not round-trip into visual fields; see docs/SOURCE_COMPILATION.md.

Word export uses `docx` in the editor to write an OpenXML package from the validated resume. The browser downloads it directly, and Electron saves it through existing file IPC. The package is assembled in memory. For an active generated LaTeX draft, a bounded parser maps recognized text and hyperlink edits back to a temporary copy and checks that regenerating the document reproduces its source body. A source draft with structural edits can be exported to PDF or saved as TeX. The menu also offers an explicit Word export of the separate visual resume.

The fast DOM paper is explicitly an editing approximation. Debounced compilation produces the actual selectable, linked PDF, rendered with PDF.js, with diagnostics and retained last good output. Structured mode follows the fixture's flow. Advanced design mode supports bounded section boxes on the first page using textpos; it warns about overlap/reading order. Typography, content, images and geometry remain semantic.

The Windows app stores documents, separate assets, history and named variants through native atomic filesystem persistence. IndexedDB remains the browser-development fallback. Both store the optional custom source draft without accounts. JSON and source ZIP provide portable backups. Server requests are stateless and temporary files are removed after each job. PDF import preserves positioned extraction provenance and exposes uncertain reconstruction for review; no claim of source-quality restoration.

The optional AI provider uses a server-side OpenAI-compatible adapter, including Ollama, with explicit opt-in and contact redaction. Windows provider settings use main-process safeStorage encryption and a narrow IPC surface; runtime changes are acknowledged privately before a save resolves. CodeMirror 6 provides source selection, history, diagnostics navigation and syntax highlighting; its MIT dependency notices ship in desktop/EDITOR-NOTICES.md. A local deterministic evidence analysis works without an LLM. Proposals are typed, evidence-checked, individually accepted/rejected and undoable. No fake provider success responses.

## Runtime boundary

```mermaid
flowchart LR
  UI[Visual editor] --> State[Validated ResumeDocument]
  State <--> Storage[Native files / browser IndexedDB]
  Source[CodeMirror main.tex] <--> State
  State --> API[Next.js API: validation, escaping, generation]
  API --> Worker[Private nonroot worker]
  Worker --> TeX[pdfLaTeX: no shell escape, bounded job]
  TeX --> PDF[PDF.js preview and PDF export]
  State --> Word[Native Word generator in the editor]
  Word --> Save[DOCX download or native save dialog]
  Upload[PDF upload] --> Worker
  Worker --> Review[Positioned extraction and import review]
  Review --> State
  State --> Analysis[Local evidence analysis / opt-in provider]
  Analysis --> Patches[Validated proposals]
  Patches --> UI
```

Docker Compose is the supported production isolation: internal worker network, no published worker port, nonroot user, read-only root filesystem, bounded tmpfs, CPU/memory/PID limits, dropped capabilities, no-new-privileges. Local Windows development uses the installed MiKTeX/Python on loopback and is for trusted single-user use only. The Docker daemon is unavailable in this execution environment; Compose verification must be reported honestly. Deploying the web app alone on serverless cannot run the native compiler.

## Visual direction

The paper is the hero: the exact French content and original navy #173B5E remain central. Chrome uses ink #142A40, slate #64748B, cool workspace #EDF1F5, white #FFFFFF and restrained blue #3069D2. Inter serves functional UI; Latin Modern is loaded locally for the document. A narrow tool rail, searchable layer tree, generous ruler-framed canvas and context inspector create a professional design workspace. Selection outlines and guide lines carry meaning; no decorative marketing UI.

## Sequence and acceptance

1. Baseline compile/visual verification; schema and fixture parser; genuine editing → source → PDF, autosave and undo.
2. Layer/entry sorting, styles, links, photo assets, templates, snapshots, keyboard and bounded design mode.
3. PDF extraction → review → corrected document → new compiled PDF, tested on two layouts.
4. JD evidence analysis, optional provider, accept/reject and variants.
5. Unit, worker integration, Playwright workflows, build, visual review and honest feature matrix.

Remaining or partial features are recorded in README.md rather than represented by inert controls.

## Local model inference budget

The Ollama adapter receives a bounded set of source-validated candidate edits and returns a short candidate-ID ranking. Candidates cover profile, technical and transversal axes when supported. The profile can have concise and source-supported editorial variants, giving the model an actual choice without asking an 8B model to repeat long before/after/evidence objects. Only validated candidates can reach the editor, and at most one suggestion targets each field. A supported draft per axis remains available even if the model ranks fewer changes. The model cannot introduce arbitrary resume wording through this path. Hosted compatible providers retain the schema-constrained proposal adapter, with supported axis drafts added when needed. Users can explicitly edit wording before accepting it.

Profile candidates use a validated evidence plan: an existing professional introduction, job-relevant skills already documented in the skills section, and an optional exact existing project/experience sentence. Composition removes legacy generated skill prefixes rather than treating them as new career evidence. Output must match the deterministic rendering of this plan, so repeated tailoring avoids nested “Compétences clés” lines. Skills-list plans reorder or focus unchanged existing items within the original technical/transversal field; unsupported or negated skills and duplicate items are rejected. Citation validity is rechecked at acceptance.

`resume-assessment.ts` compares the complete structured document with recognized technical/interpersonal requirements, seniority and years-of-experience cues. It returns a documented-fit verdict, narrative explanation, strengths, related-but-unverified skills, gaps, improvement actions and a status for each of the three requested axes. This assessment is transparent deterministic guidance, not a model-generated hiring decision or a guaranteed ATS result. The selected model is still actually contacted for configured analysis even if there are no candidate edits. Missing evidence remains a gap, rather than a fabricated suggestion.

Both local and API adapters can accept optional catalog-ID selections for evidence emphasis (`strengthIds` and `priorityGapIds`). Only IDs referring to verified catalog entries are valid; the model can reorder existing strengths/gaps but cannot add claims or alter the deterministic verdict. `assessment.modelPrioritized` records when valid model selections were applied. Omitting optional priority selections keeps the base evidence order.

Current behavior, limits and verification are recorded in [version 1.5 tailoring](docs/history/TAILORING_1_5.md). Historical qwen3:8b timings and original-document protection remain in [Ollama verification](docs/history/OLLAMA_LIVE_CHECK.md) and [the version 1.4 regression report](docs/history/TAILORING_FIX.md).
