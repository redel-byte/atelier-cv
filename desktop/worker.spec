# Build on Windows using `python -m PyInstaller desktop/worker.spec`.
# Frozen application code contains no starter resume or personal fixture data.
from pathlib import Path
import sys
from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs, copy_metadata

project = Path(SPECPATH).resolve().parent
data = collect_data_files('pdfminer', includes=['cmap/*'])
data += collect_data_files('pypdfium2')
python_license = Path(sys.base_prefix) / 'LICENSE.txt'
if python_license.is_file():
    data.append((str(python_license), 'licenses/python'))
binaries = collect_dynamic_libs('pypdfium2_raw')
for distribution in ['fastapi', 'uvicorn', 'pdfplumber', 'pdfminer.six', 'pypdf', 'pypdfium2', 'pydantic', 'pydantic_core', 'Pillow', 'cryptography', 'opentelemetry-api', 'pyinstaller']:
    data += copy_metadata(distribution)

analysis = Analysis(
    [str(project / 'desktop' / 'worker_launcher.py')],
    pathex=[str(project)],
    binaries=binaries,
    datas=data,
    hiddenimports=[
        'uvicorn.logging',
        'uvicorn.loops.asyncio',
        'uvicorn.protocols.http.h11_impl',
        'uvicorn.lifespan.on',
        'worker.app',
        'worker.extract',
    ],
    hookspath=[],
    runtime_hooks=[],
    excludes=[
        'numpy', 'pandas', 'matplotlib', 'scipy', 'torch', 'tensorflow',
        'sklearn', 'IPython', 'tkinter', 'pytest', 'mlflow', 'uvloop',
        'watchfiles', 'websockets', 'httptools',
    ],
    noarchive=False,
)
archive = PYZ(analysis.pure)
executable = EXE(
    archive,
    analysis.scripts,
    [],
    exclude_binaries=True,
    name='atelier-worker',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
collection = COLLECT(
    executable,
    analysis.binaries,
    analysis.datas,
    strip=False,
    upx=False,
    name='worker',
)
