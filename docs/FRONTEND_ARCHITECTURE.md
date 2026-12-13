# Atelier CV frontend architecture

## Workspace map

| Workspace | Primary task | Main controls |
| --- | --- | --- |
| Documents | Open and manage local resumes and tailored variants | New example, import, duplicate, version history, current resume title |
| Editor | Edit the structured resume on paper | Content, Templates, Styles and page setup, Assets, History, contextual Properties, visual canvas, PDF preview |
| LaTeX | Work directly in the editable source project | Project files, CodeMirror, side-by-side or stacked PDF, Recompile, Auto compile, Logs, source downloads, full-size PDF preview |
| AI assistant | Equip, discuss, tailor and review the resume | Chat, Job Tailoring, Evidence & Context, Suggestion Review |
| Settings | Configure the workstation | General and appearance, Artificial intelligence, Integrations, Privacy and local data |

The header carries the active resume title, autosave state and exports. The navigation rail switches workspaces and can be restored from the header. Editor panel controls stay above the canvas. The right panel describes the selected element, and Styles holds global typography and paper geometry.

## Component boundaries

- `src/app/page.tsx` loads the fictional starter on the server. `src/app/layout.tsx` provides root typography and the ordered stylesheet entry point. The renderer retains a single application route so workspace transitions can preserve mounted editors.
- `src/components/layout/AppShell.tsx` renders the navigation and stable workspace host. `Studio.tsx` coordinates document transitions, native menu actions, cross-workspace links and application-level feedback. `StudioDialogs.tsx` owns the import, add-section, shortcut and comparison surfaces and their focus cycle.
- `src/features/documents/` presents the local library and document header. The current resume can be renamed in the header while the library is open. The library opens named variants with the same repository operation as other saved resumes.
- `src/features/editor/` owns the editor tools, history UI, paper and full-size PDF surface. `Inspector.tsx` edits selected text, sections and entries. Both the paper and inspector can edit a selected proposed field through the same session draft.
- `SourceWorkspace.tsx` owns the file list, editor, split sizes and logs. `src/features/latex/useDocumentCompilation.ts` owns debounce, request cancellation, caching, diagnostics and retention of the last successful document PDF. Suggested-PDF compilation uses a separate output and lifetime.
- `src/features/ai/` owns conversation, tailoring, reusable GitHub evidence settings and shared suggestion actions. `Assistant.tsx` coordinates the four views, provider status and navigation. The review cards surface current and proposed content, reasons, citations and decision status.
- `src/features/settings/SettingsWorkspace.tsx` presents application settings. The embedded `AISettings.tsx` speaks to the same Electron IPC for provider discovery, tests and saves.

## State ownership

| State | Owner and lifetime |
| --- | --- |
| Resume fields, layout, active output and source draft | Validated `ResumeDocument` in the existing Zustand store. Edits still use its transaction and undo/redo mechanisms. |
| Resumes, named versions and assets | Existing persistence helpers and Electron storage, or IndexedDB in the browser. The document switch flushes the previous draft and loads the saved target. |
| Active workspace, editor panel state and selection | Workspace and panel state stay in the client session. Selection stays in Zustand. Hidden paper, PDF and CodeMirror surfaces stay mounted for the same resume. |
| Conversation, composer, job description, evidence consent and unaccepted drafts | In-memory AI hooks and the editor’s review session. The workspace stays mounted during navigation. Loading a different resume starts a new document-scoped session. |
| Validated suggestions | Job proposals use the existing evidence checks and first-acceptance variant transaction. Chat uses its validated, undoable merge into the active resume. Preview and rejection leave canonical content untouched. |
| Appearance and GitHub defaults | Theme is a workspace-session preference. The public GitHub username and preferred transport use browser or native local storage. Evidence inclusion is chosen per workflow and stays in memory. |
| Provider configuration | The Electron main process stores and syncs provider configuration and protected secrets. Browser runs use server environment configuration. Renderer status and saves retain the existing public IPC types. |
| Compiler and suggested-PDF output | A bounded in-memory cache and cancelable requests. A separate preview request compiles the proposed copy without changing the active output used by export. |

The AI workspace uses a documented evidence analysis when no provider is available. Requests that opt into model analysis use the existing validation and provider adapter. GitHub lookup is an optional context action for each workflow, with lookup initiated when the user sends or analyzes.

## Appearance and responsive behavior

The stylesheet entry point imports files by responsibility and preserves the paper renderer’s independent typography and geometry. The palette and common control dimensions extend the existing Inter interface and blue/ink/slate identity. Narrow browser layouts open editor sidebars as contained drawers. The LaTeX divider follows the orientation of the visible split and supports arrow-key resizing. Application navigation, AI tabs and dialog controls expose state to assistive technology.
