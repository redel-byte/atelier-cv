# Atelier CV frontend refactor report

## Before and after

| Before | After |
| --- | --- |
| Document management lived in a dialog opened from several pieces of editor chrome. | Documents has a dedicated local library. The shared header contains the current title, save state and export menu. |
| Editor navigation mixed editor tools, imports and application preferences. | A workspace rail handles navigation. Editor tools, properties and preview controls stay beside the document. |
| Styles were editable from both the Styles pane and the unselected inspector. | Styles owns typography and page setup. The inspector describes the selected text, section or entry and links to global Styles when there is no selection. |
| The Assistant panel combined conversation, provider mode, job analysis, repository inputs and proposals. | Chat, Job Tailoring, Evidence & Context and Suggestion Review have distinct views. Settings owns provider and persistent GitHub configuration. |
| The workspace, dialogs and presentation were concentrated in Studio and one global stylesheet. | The shell, document header and library, editor surfaces, dialogs, compiler state and AI workflows have focused modules. Stylesheets are ordered by responsibility. |

The rail stays accessible when the editor’s panels are closed. At narrow widths the side panels open one at a time, and the LaTeX code/PDF split stacks with the corresponding resize controls. The structured document renderer retains its paper layout, fonts and color settings.

## Feature relocation matrix

| Existing feature | Previous location | New location | Verification status |
| --- | --- | --- | --- |
| Open, create, rename or duplicate resumes and open variants | Brand/avatar and My resumes dialog, top bar title, History duplicate action | Documents and shared document title | Browser persistence and separate-copy workflow. |
| Digital PDF and editable JSON import | Tool rail and My resumes dialog | Documents → Import, and existing native File action | Real extraction, reconstruction and project import exercised by worker and browser checks. |
| Autosave, undo and redo | Studio header and window shortcuts | Shared save state and editor controls, with native actions | Autosave/reload and editing history covered by browser and desktop tests. |
| Named versions | History tool and header shortcut | Editor → History, linked from Documents | Save and restore covered by browser design workflow. |
| Content and entry/section order, visibility, lock and inline edits | Paper, Content and Properties | Editor → visual canvas, Content and contextual Properties | Existing editing, keyboard sorting and free-canvas workflows retained in browser coverage. |
| Templates, global styles, media and geometry | Left tools and unselected Properties | Editor → Templates, Styles and Assets | Browser formatting, assets, paper and overflow checks. |
| Page zoom, pan, fit, grid and layout mode | Canvas controls | Editor canvas toolbar and footer | Browser pointer, keyboard, Fit page and narrow-window checks. |
| Full-size compiled PDF, warnings and last successful output | PDF workspace tab | Editor → PDF preview, also available from LaTeX | Real compiler output and retention tests. |
| Project files, source editing, on-demand compilation and logs | LaTeX workspace | LaTeX, with responsive source/PDF split | Python worker checks and native source workflow. |
| PDF, Word, editable JSON, TeX and ZIP export | Header, source workspace and native menus | Document export menu, LaTeX project tools and native menus | Browser downloads and native save-dialog workflows. |
| Local and hosted provider choice, base URL, models, keys, test and save | Assistant and provider modal | Settings → Artificial intelligence, with shortcut from AI and native Help menu | Native local and compatible HTTP fixtures and credential storage checks. |
| Conversation, composer, cancel, errors and draft follow-ups | Assistant panel | AI assistant → Chat | Browser request, retry/cancel, prior draft and workspace persistence checks. |
| Job description, assessment, matching keywords and gaps | Assistant panel | AI assistant → Job Tailoring | Existing API tests and browser assessment workflow with no provider required. |
| GitHub public/optional MCP discovery, project matches and evidence | Assistant and chat form | Settings → Integrations, with lookup and consent in AI assistant → Evidence & Context | GitHub fixture checks, native storage round trip and independent browser opt-in checks. |
| Proposal wording, reasons, citations, accept and reject | Assistant, chat and in-paper controls | AI assistant → Suggestion Review and in-paper review | Browser and native proposals exercise different validated transaction paths. |
| Proposed PDF and original/tailored PDF comparison | Inline review and Assistant | Editor suggestion controls and AI assistant → Suggestion Review | Native tests check source and canonical output stay intact until acceptance. |
| Appearance, shortcuts, backup and local-data controls | Tool rail and privacy dialog | Settings | Browser theme, keyboard and import dialog focus coverage. |

## Visual review

The baseline screenshots are in `output/qa/frontend-before/` and the refactored screenshots are in `output/qa/frontend-after/`. These local artifacts are excluded from Git. The review includes the editor at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080, and a narrow 390 px browser window. It also includes Documents, Chat, Job Tailoring, Suggestion Review, import, and the LaTeX workspace. `output/qa/latex-workspace.png` shows custom TeX and its compiled PDF in the native window. `output/qa/ai-settings-connection.png` shows the native provider confirmation.

## Test results

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 148 passed across 21 files. |
| `npm run build` | Production bundle and standalone packaging passed. |
| `npm run test:e2e` | 34 passed against the production standalone build with the local document worker. |
| `npm run test:desktop` | Eight native workflows passed using the built standalone editor, Electron and the frozen document worker. |
| `python -m unittest worker.test_worker worker.test_source` | 12 passed. |
| `python tests/desktop-worker.smoke.py` | Passed all assertions including compilation, selectable text, links, photo processing, extraction, source diagnostics and restricted source handling. |

The first concurrent build and unit attempt hit Windows memory limits. The initial browser run had five failures: a worker process exited under memory pressure, Fit Page produced an oversized view in a short window, stopping chat triggered a second submit, one splitter assertion expected the wrong rounded value, and a GitHub selector matched two mounted elements. The TypeScript check during a later build also caught a callback type mismatch in the chat reset. These issues were addressed before the production rerun. A production browser run passed 32 of 33 tests, and the remaining PDF zoom test passed after it waited for the same expected geometry to settle.

The browser and native HTML reports are under `output/playwright/browser/report/` and `output/playwright/desktop/report/`. The earlier production run and the zoom recheck remain in `output/qa/browser-production-initial/`.

## Boundaries

- The browser reads provider configuration from the server. Provider credential management appears in the native application.
- Provider transport tests use local HTTP fixtures. Live provider quality and live GitHub access depend on the user’s configured services.
- The existing import, export and LaTeX limitations remain documented in the project guides. The paper is the visual editor, and the compiled PDF is the authoritative print output.
- Switching ordinary workspaces preserves the AI session. A provider endpoint change or a removed or replaced active GitHub scope starts a fresh conversation and keeps the unsent prompt. Tailoring creates a separate variant on first acceptance, while accepted chat edits are undoable in the active structured resume.
