# Bundled Windows document worker

The `atelier-worker.exe` one-directory distribution contains its own Python runtime, FastAPI/Uvicorn HTTP service, PDF parser and image support. Recipients do not need to install Python. The accompanying `_internal` directory is part of the application and must remain beside the executable.

An installed pdfLaTeX distribution (MiKTeX or TeX Live) remains necessary for typesetting. The worker does not bundle, download or install TeX. The desktop shell locates the compiler and can supply its absolute path in `PDFLATEX_BIN`.

Python's license is included under `_internal/licenses/python/`. Bundled dependency license notices accompany their `.dist-info` directories. PyInstaller's license includes its distribution exception for generated applications; its metadata/license is retained. No original resume fixture, personal contacts, PDF reference or model data is compiled into the worker.

Build with PyInstaller 6.22.3 and hooks 2026.8 on Windows using `node scripts/build-worker.mjs`. Validate the resulting binary with `python tests/desktop-worker.smoke.py`. The smoke test starts its own hidden, temporary-port process, tests authentication, compiles selectable linked French text with native pdfLaTeX, compiles a cropped image, and exercises extraction through both HTTP and the frozen self-subprocess command. It terminates its own process on completion.

Primary implementation references, verified 19 November 2026:

- [PyInstaller requirements](https://pyinstaller.org/en/stable/requirements.html) and [6.22.3 changelog](https://pyinstaller.org/en/stable/CHANGES.html).
- [Spec files, data, binaries and hidden imports](https://pyinstaller.org/en/stable/spec-files.html).
- [Frozen runtime paths and executable identity](https://pyinstaller.org/en/stable/runtime-information.html).
- [Windows external-program DLL search paths](https://pyinstaller.org/en/stable/common-issues-and-pitfalls.html#launching-external-programs-from-the-frozen-application).
