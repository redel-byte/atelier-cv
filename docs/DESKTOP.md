# Atelier CV for Windows

The Windows application opens the resume editor in its own desktop window. The packaged runtime starts and owns the local document services automatically; users do not need a browser tab, a separate Node.js installation or Python terminal to edit a resume. The initial resume is fictional example content. Existing user documents remain separate from that example.

The native development application and the corrected packaged Windows executable have both been launched and tested. Installer/portable build and extraction status are recorded separately below; the earlier browser-only report is not presented as evidence of a Windows executable.

## Runtime and data

The Electron main process owns the application window, native file dialogs, private local service processes and shutdown. The renderer retains the existing semantic document model and direct-editing surface. The native Python worker is frozen into the Windows distribution so its PDF extraction and compilation endpoints do not depend on an end user's Python environment.

Actual LaTeX typesetting still needs a local pdfLaTeX installation, such as MiKTeX or TeX Live, unless a portable TeX distribution is explicitly included in a later package. The application must report a missing compiler clearly; it must not claim a browser-print PDF is a LaTeX export. Core text editing and local project storage remain available when compilation cannot run.

Saved resumes, photos and named versions belong to the application's local user profile. Desktop persistence uses a narrow IPC interface and atomic JSON files under `%APPDATA%/Atelier CV/workspace`, so owned service ports can change between launches without losing drafts. The renderer cannot choose arbitrary storage paths. Browser drafts at an old localhost URL are not automatically the Windows app's profile; use an editable JSON project to transfer them.

## Security boundary

