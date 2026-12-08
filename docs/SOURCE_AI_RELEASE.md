# Editable source and AI connection testing

This update extends the Windows application with an editable LaTeX workspace and provider configuration. Verification results below must come from the built desktop application, not from a static editor or mocked compiler.

## Source workspace contract

The source workspace keeps a LaTeX draft separately from the semantic visual document. Switching views must not silently overwrite custom macros or pretend arbitrary TeX can be reconstructed into visual fields. The preview is compiled by the actual local pdfLaTeX worker. Automatic compilation is debounced, manual compilation is available, errors identify relevant lines where the engine reports them, and a failed compile retains the last successful preview while marking it as stale.

Acceptance checks cover real source editing, selectable text in the resulting PDF, source-aware PDF/TeX exports, line diagnostics, recovery after an invalid command, and draft recovery after closing/reopening the Windows application. The supported source subset and compiler isolation limits are documented separately by the compiler implementation; this is not a claim of complete Overleaf compatibility or a general untrusted-TeX sandbox.

The user referenced [Overleaf](https://www.overleaf.com/). Its official site describes visual/code editor switching and an example-project workflow. Those interaction patterns informed the side-by-side source and compiled-output experience. No Overleaf application source or branding was copied.

## AI settings contract

Provider configuration belongs to the desktop profile. API keys are encrypted using Electron safeStorage on Windows and are not returned by public settings reads. Connection testing sends only a small probe to the explicitly configured endpoint; it does not need to transmit a resume or job description. Local evidence analysis remains available without a model or API key and must be labeled accordingly.

An automated compatible-API server is used to verify actual HTTP transport, credentials, model selection, configuration propagation, source-backed proposal validation and settings persistence. That fixture does not establish that a user's hosted provider credentials or billing are valid. A real external provider can be verified only after the user configures it and explicitly selects the connection test.

## Verification status

Target application version: **1.2.0**. Checks completed before the native release run:

- TypeScript type checking passed.
- Application unit tests: **79 passed**, including official OpenAI request-parameter regressions.
- Python worker source-compilation tests: **12 passed**.
- Frozen Windows compiler executable smoke verification: **11 checks passed**, including custom source macros, reported source errors, unsafe-source rejection, generated resumes, photo assets and PDF extraction.

The packaged Windows application at `release/win-unpacked/Atelier CV.exe` passed **4/4 native Electron workflow tests** on November 20, 2026. The source and AI test launches explicitly verified application version **1.2.0**. Tests launched each application with an isolated temporary desktop profile and a minimal Windows PATH, so the app used its bundled JavaScript and Python runtimes. The installed local pdfLaTeX engine performed the real compilation.

The complete packaged run took **87.1 seconds**, with no skipped, flaky or failed tests:

| Native workflow                                                                                                                                                                         | Result | Duration |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| Fictional starter, isolated renderer, native PDF/project export, owned-service cleanup                                                                                                  | Passed | 19.2 s   |
| Full close/reopen with service-origin change and document persistence                                                                                                                   | Passed | 7.6 s    |
| Editable source, cross-view toolbar undo/redo, regeneration undo, exact TeX export, compiled PDF text, line-error navigation, last-good PDF retention and source recovery after restart | Passed | 45.7 s   |
| Protected provider settings, authenticated model discovery, neutral probe, immediate assistant configuration and persistence after restart                                              | Passed | 13.8 s   |

The compatible-API HTTP fixture verified actual model-discovery, connection-test and assistant requests. The key was absent from public settings and plaintext profile storage; the password field was cleared after saving. The assistant request omitted contact details, and the returned proposal passed the application's evidence validation. A preceding development-native run also passed 4/4 workflows. A real hosted OpenAI or compatible account remains untested until the user enters their own credentials and tests that connection in the app.

Machine-readable packaged-run results are in `test-results/desktop-results.json`; the interactive report is in `playwright-report/desktop/index.html`. The installer and portable executables were then generated successfully from that exact tested unpacked application. Release artifacts: `release/Atelier-CV-Setup-1.2.0.exe` (173,855,739 bytes) and `release/Atelier-CV-Portable-1.2.0.exe` (156,141,469 bytes). SHA-256 checksums are recorded in `release/SHA256SUMS.txt`. These remain unsigned local Windows builds.

Visual evidence from the native application is stored in `output/qa/latex-default-workspace.png`, `output/qa/latex-workspace.png`, `output/qa/ai-settings-connection.png` and `output/qa/ai-configured-assistant.png`. The provider settings screenshot is captured after the password input has been cleared.

The final portable executable was launched into the normal Windows desktop profile. Its native window reported version 1.2.0.0, both owned services started, and the application health endpoint reported the compiler and PDF parser ready. The extracted portable app.asar SHA-256 matched the tested unpacked package. The application was left open for the user; no hosted credentials were entered.
