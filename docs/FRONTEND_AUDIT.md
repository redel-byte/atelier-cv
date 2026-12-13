# Atelier CV frontend audit

The baseline is the frontend at `2364898` (version 1.6.2). The audit covers the browser renderer used by Electron, the renderer's persistence and IPC boundaries, and the repository's automated regression coverage.

## Investigation and baseline

- Read the repository instructions, README, architecture, desktop, source compilation, AI setup and CV chat guides. Followed the installed App Router client/server, page/layout and CSS guides.
- Traced `src/app/page.tsx` from the fictional seed to the mounted Studio, then inspected `Studio`, `Paper`, `Layers`, `Inspector`, `SourceWorkspace`, `LatexEditor`, `PdfPreview`, `ImportDialog`, `Assistant`, `AssistantAssessment`, `CVChat`, `AISuggestions`, and `AISettings`. Reviewed the Zustand document store, storage adapter, compiler client, AI review guards, Electron preload and native menus, unit and worker tests, and the browser and Electron specs.
- Ran the development renderer and local document worker on loopback. The initial unit suite passed 147 tests across 21 files. Python worker checks passed 12 tests. Both existing browser visual smoke tests passed, including an edited and compiled PDF. Baseline images are generated under `output/qa/frontend-before/` and excluded from Git.
- Inspected the 1440 × 1000 desktop editor and the 390 × 844 mobile screenshot. Both showed the fictional document and reachable editing controls. On the narrow viewport the canvas took the first screen and both sidebars followed below it. That avoided page-level horizontal overflow but put related actions in distant vertical regions. A viewport-wide layout assertion alone did not test the usability of those transitions.

## Feature inventory and proposed destinations

The last column identifies baseline coverage. The final refactor report records post-change verification.