The window uses an isolated preload bridge and sandboxed renderer, with Node integration disabled. Native operations are narrow, validated IPC capabilities; incoming frames must match the application origin and the expected main window. Unrequested permissions, arbitrary navigation and popup windows are denied. External URLs require explicit protocol validation. The main process terminates only service processes it started. These controls follow the [Electron security checklist](https://www.electronjs.org/docs/latest/tutorial/security).

The embedded server can run through Electron's Node-capable utility process. It starts after Electron is ready and receives explicit working-directory/environment settings. Executables and server resources must remain accessible outside an ASAR archive. See [utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process).

Native development remains a trusted single-user execution environment for generated TeX; it is not the Docker isolation boundary documented for optional server hosting. Arbitrary handwritten TeX execution remains disabled.

## Current dependency research

Verified on 19 November 2026: npm reports Electron **45.4.1** and electron-builder **26.18.0**. Electron's [stable release table](https://releases.electronjs.org/release?channel=stable) identifies embedded Node **24.22.3** and Chromium **156** for this release. Versions actually selected for this repository are pinned in its lockfile.

Electron is MIT; electron-builder is MIT. Their distributions contain separately licensed Chromium/Node dependencies and corresponding notices. Original private resume fixtures and reference PDFs must not be shipped as public sample content.

## Native application verification

The dedicated tests under `tests/desktop/` use Playwright's Electron automation to launch the actual Windows application window. Expected checks are fictional first-run content, real LaTeX PDF export through a native save path, profile persistence after a full close/reopen, renderer isolation and cleanup of owned services. [Playwright documents Electron launch and native-dialog test substitution](https://playwright.dev/docs/api/class-electron).

Only the OS dialog choice is substituted during deterministic save tests; PDF generation, the native write and document state must remain real. This avoids clicking an operating-system dialog while still verifying the result on disk. Packaged-executable testing is recorded separately from launching the development Electron entry point.

On 19 November 2026, the native development entry point passed **2/2 substantial workflow tests** in 53.9 seconds, including the first Electron binary download. The tests verified:

- A real Electron window with fictional first-run content and no original private identity, employer or project details.
- No Node `require`/`process` globals in the renderer, plus Electron's OS-level sandbox metric for its renderer processes.
- Actual native save handling for an edited LaTeX PDF and JSON project; PDF bytes were extracted again to verify selectable edited text.
- Rejection of an unknown native storage operation, and termination of owned child processes after close.
- Immediate editing followed by full application close/reopen using the same profile; the exact unsaved-looking draft survived through the flush handshake.

The renderer screenshot was saved locally as `output/qa/windows-desktop.png`. The test uses Electron and substitutes the native dialog choice while exercising actual compilation, filesystem writes, desktop storage and service startup.

Developer commands from the repository root:

```powershell
npm ci
python -m pip install -r requirements-desktop.txt
npm run desktop:prepare
npm run desktop
npm run test:desktop
```

To test an unpacked packaged application with the same workflows:

```powershell
$env:ATELIER_DESKTOP_EXE = (Resolve-Path '.\release\win-unpacked\Atelier CV.exe').Path
npm run test:desktop
```

`ATELIER_USER_DATA_DIR` is an optional local-profile override used by the tests. Normal use relies on the Windows application data location. Native reports are written to `output/playwright/desktop/report/index.html` and `output/playwright/desktop/results.json`.

## Corrected packaged application verification

On **20 November 2026**, the actual `release/win-unpacked/Atelier CV.exe` passed **2/2 native workflow tests in 36.6 seconds**, with **zero failures, skips or flaky cases**. Its launch environment contained only Windows system directories in `PATH`; system Node/Python path entries and Python-specific environment paths were removed. The test runner's own environment was unchanged.

The packaged run verified the fictional first-run resume, a sandboxed renderer without Node globals, actual PDF.js preview with a selectable text layer, genuine edited LaTeX PDF export through a native save path, re-extraction of that PDF, an edited JSON project saved to disk, rejected unknown IPC operations, owned-service cleanup, and exact draft recovery after a complete close/reopen with changing private service origins. Only the native save-dialog destination was substituted; compilation, filesystem writes, process startup and persistence remained real.

The initial packaged attempt had failed because a generic resource filter omitted `resources/editor/node_modules`, preventing the embedded server from loading Next. `scripts/after-pack.cjs` now explicitly copies dereferenced traced dependencies and requires the bundled Next package, frozen worker and fictional-only starter before packaging succeeds. The corrected package test, rather than the earlier source-window test, verifies that fix.

The resource audit found exactly `fixtures/example_resume.tex` in the shipped fixture directory, with no original private TeX/PDF fixture. Targeted checks of compiled application server/client files found no original private name, contact, repository, employer or project terms. Application executable metadata identifies **Atelier CV 1.1.0**.

The final installer and portable build completed successfully on **20 November 2026** from that tested application folder. The installer is **173,609,179 bytes** and the portable executable **155,969,523 bytes**. Their SHA-256 checksums are recorded in `release/SHA256SUMS.txt` and [the Windows release handoff](history/WINDOWS_RELEASE.md). The full core/unit/native-integration run also passed **54/54 tests** in 42.8 seconds.

The final portable executable was also launched normally, self-extracted and opened a visible **Atelier CV** window. Its default Windows profile saved the fictional `example-resume` document under `%APPDATA%\Atelier CV\workspace`; the observed profile path on this PC was `%APPDATA%\Atelier CV\workspace`. The active document was **ALEX MORGAN — CV exemple**, schema version 1. That real portable launch is separate from the automated custom-profile workflow tests. The installer wizard was not run as part of these checks. The local builds are unsigned.

## Version 1.2: source workspace and AI settings

The LaTeX tab provides editable main.tex, syntax highlighting, editor undo/redo, debounced/manual compilation, source-line diagnostics and source-aware PDF/TeX/ZIP exports. Custom source is persisted separately from visual fields. See [source compilation boundaries](SOURCE_COMPILATION.md).

Help > AI provider settings and Assistant > AI settings configure OpenAI or a compatible endpoint. The main process encrypts credentials through Windows safeStorage, provides model discovery and a minimal connection probe, and acknowledges runtime configuration changes before a save resolves. [AI setup](AI_SETUP.md) explains opt-in analysis and privacy. [Version 1.2 verification](history/SOURCE_AI_RELEASE.md) records actual native test results and limits. Earlier version 1.1 checks above remain historical.
