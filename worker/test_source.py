import base64
import io
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
from pypdf import PdfReader

from worker.app import app, CompileFailure, CompileJob, compile_job, validate_source


SOURCE = r'''\documentclass[11pt,a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage{lmodern}
\usepackage[margin=15mm]{geometry}
\usepackage{hyperref}
\newcommand{\candidate}[1]{\textbf{#1}}
\newenvironment{details}{\begin{itemize}}{\end{itemize}}
\begin{document}
\section*{\candidate{Example candidate}}
Live source editing with French accents: expérience.
\begin{details}\item Verified editable source.\end{details}
\href{https://example.com}{Example portfolio}
\end{document}
'''


class SourceTests(unittest.TestCase):
    def test_custom_text_macros_and_environments_are_supported(self):
        validate_source(SOURCE, True)
        with self.assertRaises(ValueError):
            validate_source(SOURCE)

    def test_source_changes_compile_into_real_selectable_pdf(self):
        for text in ['Live source editing', 'Edited source headline']:
            result = compile_job(CompileJob(tex=SOURCE.replace('Live source editing', text), sourceMode=True))
            reader = PdfReader(io.BytesIO(base64.b64decode(result['pdf'])))
            self.assertEqual(len(reader.pages), 1)
            self.assertIn(text, reader.pages[0].extract_text())
            self.assertGreaterEqual(len(reader.pages[0].get('/Annots', [])), 1)
            self.assertIsInstance(result['diagnostics'], list)

    def test_generated_resume_can_enter_source_mode_and_be_customized(self):
        # The supplied anonymous fixture contains the editable template features
        # even without the generated-source marker or fixed project macro check.
        source = Path('fixtures/example_resume.tex').read_text(encoding='utf-8').replace('example_photo.png', 'photo.png')
        result = compile_job(CompileJob(tex=source, sourceMode=True))
        reader = PdfReader(io.BytesIO(base64.b64decode(result['pdf'])))
        self.assertIn('ALEX MORGAN', reader.pages[0].extract_text())

    def test_rejects_unsafe_source_operations_and_paths(self):
        payloads = [
            r'\input{C:/Windows/win.ini}',
            r'\openin1=C:/Windows/win.ini',
            r'\immediate\write18{cmd /c echo unsafe}',
            r'\csname input\endcsname{secret}',
            r'\catcode`\@=11',
            r'\let\foo\input',
            r'\def\foo{unsafe}',
            r'\includegraphics{../../secret.png}',
            r'\IfFileExists{C:/Windows/win.ini}{yes}{no}',
            r'\usepackage{shellesc}',
            r'\usepackage{catchfile}',
            r'\href{run:evil.exe}{run}',
            r'\href{file:///secret.txt}{file}',
            '^^5cinput{secret}',
            r'\ExplSyntaxOn\file_input:n{secret}',
            r'\newcommand{\pkg}{shellesc}\usepackage\pkg',
            r'\newcommand{\filename}{C:/Windows/win.ini}\includegraphics\filename',
            r'\newcommand{\target}{run:evil.exe}\href\target{run}',
        ]
        for payload in payloads:
            with self.subTest(payload=payload):
                with self.assertRaises(CompileFailure) as caught:
                    validate_source(SOURCE.replace('Live source editing', payload), True)
                self.assertEqual(caught.exception.diagnostics[0]['severity'], 'error')
                self.assertGreater(caught.exception.diagnostics[0]['line'], 0)

    def test_real_latex_error_has_line_and_diagnostic(self):
        invalid = SOURCE.replace('Live source editing', r'\textbf{Unclosed text')
        with self.assertRaises(CompileFailure) as caught:
            compile_job(CompileJob(tex=invalid, sourceMode=True))
        self.assertTrue(caught.exception.diagnostics)
        self.assertTrue(any(d.get('line') for d in caught.exception.diagnostics))
        self.assertLessEqual(len(caught.exception.log), 6000)

    def test_http_source_errors_are_structured(self):
        client = TestClient(app)
        result = client.post('/compile', json={'tex': SOURCE.replace('Live source editing', r'\input{secret}'), 'sourceMode': True})
        self.assertEqual(result.status_code, 422)
        detail = result.json()['detail']
        self.assertIsInstance(detail['error'], str)
        self.assertTrue(detail['diagnostics'][0]['line'])


if __name__ == '__main__':
    unittest.main()