| Existing feature | Previous location | Proposed location | Baseline evidence |
| --- | --- | --- | --- |
| Open saved resumes, create an example, duplicate the current resume | Brand and avatar open My resumes dialog; native File can also create | Documents workspace and native File | Code inspection; browser variant and local document tests |
| Current title, rename, save status and close-time flush | Editable header title and save indicator; native close IPC | Header identity and save status; Documents rename action | Browser autosave; native storage and close tests |
| Named versions, restore, and resume variants | History rail and toolbar; tailored documents reopen from My resumes | Editor History and Documents | Browser versions and AI variant tests; desktop persistence |
| PDF reconstruction, mode selection, original PDF preview, repair uncertain fields | Import rail action or Documents dialog; native File | Documents Import dialog and native File | Browser and Electron digital PDF reconstruction; extraction tests |
| Editable JSON import and recoverable validation | Same import dialog | Documents Import dialog | Browser round trip, schema and import tests |
| Search/select content, expand fields and expose header and section tree | Content rail and sidebar | Editor Content | Browser and desktop editor tests |
| Create, duplicate, delete, show/hide, add entries, reorder sections and entries | Layers, Inspector and canvas keyboard shortcuts | Editor Content and contextual inspector | Browser editing and keyboard sorting; state tests |
| Inline text, keyboard editing, links and field typography | Paper and Properties tab | Editor canvas and contextual inspector | Browser editing, design, DOCX and transaction tests |
| Structured/free canvas, grid, rulers, locking, geometry, page size and margins | Canvas toolbar, section Inspector and default Properties | Editor canvas controls, contextual geometry and page setup | Browser design and zoom; compilation tests |
| Templates, global typography, color, spacing, and reset | Templates and Styles rail; global styling also in Inspector | Editor Templates and Styles | Browser design tests; source and LaTeX tests |
| Profile photo add/replace/remove, sizing and fitting | Assets rail and Photos panel | Editor Assets | Browser design, export and project round trip |
| Editor undo/redo, fit, zoom, panning and keyboard help | Header, canvas status, rail and native menus | Active workspace toolbars and native menus; Settings shortcuts | Browser canvas and history tests; native mode checks |
| Authoritative PDF preview, diagnostics, retry and successful output retention | Editor/PDF segmented control; preview toolbar and footer | Editor PDF preview; LaTeX's own preview and diagnostics | Baseline browser PDF smoke test and native source spec |
| Source activation and return to visual output | Editor/LaTeX/PDF switch and editor/source messages | LaTeX workspace and Editor | Desktop workspace, source retention and Word fallback tests |
| Project files, editable TeX, copy, regenerate from visual, compile/auto-compile, logs and line navigation | Embedded SourceWorkspace; also native View entry | Dedicated LaTeX workspace | Desktop workspace identity, source history and compiler checks |
| PDF, DOCX, visual DOCX fallback, TeX, asset ZIP and editable JSON exports | Header Export menu; some native File and source-pane shortcuts | Document header menu, relevant LaTeX shortcuts and native File | Browser downloads and PDF text extraction; native saves and worker tests |
| AI conversation, prompts, follow-ups, previous drafts, cancellation/retry and chat reset | CVChat beneath job and provider controls in the Assistant sidebar | AI workspace, Chat | Browser follow-up, draft apply/undo and retry tests; unit validation |
| Job-description input, example, model-backed or deterministic assessment, keyword evidence and gaps | First half and lower results of Assistant sidebar | AI workspace, Job Tailoring | Browser analysis and tailoring; unit regression checks |
| Public GitHub profile, local authenticated MCP discovery, matched repositories and evidence | Assistant form and chat; public profile initialized from the CV | Settings Integrations and optional per-task Evidence & Context | GitHub unit/provider coverage and browser project discovery/review fixtures |
| AI proposal review, edits, evidence, project confirmation and per-item decisions | Assistant results, chat details, left-side review panel and inline canvas cards | AI Suggestion Review with an Editor path for on-resume review | Browser review, custom wording, duplicate targets, acceptance/undo; native PDF evidence checks |
| Preview suggested PDF and compare original with tailored PDF | Left AI review panel and Assistant comparison action | Editor integrated preview and AI comparison action | Browser comparison and native compiler preview specs |
| Local Ollama/hosted provider, URL, credentials, model discovery, connection test and save | Assistant shortcuts open AI settings modal; native Help also opens it | Settings Artificial intelligence and Chat status shortcut | Native provider fixture, public-setting redaction, crypto/storage and model draft tests |
| Light/dark appearance, keyboard shortcuts, privacy information, project backup and local-data reset | Bottom rail icons open toggles/dialogs | Settings General and appearance and Privacy and local data | Existing source and selector inspection; light/mobile baseline appearance |
| Native installation help, About, file dialogs and clipboard | Electron Help/File menus and preload actions | Existing native menus and workspace actions | Electron main/preload review and native specs |

## Findings

### Workspace structure and interactions

- The header, tool rail, canvas view switch, right tabs, footer and native menu can all affect navigation. My resumes has multiple entry points. Assistant can be requested from the header, the right sidebar and the native menu. The rail opens tools that can silently return the user from source or preview to Editor. Navigating among Documents, Editor, LaTeX, AI and Settings is the same interaction at the product level even when a native menu supplies the command.
- The roughly 2,700-line `Studio.tsx` coordinates storage, assets, keyboard bindings, Electron menu dispatch, compilation, canvas movement, document actions, view toggles, dialogs and suggestion transactions. The JSX for each area is mixed into this coordinator. The application shell, document library, editor side panels and settings have meaningful extraction boundaries. Source already presents a cohesive workspace and keeps its own diagnostics and pane controls.
- Global styles are editable through Styles and duplicated inside the free-standing document-properties Inspector. That makes the Inspector serve both whole-document defaults and selected fields/sections. Page size and margins are useful document-level settings. Contextual properties need a clear selection or an empty state.
- The Assistant sidebar uses roughly 650 lines for provider status and dispatch, GitHub inputs and implicit defaults, job controls, assessment and job proposals. More than 450 lines of nested chat then add conversation, error state, candidate repositories and a second review interaction. Related actions can be several scroll regions away, especially when job results are long. Separate workspaces and independent input/results areas address the interaction through space for each task.
- Job proposals have three views with different interaction labels and affordances. Chat adds a fourth review surface. Preserve the differing validators and transaction semantics while sharing the review vocabulary and layout. The current paper preview lets the user continue editing unrelated content, verify stale evidence, and compare actual compiled output.

