# Workflow verification

Verification date: **19 November 2026**. The final browser run used the optimized **production standalone Next.js server**, the real local Python worker, native pdfLaTeX, pdfplumber and Chromium. Compilation, PDF reconstruction, downloads and local job analysis were not mocked.

## Final production result

**16 passed, 0 failed, 0 skipped, 0 flaky, in 45.3 seconds**, in one combined Playwright run with one test worker. Reports are saved in `playwright-report/index.html` and `test-results/e2e-results.json`.

Environment: Windows, bundled Node.js 24 LTS, native MiKTeX/pdfLaTeX and the installed Chromium headless-shell revision 1248. The browser accessed `http://127.0.0.1:3000`; the private local worker listened on port 8001. The production server and worker were started separately; tests did not start, stop or replace them.

Other final checks passed: **35/35 Vitest unit/native integration tests** in one run (23.8 seconds), **6/6 Python worker tests**, strict TypeScript checking, and the optimized production build including standalone asset packaging. The production dependency audit reported **zero vulnerabilities**. Docker Compose configuration validated; its images were not run because the Docker daemon was unavailable.

| Verified workflow | Observable evidence |
|---|---|
| Authoritative starter compilation | Genuine one-page A4 PDF, extracted starter headline and hyperlink annotations |
| Starter PDF reconstruction | Extract → semantic reconstruction → edit a sentence → real LaTeX recompile → edited selectable text |
| Different resume reconstruction | Two-column English PDF → inferred sections and source coordinates → edit → selectable PDF export |
| Invalid inputs and overflow | Non-PDF input and invalid schema rejected; long content creates additional pages with explicit diagnostics |
| No-text PDF fallback | Valid PDF without text objects is detected; OCR guidance is returned and false editable reconstruction is rejected |
| Photo management | Actual PNG upload, crop fit, dimensions, ZIP image dependency, visibility and undo |
| Flexible layout | Custom section add/undo, free-canvas lock/unlock, 0.5 mm keyboard nudge, exported JSON coordinates and return to structured flow |
| Safe project reimport | Import an existing document/photo ID with changed content and image bytes; imported IDs are remapped; reopening the original retains its exact text and photo bytes |
| Direct editing | Headline and skills edits, accent change and project reordering; each operation is independently undone/redone |
| Recoverable state | Refresh recovers exact edited text, accent and project ordering from IndexedDB |
| Keyboard sorting | Space/Arrow/Space changes semantic section order; canonical undo/redo restore/reapply it |
| Caret retention | Actual keystrokes insert text and Shift+Enter in the middle of a long paragraph; exact prefix/newline/suffix remain correct in canvas and inspector |
| Pointer drag and drop | Real mouse movement activates a section drag, changes semantic order and supports undo |
| Export packages | Downloaded JSON/source ZIP reflect edits; PDF has A4 geometry, selectable edited text and links |
| Grounded job tailoring | Matches, gaps and evidence displayed; reject preserves source; accept creates a separate variant; both real compiled PDFs render; undo and reopening the original work |
| Desktop and mobile | Desktop 1440 × 1000 and mobile 390 × 844 render without browser exceptions; PDF.js includes a selectable text layer; mobile page fits and panels stack |

The 16 cases combine related checks, so several table rows are covered within a single workflow test. The core unit/native-integration and worker suites are separate from this browser report; their final counts are recorded by the main verification run.

## Visual inspection

The refreshed production screenshots were opened and inspected after the passing run:

- `output/qa/editor-desktop.png` shows the layer tree, rulers, A4 workspace and properties.
- `output/qa/compiled-preview.png` shows the edited LaTeX output rendered in PDF.js.
- `output/qa/editor-mobile.png` shows the fitted page and stacked editor panels.

The editing canvas remains an approximation of TeX line breaking and pagination. These screenshots do not establish pixel-identical DOM/PDF geometry. Native baseline tests separately check page dimensions, selectable text, links and major section anchors.

The screenshots contain the user's supplied resume details. They remain ignored, local QA outputs and were not published as public demo assets.

## Issues resolved during verification

- Browser compilation initially failed because Next.js normalized its internal request URL to a different loopback hostname. The same-origin boundary now compares the actual HTTP Host; browser preview/export and a regression test verify the corrected behavior.
- An early photo test had invalid PNG chunk checksums. A generated, checksum-verified PNG replaced that fixture; upload, transformation and exported image checks now pass.
- Early parallel native processes exceeded this Windows session's virtual-memory budget. Node 24, Webpack and sequential execution made development and production verification stable. No unrelated user applications were closed.
- The first production attempt exposed two test synchronization errors: the reimport test asserted before the async review modal closed, and keyboard sorting sent movement/drop before the sensor's active/over state was observable. Tests now await actual modal closure and toolkit accessibility announcements. Assertions still require unchanged originals and the expected semantic section order; no arbitrary sleeps or relaxed result checks were added.
- The final run verifies the project/photo ID collision fix. Production code also contains reviewed guards for bounded live photo metadata, serialized tailoring acceptance and modal keyboard history; those specific stress/concurrency edge cases are not all exercised by this browser suite. The focused caret test found no reproducible cursor jump for the tested Chromium typing/newline workflow.

## Reproduction and limits

Start the production web app and document worker using the README, then run `npm run test:e2e`. `PLAYWRIGHT_BASE_URL` selects another instance. Install Chromium with `npx playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a compatible existing browser. Test filenames use `.pw.ts` so Vitest does not collect the browser cases. Every Playwright invocation replaces its HTML/JSON report; the current report contains the single clean 16-case result.

Docker image build/runtime isolation is **not verified** because the Docker daemon is unavailable. Optional external/local LLM adapters have mock/validation coverage, but no paid provider was invoked in the browser workflows. The real default career analysis is deterministic and local. OCR, automatic embedded-photo restoration, general handwritten-TeX round-trip, arbitrary multi-page free-canvas composition and Arabic/RTL/CJK typesetting remain documented limitations, not passing claims.
