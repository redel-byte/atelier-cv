# Editable LaTeX compilation

The expert workspace compiles a separate editable `main.tex` using real local pdfLaTeX. It supports the installed resume/text/math package subset, standard document classes, text/layout commands, lists, tables, equations, and explicit `\newcommand` / `\newenvironment` definitions. It does not promise lossless visual editing of arbitrary TeX; switching back to the visual editor retains its semantic document independently.

This path is enabled by `ATELIER_DESKTOP=1` for the Windows application or explicitly by `SOURCE_EDITOR_ENABLED=1` for trusted local development. Ordinary web deployment keeps editable-source execution disabled. The generated document compiler retains its previous stricter validation.

The source is bounded to 512 KB. Compilation uses a fresh temporary directory, a package/command subset, disabled shell escape, private worker authentication, bounded concurrency, 25-second engine-pass timeouts, a 12 MB output limit and cleanup. Only the current photo can be included as `photo.png`; external `\input`, arbitrary image/file paths, custom external classes/packages, bibliography files, process commands, TeX file primitives and dynamic control-sequence construction are unavailable. Macros are text/layout definitions rather than an escape hatch to those operations.

These checks are defense in depth for a trusted single-user desktop tool. They are not a formally verified general TeX sandbox or equivalent to Overleaf's hosted multi-file execution environment. Source projects requiring unsupported packages, external assets, bibliography tools, shell escape or another engine should be exported and compiled in an appropriate external TeX environment.

Success responses contain the actual PDF, page count, warnings and structured diagnostics. Failed compiles return a human-readable message, source line when available, and a transcript excerpt limited to 6,000 characters. The client keeps its last successful PDF while the user fixes source errors; failed output never replaces that preview.

Verification: `python -m unittest worker.test_source worker.test_worker` exercises actual edited-source PDF output, custom macros/environments, source errors with line numbers, source-mode HTTP diagnostics and rejection of unsafe/file operations. `tests/source-api.test.ts` checks the trusted-mode gate, same-origin boundary, byte limits and worker/diagnostic contract.
