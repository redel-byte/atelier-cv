# Open-source evaluation

Research date: **19 November 2026**. Primary sources: the linked repositories, their actual LICENSE files, GitHub repository/release metadata, npm `latest` metadata, and PyPI metadata retrieved on this date. Versions below are observations, not promises that every newest major is needed. `package-lock.json` and Python requirements define the versions actually shipped.

No application code was copied from these projects. Their interfaces and documented capabilities were evaluated as references. Dependency distributions retain their own copyright and license notices.

## Candidate comparison

| Project and primary source | Observed version / activity | Verified root license | Useful capability, integration cost, decision |
|---|---|---|---|
| [Reactive Resume](https://github.com/reactive-resume/reactive-resume) | v6.1.1, released 2026-11-13; pushed 2026-11-19 | [MIT](https://github.com/reactive-resume/reactive-resume/blob/main/LICENSE) | Strong write/design/check modes, portable JSON, variants, self-hosting, optional provider integration. Current README describes Forme background-worker PDF rendering; this is **not** the required pdfLaTeX pipeline. Forking the whole multi-package product brings unrelated infrastructure. Use as UX reference. |
| [SwiftLaTeX](https://github.com/SwiftLaTeX/SwiftLaTeX) | v20022022, released 2022-02-20; pushed 2024-06-18 | [AGPL-3.0](https://github.com/SwiftLaTeX/SwiftLaTeX/blob/master/LICENSE) | Real pdfTeX/XeTeX WASM; local processing is attractive. PDF WYSIWYG is explicitly work in progress; older engine/package distribution and WASM asset loading add operational risk. Do not incorporate code or depend on it for the first authoritative export. |
| [TeXlyre](https://github.com/TeXlyre/texlyre) | v0.14.1, released 2026-11-05; pushed 2026-11-18 | [AGPL-3.0](https://github.com/TeXlyre/texlyre/blob/main/LICENSE) | React/TypeScript/Yjs local-first source editing. README supports SwiftLaTeX and BusyTeX engines and limits SyncTeX to BusyTeX. A useful compile/offline UX reference; adopting a collaborative source IDE would not supply semantic resume editing. |
| [Overleaf](https://github.com/overleaf/overleaf) | Active monorepo; pushed 2026-09-17. GitHub latest release endpoint reports historical v0.1.3 (2015), unsuitable as its current product version. | [AGPL-3.0](https://github.com/overleaf/overleaf/blob/main/LICENSE) | Good compile diagnostics and source/PDF synchronization reference. Multi-service integration is excessive. README explicitly says Community Edition is for trusted users because sandboxed compiles are unavailable. Never treat ordinary CE deployment as untrusted-TeX isolation. |
| [OpenResume](https://github.com/xitanggg/open-resume) | No GitHub release; pushed 2024-10-29 | [AGPL-3.0](https://github.com/xitanggg/open-resume/blob/main/LICENSE) | Browser PDF.js extraction and independent parsing stages demonstrate structured reconstruction. Uses React-pdf for creation, not LaTeX. Do not copy its parser into a differently licensed application; write independent inference logic and retain uncertain provenance. |
| [Resume Matcher](https://github.com/srbhr/Resume-Matcher) | v1.4.0, released 2026-10-21; pushed 2026-11-16 | [Apache-2.0](https://github.com/srbhr/Resume-Matcher/blob/main/LICENSE) | Master resume, per-job tailoring, local Ollama, deterministic checks, human review. A FastAPI/Next.js/SQLite application with broad model integrations: useful evidence-first workflow reference, costly to embed wholesale. No assumption that matching scores are validated ATS rankings. |
| [CVTailor](https://github.com/Kiranism/cvtailor) | No GitHub release; pushed 2026-07-26 | [MIT](https://github.com/Kiranism/cvtailor/blob/main/LICENSE) | Next.js 15/React 19, editable PDF import and tailored profile flow. Useful import/review UX reference. The existing templates and output stack do not preserve the supplied LaTeX layout. Build an independent canonical model/compiler. |
| [Docling](https://github.com/docling-project/docling) | v2.150.1, released 2026-11-14; pushed 2026-11-19 | [MIT](https://github.com/docling-project/docling/blob/main/LICENSE) | Advanced reading order, tables, images, OCR, local execution. Substantially heavier Python/model dependencies and cold starts than needed for ordinary digital CVs. Keep as optional future parser backend. Model and transitive licenses require separate review; MIT root is not a blanket license for every model. |
| [PDF.js](https://github.com/mozilla/pdf.js) | v6.5.438, released 2026-11-01; pushed 2026-11-18 | [Apache-2.0](https://github.com/mozilla/pdf.js/blob/master/LICENSE) | Use for authoritative compiled-PDF rendering and text layer. It reads PDF drawing/text primitives; it does not recover source sections automatically. Ship matching worker assets. npm package requires Node >=22.13 or >=24; keep parsing isolated from server rendering and use a supported Node runtime. |
| [pdfplumber](https://github.com/jsvine/pdfplumber) | v0.11.10, released 2026-06-15; pushed 2026-10-15 | [MIT](https://github.com/jsvine/pdfplumber/blob/stable/LICENSE.txt) | Selected lightweight digital-PDF parser. Provides character positions, fonts, colors, shapes, links, image metadata, and word extraction on pdfminer.six. README says it works best on machine-generated PDFs. Add our own section/column inference and user review; no built-in OCR or guaranteed editable design restoration. |
| [React Konva](https://github.com/konvajs/react-konva) | v19.3.2, released/pushed 2026-10-15 | [MIT](https://github.com/konvajs/react-konva/blob/master/LICENSE) | Rich 2D transforms are useful for complex freeform tools, but text caret, semantics and authoritative typesetting still require DOM/TeX. Current package peers require React ^19.3.0. Prefer DOM transforms for bounded supported objects; avoid a second canvas text model. |
| [Tiptap](https://github.com/ueberdosis/tiptap) | v3.34.0, released 2026-11-13; pushed 2026-11-18 | [MIT core](https://github.com/ueberdosis/tiptap/blob/main/LICENSE.md) | Strong semantic inline editing over ProseMirror. Keep all `@tiptap/*` packages aligned; React integration peers are 17/18/19. Core is permissive; paid cloud/pro extensions are separate products. Optional for rich blocks; a tightly scoped plain-text field editor can preserve caret without full-document rich-text serialization. |
| [dnd-kit](https://github.com/clauderic/dnd-kit) | New package family v0.5.3, 2026-10-31; stable classic core 6.3.1 + sortable 10.0.0 | [MIT](https://github.com/clauderic/dnd-kit/blob/main/LICENSE) | Accessible pointer/touch/keyboard ordering, live announcements, semantic lists. Use the mature classic React core/sortable pairing consistently; do not mix current `@dnd-kit/react`/DOM API examples with classic `@dnd-kit/core` code. |
| [Tesseract.js](https://github.com/naptha/tesseract.js) | v7.0.0, released 2025-12-15; pushed 2026-05-17 | [Apache-2.0](https://github.com/naptha/tesseract.js/blob/master/LICENSE.md) | Optional opt-in browser OCR. Takes images, not PDF files: render bounded PDF pages first, then OCR in a worker, terminate it afterward, and review low-confidence output. Language/worker/model download cost must be visible; OCR is not layout reconstruction. |

## Current package metadata observed

The following registry versions were verified rather than guessed:

| npm package | `latest` on research date | License / constraints |
|---|---|---|
| `next` | 16.4.6 | MIT; Node >=20.9 |
| `react` | 19.3.1 | MIT |
| `typescript` | 7.0.2 | Apache-2.0; Node >=16.20 |
| `zustand` | 5.1.0 | MIT |
| `zod` | 4.6.7 | MIT |
| `pdfjs-dist` | 6.5.438 | Apache-2.0; Node >=22.13 or >=24 |
| `@dnd-kit/core` | 6.3.1 | MIT |
| `@dnd-kit/sortable` | 10.0.0 | MIT; core ^6.3.0 |
| `@dnd-kit/react` | 0.5.3 | MIT; distinct modern API |
| `@tiptap/react`, `@tiptap/starter-kit` | 3.34.0 | MIT; align core/pm versions |
| `react-konva` | 19.3.2 | MIT; React ^19.3.0 |
| `tesseract.js` | 7.0.0 | Apache-2.0 |
| `@playwright/test` | 1.65.1 | Apache-2.0; Node >=20 |

Sources: [npm registry](https://registry.npmjs.org/), each package's `/latest` endpoint. PyPI reported `pdfplumber` 0.11.10 (Python >=3.8), `docling` 2.150.1 (Python >=3.10), `fastapi` 0.165.0 (Python >=3.11), `pydantic` 2.14.3, `pypdf` 7.1.1 and `pypdfium2` 5.15.2. Source: each package's [PyPI JSON API](https://pypi.org/pypi/pdfplumber/json). Newest package versions do not override compatibility testing; pin known working versions in the implementation.

## Architecture recommendation

Use a greenfield, strict TypeScript Next.js/React editor because none of the evaluated applications combines the exact seed layout, semantic direct editing and authoritative pdfLaTeX export. Keep one versioned JSON model, deterministic escaped LaTeX generation and independent local persistence. Use semantic DOM text for the immediate editing surface and label it approximate; render the actual compilation separately with PDF.js. Avoid latex.js or browser-print PDF as the authoritative renderer.

Use a small Python worker for both actual pdfLaTeX execution and pdfplumber extraction. Production must isolate jobs with no network, unprivileged user, strict paths, disabled shell escape, private temporary directories, time/output/resource bounds, and a package/input allowlist. A TeX subprocess timeout alone is not a security sandbox. Reject arbitrary source commands outside the supported subset unless a genuinely isolated engine is available. Do not mount the Docker socket into the public web application. Serverless hosts need an external worker rather than pretending TeX Live runs in their normal function runtime.

Reconstruction should preserve text and source coordinates, infer sections independently, and expose errors before replacing the current document. A PDF's text accuracy and its design fidelity are separate measurements. OCR, vectorized fonts, password protection, images, reading-order ambiguity and complex columns need explicit fallback states. Docling is an extension point, not a necessary first-run model download.

Use deterministic JD matching when no model is configured, labeled as local keyword/evidence analysis. Add a server-only OpenAI-compatible/Ollama adapter with explicit user opt-in, schema validation, before-value checks, evidence pointers and per-proposal acceptance. Provider output never becomes raw LaTeX. Never infer a missing skill as a fact merely because a job description requests it.

AGPL is compatible with commercial use but imposes source-disclosure obligations in applicable distribution/network-use circumstances; it is not a permissive drop-in license. Avoid incorporating those application sources unless the project intentionally adopts the corresponding obligations. Preserve notices for MIT/Apache dependencies, review transitive licenses, and separately review TeX Live packages/fonts and OCR/model distributions.
