# Atelier CV for Windows

A Windows desktop resume editor with local autosave, PDF import and reconstruction, genuine LaTeX PDF export, and editable Word export. The Editor, LaTeX, and PDF views retain their working state when switching. You can review and edit suggestions from an installed Ollama model or a hosted AI provider before applying them. The packaged app opens in its own Windows window with native menus and save dialogs.

## Install or run

To run locally, follow [Build from source](#build-from-source). The `npm run desktop:dist` command puts the Windows installer and portable executable in `release/`. An unpacked build keeps its editor and document tools in the `resources` directory next to the executable.

The application and its Python document worker are bundled. **PDF export still needs MiKTeX or TeX Live installed on the PC.** Atelier CV detects the normal MiKTeX location. Use **Help > Check LaTeX installation** to check it, open the official installer or choose an existing `pdflatex.exe`. Editing, saving projects and source export remain available without a compiler.

The builds are unsigned local builds. No signing certificate or public update service is configured.

## Fictional starter and your documents

The first-run resume is **Alex Morgan**, a wholly fictional French example. Names, contact links, employer, projects, education and language levels are examples, not the original owner's personal resume. It preserves the supplied A4 layout and editable sections. Replace the example facts with your own before applying for a role.

Use **File > New example resume** or **Documents > New example resume** for another copy. Existing drafts are retained. The public test suite uses fictional resumes in TeX and PDF format. See [fictional starter checks](docs/FICTIONAL_STARTER.md).

Resumes, photos and named versions are saved in `%APPDATA%\Atelier CV\workspace`. The application flushes the current draft before closing. Data is independent of browser storage and of changing internal service ports. Export an **Editable project JSON** for backups or transfer to another PC. To transfer a draft from the earlier browser prototype, export its JSON there and import it in the desktop application.

## Use the editor

1. In **Editor**, double-click text on the paper, type, and press Enter. **Properties** changes the selected element’s formatting, links and geometry. In **Content**, drag sections or entries, or sort them with Space, the arrow keys, and Space again.
2. Use **Styles** for paper size, margins and typography. **Templates** controls the overall design and **Assets** manages the photo. Undo and redo reverse content, style and order changes. Save checkpoints from **History** or open version history from **Documents**.
3. **PDF preview** renders the real compilation. TeX determines PDF line breaks and pages. The Export menu also offers editable Word, `.tex`, a LaTeX/asset ZIP and the JSON project. The desktop app uses the Windows save dialog.
4. Import a digital PDF, compare it with editable reconstruction, correct text and save as a separate resume. Scanned PDFs have a clear OCR fallback; OCR is not included.
5. Open **AI assistant** to use **Chat** or **Job Tailoring**. Configure a model in **Settings** when needed and use **Evidence & Context** to opt into GitHub lookup. Open **Suggestion Review** to accept or reject changes individually, or preview job wording on the paper. See the [GitHub MCP setup and CV chat guide](docs/CV_CHAT.md).

The button in the app header toggles the navigation rail. The left and right buttons above the visual canvas restore the editor’s tool panel and inspector. The visual canvas, LaTeX and PDF views stay mounted during workspace changes, preserving source history and the current rendering. Motion respects reduced-motion preferences.

## Edit LaTeX source

Open **LaTeX** from the navigation rail or **View > LaTeX source workspace**. The first visit creates an editable `main.tex` from your visual resume. Edit it directly beside the real PDF preview. **Auto compile** recompiles after a short typing pause; turn it off to compile only with **Recompile** or **Ctrl+Enter**. Resize the divider to give code or PDF more space. Toolbar buttons toggle project files, source and PDF panes; closing one main pane keeps the other available. **Logs** can also close and reopen.

**Logs** shows compiler diagnostics. Click a line-numbered error to jump to its location in `main.tex`. A failed compilation keeps the last successful PDF visible while you correct the source. PDF and source exports use the active source draft, and **Save project ZIP** includes `main.tex`, resume JSON and the current photo when present. Autosave and editable JSON backups retain the source draft and its auto-compile setting.

The visual resume and handwritten source are separate drafts. **Editor** resumes visual editing without deleting your source; reopening **LaTeX** restores it. **Generate from visual** replaces `main.tex` with a fresh copy of the structured resume. Changes to arbitrary LaTeX are not parsed back into visual sections. See [supported source compilation and its limits](docs/SOURCE_COMPILATION.md).

## Export to Word

Choose **Export > Word document** or **File > Export Word…** in the desktop app. Word generation runs locally and works without MiKTeX or TeX Live. The document uses editable headings, paragraphs, lists and links. It flows in a single column in the visible section order. Page size, margins, theme colors and supported field styling carry over. Word chooses its own line and page breaks, and the export omits the photo and free-canvas positions.

With the LaTeX draft active, Word export accepts text and link-target edits within fields of the current generated source. Changes to macros, layout or section structure require **Word from visual resume** to export the separate Editor draft. Use **PDF document** to export the active LaTeX compilation. Both drafts are kept when you export.

For a local development check, run `npm ci` and `npm run dev`, open the editor and download a Word document. Use `npx vitest run tests/docx.test.ts` for archive and text checks and `npm run test:e2e -- tests/e2e/docx.pw.ts` for the download checks while the editor is running.

## Review AI suggestions on the resume

After analysis, **Job Tailoring** presents an overall documented fit assessment: strengths, transferable experience, missing or unverified requirements, and practical improvements. Three section summaries cover **Profile**, **Technical skills** and **Transversal skills**. Each identifies available suggestions or explains why more evidence is needed or no useful change is available. Keyword coverage remains available under **Keyword evidence**; it is a heuristic, not a hiring prediction.

Choose **Edit on resume** to focus a suggestion in the main editor. Its wording appears in the highlighted resume field and the synchronized **Proposed text** input. **Accept suggestion**, **Accept edited text** and **Reject suggestion** sit beside the same resume. **Suggestion Review** brings together the pending and reviewed proposals from tailoring and chat. Other resume fields remain editable while a suggestion is pending. Use **Preview suggested PDF** to inspect its actual LaTeX output, then **Resume editing** to continue on the paper.

Previewing or rejecting does not apply the proposed change. The first accepted suggestion creates a separate tailored variant; later accepted edits build on that variant. Wording you revise is an explicit user edit. Pending suggestion drafts survive view/panel switches during the current session, but must be accepted to retain them after closing. Custom LaTeX stays separate: suggestions use the structured resume and do not rewrite handwritten macros. See [version 1.5 behavior and verification](docs/history/TAILORING_1_5.md); [the earlier workspace report](docs/history/WORKSPACE_RELEASE.md) records historical behavior.

When custom LaTeX is active, exports continue to use that source until you accept a suggestion. **Preview suggested PDF** does not change the active source or redirect exports. Acceptance switches only the tailored variant to structured output; the original custom-source resume remains available.

## Project layout

- `src/` contains the editor and web API. `worker/` handles PDF extraction and LaTeX compilation.
- `desktop/` contains the Windows shell and build assets. `scripts/` contains build and verification commands.
- `tests/` and `fixtures/` contain automated checks and fictional sample resumes.
- `docs/` contains current guides. [Release and verification history](docs/history) contains earlier results.
- Local builds and test artifacts are generated under `release/`, `desktop-build/`, `.next/`, and `output/`.

## Build from source

Prerequisites: Windows x64, **Node.js 24 LTS**, **Python 3.12+**, and MiKTeX/TeX Live for compilation. System Python is needed only to build the frozen worker, not to use the packaged application.

```powershell
npm ci
python -m pip install -r requirements-desktop.txt
npm run desktop:prepare
npm run desktop
```

Create installer and portable artifacts:

```powershell
npm run desktop:dist
```

`desktop:prepare` builds and packages the production editor, freezes the Python worker and creates Windows icon resources. `desktop:dist` then produces x64 NSIS and portable executables in `release/`. To repackage already prepared resources, use `npm run desktop:pack` for an unpacked executable or invoke electron-builder with the checked-in configuration.

The desktop runtime uses Electron with an isolated, sandboxed renderer, narrow IPC, private loopback-only services, native filesystem persistence and owned-child-process cleanup. The frozen worker includes its Python runtime and parser. Editable source compilation uses a supported command/package subset with file and shell operations restricted. [Desktop architecture, licenses and verification](docs/DESKTOP.md) explains the boundaries; [ARCHITECTURE.md](ARCHITECTURE.md) retains the document/compiler architecture and original research decisions.

## Verify

```powershell
npm ci
python -m pip install -r requirements-dev.txt
npm run typecheck
npm test
python -m unittest worker.test_worker worker.test_source
```

Run the browser tests with Chromium installed and the editor and document worker running via `npm run dev:all`.

```powershell
npx playwright install chromium
npm run test:e2e
```

For native desktop verification, build the standalone editor and frozen worker before running the desktop checks.

```powershell
python -m pip install -r requirements-desktop.txt
npm run desktop:prepare
python tests/desktop-worker.smoke.py
npm run test:desktop
```

Test the packaged executable with the same native workflows:

```powershell
$env:ATELIER_DESKTOP_EXE = (Resolve-Path '.\release\win-unpacked\Atelier CV.exe').Path
npm run test:desktop
```

The tests exercise real native windows, PDF compilation, file writes, reconstruction and process cleanup. Only deterministic native save-dialog choices are substituted. The packaged run can restrict its launch PATH to Windows directories to demonstrate that neither system Node nor Python is required. Browser and desktop reports are generated under `output/playwright/browser/` and `output/playwright/desktop/`. Each folder contains `report/index.html`, `results.json`, and test artifacts. See [desktop verification](docs/DESKTOP.md) and the earlier [browser workflow report](docs/history/TEST_REPORT.md).

## Optional AI provider

Open **Help > AI provider settings** or **Settings > Artificial intelligence** to choose **Local model** (Ollama) or **API model**. Model choices come from the selected service. The application never downloads a model automatically.

For the installed local model, choose **Local model**, keep `http://127.0.0.1:11434/v1`, click **Load installed models**, select **qwen3:8b** and click **Test connection**. Start Ollama first if its service is stopped. Local Ollama normally needs no API key. A cold model can take longer, and the settings test allows up to 90 seconds. Version 1.4 passed a real local-model profile-tailoring request in about 18 seconds; the reviewed wording also appeared in the compiled PDF.

For a hosted provider, choose **API model** and select OpenAI, Anthropic Claude, Google Gemini, Cohere, Azure OpenAI, OpenRouter, Groq, DeepSeek, Mistral, xAI, Together AI or Fireworks AI. **Custom OpenAI-compatible API** works with any service or gateway that exposes Chat Completions. The preset supplies its base URL when available. For Azure, use the resource's `/openai/v1` base URL and enter the deployment name as the model. Add the provider's API key, then use **Load models** or enter a text/chat model and click **Test connection**. The test sends a neutral prompt and shows the response and duration.

For the local web app or Compose, set `AI_PROVIDER`, `AI_BASE_URL`, `AI_MODEL` and, when needed, `AI_API_KEY` in the server environment. See [the environment example](.env.example) for provider values. Both CV chat and resume analysis use the selected provider.

Settings apply without restarting. **Save settings** appears only when data has changed and disappears after saving or restoring the saved values. The API key is encrypted for your Windows account using DPAPI, stored separately from resumes and never included in project or source exports. A blank key retains the saved key for the same endpoint; changing endpoints never forwards the old endpoint's credential. Do not send API keys in chat. See [AI setup and connection testing](docs/AI_SETUP.md).

After the connection test succeeds, click **Save settings** to activate the model. Open **AI assistant > Job Tailoring** to analyze a job description with the configured model or run an evidence-only assessment. Contact fields are excluded and identifying contact strings are redacted. Analysis validates the model's structured proposals. Automated checks exercise native and compatible APIs using local HTTP fixtures.

Model proposals are schema-validated, source-backed and individually accepted/rejected. Unsupported claims, new metrics, credentials and qualifications are rejected. Profile drafts preserve an existing introduction and integrate documented relevant skills, with an optional existing project/experience sentence. Old generated skill prefixes are removed before composition, preventing repeated “Compétences clés” chains. Technical and transversal lists can prioritize or focus on their existing job-relevant items. Missing skills are reported as gaps. You can revise wording yourself and explicitly choose **Accept edited text**.

For Ollama, the local model makes bounded editorial choices among validated candidates, including concise versus evidence-supported profile versions. Supported drafts for each axis remain available even if the model ranks fewer edits. This is controlled tailoring of documented content, not an unrestricted generative rewrite of the entire CV. The overall fit assessment is a transparent evidence comparison of the structured resume and recognized job requirements.

The model can also prioritize strengths and gaps from a verified evidence catalog. Valid selections change which documented points appear first; they cannot add new facts or change the rule-based fit verdict.

## Current boundaries

- Digital PDF reconstruction is editable but approximate. Columns, images, ligatures and dates require review; embedded photo bytes are not restored automatically.
- Free canvas currently supports first-page section boxes, locks, position, width and 0.5 mm nudging. Arbitrary grouping, rotation and multi-page composition are future work.
- The supported pdfLaTeX templates handle Latin-script text. Arabic/RTL/CJK need a future Unicode-engine template.
- Source editing supports one `main.tex`, the current `photo.png`, pdfLaTeX and a supported package/command subset. Multi-file projects, arbitrary external files, bibliography tools, shell escape and lossless visual/source round-trip are unavailable. Export projects requiring these features to an external TeX environment.
- The app has no accounts, cloud sync, automatic updates or OCR. Download JSON backups for important work.
- Native execution is a trusted single-user desktop environment, not the optional Docker isolation boundary. Do not expose internal services publicly.

[Detailed limitations](docs/LIMITATIONS.md) and [all 14 researched projects and licenses](docs/RESEARCH.md) remain available. Electron/electron-builder, Next/React, Zustand, Zod, dnd-kit and the other editor dependencies are permissively licensed; PDF.js is Apache-2.0, Python/Chromium and TeX packages retain their own notices, and PyInstaller's distribution exception is included. The owner has not selected a public license for the application source or private archival fixtures.

For web-only development or optional server hosting, the original `dev:all`, `build`, `start` and Docker Compose files remain developer tools; the Windows executables are the primary application delivery.

## Version 1.5 tailoring and inline editing history

In version 1.5, Assistant offered two choices: **Local model** and **API model**. Analysis now covers the three requested resume axes and shows a general compatibility assessment. Suggestion editing, acceptance and rejection share the main resume editor. Save settings remains visible only for changed data.

Profile composition uses a natural introduction with documented skills and an optional supporting source sentence. Reanalysis recognizes earlier generated prefixes and avoids accumulating keyword-only lines. Technical and transversal proposals use existing list items; absent qualifications remain clearly marked as gaps.

[Version 1.5 behavior and verification](docs/history/TAILORING_1_5.md) records the current implementation and checks. [Version 1.4 verification](docs/history/TAILORING_FIX.md) retains the earlier sparse-profile regression and real local-model measurements.
