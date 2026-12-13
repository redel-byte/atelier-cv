# Workspace panels and AI review

This update makes the Editor, LaTeX and PDF modes feel like views of one design workspace. Panels have explicit close/restore controls, while source drafts and editor history remain available when views change.

AI suggestions are reviewed on a separate resume draft. Controls sit to the left of the preview. Users can edit the proposed wording in the review field or directly on the selected resume field, view the genuine compiled draft PDF, reject it, or accept their edited wording into a separate tailored variant. Previewing and rejecting must never mutate the original resume.

Provider settings distinguish local evidence analysis, Ollama on this PC, OpenAI and other compatible APIs. Installed model names come from the selected service; no model is silently downloaded. The optional local-model connection test uses only a neutral prompt.

## Verification

The development Windows application, using the production Next.js build and frozen compiler worker, passed **7/7 native workflows** on November 21, 2026. All launches verified preload version **1.3.0** and used isolated desktop profiles. The observed run had no failed, skipped or flaky tests.

| Workflow | Result |
| --- | --- |
| Native window, fictional starter, isolated renderer, native PDF/project saves and service cleanup | Passed |
| Full close/reopen and document persistence across service-origin changes | Passed |
| Editable source, live/manual compilation, exact TeX export, diagnostics, last successful PDF and restart recovery | Passed |
| Authenticated compatible-API model discovery, connection test, immediate assistant configuration, encrypted key and saved settings | Passed |
| Editor/PDF/CodeMirror instance preservation, source undo across modes and all panel close/restore controls | Passed |
| Non-destructive AI review/rejection, text-box and direct paper edits, left-side accept controls, genuine proposed PDF, separate accepted variant and real PDF export | Passed |
| Actual installed Ollama model discovery and keyless provider/model selection | Passed |

The PDF.js text-layer assertion tolerates missing whitespace at line-break span boundaries; it still checks every expected word. The same workflow verifies the accepted wording through the worker's actual PDF extraction as well as canonical JSON. No renderer behavior was changed to make the test pass.

The local Ollama service reported the installed model `qwen3:8b`. The ordinary native discovery workflow does not run inference. A separate [live Ollama workflow](OLLAMA_LIVE_CHECK.md) verified a genuine neutral response in 11,797 ms, provider-assisted analysis in 20,591 ms with one validated source-backed suggestion, editable and compiled previews, and an unchanged original. The optimized Ollama adapter asks the model to prioritize bounded, prevalidated candidates; existing schema and evidence validators remain in force. No hosted API credentials are supplied.

The final build passed **90 unit tests** and TypeScript checking. After the local-model optimization and successful live Ollama check, the final **packaged Windows application 1.3.0** at `release/win-unpacked/Atelier CV.exe` then passed **7/7 native workflows** on November 21, 2026, including the final cache, responsive-panel refinements and bounded Ollama candidate prioritization. The final packaged run took **77.0 seconds**, with no failed, skipped or flaky tests. Each packaged launch used a minimal Windows PATH and an isolated profile; both native `app.getVersion()` and the preload bridge reported version 1.3.0. The frozen worker and bundled JavaScript runtime ran without a separate user Node/Python installation, while the installed pdfLaTeX engine produced the real PDFs.

The final packaged workflow durations were 8.2 s (native window/export/cleanup), 5.8 s (close/reopen), 21.3 s (source compilation), 13.7 s (compatible API), 8.8 s (mode and panel controls), 14.0 s (editable AI review/acceptance/PDF) and 4.6 s (installed Ollama selection). The last workflow performed discovery and configuration only; no model inference was launched during the packaged suite. All owned test windows and services were closed after the run.

Installer and portable executable generation should use this exact tested unpacked application. Those distribution artifacts are a subsequent release step; a successful packaged native run alone does not claim that their extraction/install wrappers have been verified.

Machine-readable results are in `test-results/desktop-results.json`. Native screenshots include `output/qa/workspace-focus.png`, `output/qa/ai-inline-review.png`, `output/qa/ai-editable-review.png` and `output/qa/ollama-provider-settings.png`.

## Desktop profile setup

The final 1.3.0 application was also launched against the normal Windows desktop profile. Its settings UI discovered the actual installed qwen3:8b model and saved Ollama at http://127.0.0.1:11434/v1 without an API key. The public native settings read confirmed provider=ollama, model=qwen3:8b and configured=true. This setup did not send the user's resume to a model or change resume fields. The real inference check above used only an isolated fictional resume.

## Release artifacts

The final installer and portable executables were generated successfully from the exact tested unpacked 1.3.0 application: `release/Atelier-CV-Setup-1.3.0.exe` (173,869,686 bytes) and `release/Atelier-CV-Portable-1.3.0.exe` (156,150,521 bytes). SHA-256 checksums are recorded in `release/SHA256SUMS.txt`. These remain unsigned local builds; a local MiKTeX/TeX Live installation supplies pdfLaTeX.

The final portable executable was launched into the normal Windows profile and left open. The native window reports version 1.3.0.0; the health endpoint confirms the compiler, PDF parser and configured provider are available. The extracted app.asar SHA-256 matches the tested unpacked package.