### Styles, responsiveness and accessibility

- `globals.css` had 5,204 lines. Its first media section and later workspace, source and chat overrides repeat the 860, 1040, 1100 and 1230 pixel ranges. Selector behavior can depend on distant overrides. Dark rules for paper, UI, dialogs and source were grouped together, while assistant inputs, fields and menus repeat definitions elsewhere.
- Preserve paper-specific rules for type, geometry, rendering, selection and PDF text overlays. Extract base/tokens, shared controls, shell, editor, source, AI and dialog styles without accidentally reordering intentional fallbacks. Consolidate overlapping breakpoints and verify the bundle and paper output before removing rules.
- The editor already provides named controls, keyboard-sortable drag handles, an Escape path, reduced-motion behavior and independently collapsible panels. Dedicated navigation should be exposed as a named landmark, selected state should be available to assistive technology, and any control that closes an area should remain reachable or restore focus to a persistent opener. Test tab traversal and panel recovery at small widths as well as headline editing and downloads.
- The mobile baseline kept important controls within the viewport width, but its Editor, Content and Properties stacked into a long vertical page. Desktop screenshots showed tall sidebars with their own scrolling. Expanding Assistant takes space from the editing layout. Prefer predictable workspace scrolling and progressively disclose side panels at reduced widths.

### State and persistence

- The Zustand store owns the authoritative semantic document, selected target, undo/redo and coalesced transactions. It is independent of workspace navigation. `persistence.ts` routes documents, photos, snapshots and active resume to the desktop storage bridge or browser IndexedDB. Existing IDs, schema, serialized source and storage rules need to remain usable.
- Studio owns autosave, current derived PDF, compile debouncing and retention, source-view scroll/zoom state, workspace and panel state, dialogs and integration callbacks. `SourceWorkspace` and `LatexEditor` own source/editor presentation including CodeMirror state. Entering a workspace is separate from activating a document or opting into one source mode. On navigation, retained mounted editors preserve their DOM identity, selection and history.
- Assistant and CVChat own transient analysis and conversation data. Studio owns job suggestions that appear on the paper, pending wording and decisions. A document switch resets the document-scoped session. Settings and unrelated workspace switches should preserve it. Existing code sends the recent conversation and pending draft on follow-ups.
- The settings renderer receives public provider state and lets the user enter a new credential for the native bridge. Electron retains encrypted credentials and handles runtime synchronization. Persist only an intentionally stored public GitHub profile preference. Keep per-task permission, private lookup results, chat history and analysis drafts session-local.
- Job suggestions go through validation and the tailored-variant creation path. Chat acceptance also validates and uses the validated editor transaction interfaces. Rejecting or previewing creates no canonical mutation. Pages, PDF output, import details and comparison depend on the existing compiler and extractor. Native save, clipboard, menu and draft-flush actions remain in the preload contract.

## Regression priorities

1. Reopen existing browser and native resumes with history, assets, semantic layout and preserved custom source. Verify new/duplicate/import are separate documents and writes survive browser reload or desktop restart.
2. Verify normal Editor operations and keyboard access, including field editing, sorting, undos, template/theme application, layout and asset editing.
3. Move among Editor, LaTeX, PDF, AI and Settings with uncommitted source edits and pending AI work. Verify that selected targets, drafts, last successful previews and CodeMirror history survive normal navigation.
4. Run real worker-backed import, PDF and Word workflows. Inspect exported PDF text and compare JSON, source ZIP and native save semantics.
5. Check deterministic job analysis, provider configuration/save/test and secure native settings. Test evidence selection independently for chat and tailoring. Verify declined evidence is absent from requests and accepted wording still requires deliberate validated review.
6. At common Windows sizes and a narrow browser viewport, check keyboard traversal, visible focus, panel close and restore, dialog focus return, scroll boundaries and light/dark chrome. Compare the rendered paper to the baseline using its fictional public test document.
