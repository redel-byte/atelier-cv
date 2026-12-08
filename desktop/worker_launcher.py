"""Frozen Windows worker entry point; never opens an application UI or browser."""
from __future__ import annotations

import argparse
import json
import multiprocessing
from pathlib import Path
import sys

if not getattr(sys, 'frozen', False):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Atelier CV private document worker")
    parser.add_argument("--port", type=int, default=8001)
    parser.add_argument("--extract-pdf", metavar="PDF_PATH")
    arguments = parser.parse_args(argv)
    if arguments.extract_pdf:
        # A short-lived separate process enforces the same extraction timeout
        # in the desktop bundle as `python -m worker.extract` does in development.
        from pdfminer.pdfdocument import PDFPasswordIncorrect
        from worker.extract import extract
        try:
            data = json.dumps(extract(arguments.extract_pdf), ensure_ascii=False).encode("utf-8")
            sys.stdout.buffer.write(data)
            sys.stdout.buffer.flush()
            return 0
        except PDFPasswordIncorrect:
            sys.stderr.write("Password-protected PDF: remove the password before importing.")
            return 1
        except Exception as error:
            sys.stderr.write("PDF import failed: " + str(error)[:500])
            return 1
    if not 1 <= arguments.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    import uvicorn
    from worker.app import app
    uvicorn.run(
        app,
        host="127.0.0.1",
        port=arguments.port,
        loop="asyncio",
        http="h11",
        ws="none",
        lifespan="on",
        access_log=False,
        log_level="warning",
    )
    return 0


if __name__ == "__main__":
    multiprocessing.freeze_support()
    raise SystemExit(main())
