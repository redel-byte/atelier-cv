# Windows release handoff

The Windows application is the primary delivery. The starter is a fictional **Alex Morgan** resume, with example employers, projects, education and contact links. It retains the A4 layout and can be replaced through **File > New example resume** without deleting existing drafts.

## Open the application

The final Windows files were built successfully on **20 November 2026**. Choose one in `release/`:

| File | Use |
|---|---|
| `Atelier-CV-Setup-1.1.0.exe` | Double-click to install for the current Windows user. The installer can create Start menu and desktop shortcuts. |
| `Atelier-CV-Portable-1.1.0.exe` | Double-click to run without installing. Keep the executable when moving the program to another PC. |
| `win-unpacked/Atelier CV.exe` | Run the unpacked build. Keep its entire folder, including `resources`; copying this executable alone is insufficient. |

Portable mode avoids installation; it does not move saved resumes into the executable's folder. Documents, photos and versions still live in `%APPDATA%\Atelier CV\workspace`. Use **Export > Editable project** to make a JSON backup or transfer work between PCs.

No browser tab, separate Node.js runtime or Python terminal is needed for the packaged application. The application starts its own local services and closes them with the window.

## PDF export prerequisite

Genuine LaTeX PDF export needs **MiKTeX or TeX Live** installed on the PC. Use **Help > Check LaTeX installation** to check the compiler, open the official installer or select an existing `pdflatex.exe`. Editing and project/source export remain available without that compiler. The distribution does not download or install TeX silently.

These are unsigned local builds. No code-signing certificate, automatic update service or signed-publisher claim is included.

## Release verification status

**The corrected packaged Windows application passed 2/2 native workflow tests on 20 November 2026, in 36.6 seconds, with no failures, skips or flaky cases.** The test used the actual unpacked `.exe` with a launch `PATH` restricted to Windows system directories, demonstrating that its bundled runtimes work without system Node/Python installations.

The run verified a real Windows application window, fictional content, sandbox isolation, actual PDF preview/text layer, genuine native PDF and JSON saves, edited selectable PDF text, full close/reopen draft recovery, and cleanup of owned services. The earlier missing-Next packaging failure was fixed by explicitly copying the traced dependency directory in `scripts/after-pack.cjs`; the corrected run verifies the resulting package.

**The final installer and portable generation completed successfully**, using the tested application folder. These are the corrected files, rather than the earlier pre-fix artifacts:

| Artifact | Exact size | SHA-256 |
|---|---:|---|
| `Atelier-CV-Setup-1.1.0.exe` | 173,609,179 bytes | `b5eb5b5a9499e67b2eae6f60b876095e0f6dc8e04451b968af3c88a3b57c0d0b` |
| `Atelier-CV-Portable-1.1.0.exe` | 155,969,523 bytes | `163749415a3f315311a3f55b0a2c9ab86fad9c7245b8ec61fe7179a419515a13` |

The same values were saved locally in `release/SHA256SUMS.txt`. The full core/unit/native-integration run passed **54/54 tests** in 42.8 seconds.

The final **portable executable was launched normally and opened a visible Atelier CV window after self-extraction**. It saved the fictional `example-resume` as the active document under `%APPDATA%\Atelier CV\workspace`. The exact observed folder on this PC was `%APPDATA%\Atelier CV\workspace`, containing the **ALEX MORGAN — CV exemple** document with schema version 1. This confirms the default profile path independently of the automated tests' custom profile directories.

Already observed independently:

- The development Electron window passed two substantial native workflows, including real PDF/project saves and draft recovery after a full close/reopen.
- The frozen Windows worker passed native executable compilation/extraction checks; Python is bundled with that worker.
- Six Python worker tests and sixteen desktop filesystem storage tests passed.
- The fictional starter compiled to a selectable, linked, one-page A4 PDF; the public test suite uses fictional fixtures.

The package audit confirmed a fictional-only starter directory and no original private name, contact, repository, employer or project terms in the compiled application files checked. Local archives are excluded from the public source tree.

The portable self-extraction and normal window launch were observed directly. The installer was built successfully, but its installation wizard was not executed during these checks; do not infer that separate operation from the unpacked-window tests.

## Reproduce a release

From the repository root with Node.js 24, Python build dependencies and a working LaTeX installation:

```powershell
npm ci
python -m pip install -r requirements-desktop.txt
npm run desktop:dist
$env:ATELIER_DESKTOP_EXE = (Resolve-Path '.\release\win-unpacked\Atelier CV.exe').Path
npm run test:desktop
```

Stop the desktop application before rebuilding; Windows locks running executable/resource folders. The `desktop:dist` script checks build success before packaging. Keep [desktop architecture and native verification](../DESKTOP.md) and the root [README](../../README.md) with the release handoff.
