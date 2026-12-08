"""Stateless worker. Expose only on loopback or the private Docker network.

The web boundary generates TeX from validated JSON. This service additionally
restricts packages, commands, files, bytes, execution time and concurrency.
Docker is the production security boundary; native development is trusted-user.
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import io
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import warnings

from fastapi import FastAPI, HTTPException, Request
from PIL import Image, ImageOps
from pydantic import BaseModel, Field, ConfigDict
from pypdf import PdfReader

app = FastAPI(title="Atelier CV private worker", docs_url=None, redoc_url=None)
SLOTS = asyncio.Semaphore(2)
MAX_PDF = 10 * 1024 * 1024
MAX_TEX = 512 * 1024
Image.MAX_IMAGE_PIXELS = 16_000_000
EXTERNAL_LAUNCH_LOCK = threading.Lock()

PACKAGES = {'fontenc', 'inputenc', 'lmodern', 'geometry', 'tabularx', 'graphicx', 'xcolor', 'titlesec', 'hyperref', 'textpos', 'helvet', 'mathptmx'}
COMMANDS = set('documentclass usepackage renewcommand familydefault sfdefault definecolor hypersetup pagestyle setlength parindent parskip titleformat section large bfseries color titlerule titlespacing newcommand project textbf hfill textit small par vspace begin end noindent minipage textwidth linewidth raggedright raggedleft Huge href quad textbar includegraphics fbox parbox centering scriptsize fontsize selectfont mdseries itshape upshape textbackslash textasciicircum textasciitilde textsuperscript textbullet textrightarrow leq geq times texteuro newpage linespread textblockorigin mbox item'.split())

# Expert source mode is deliberately a supported document subset, not a general
# TeX sandbox. In particular, typed macros cannot reach file/process primitives.
SOURCE_PACKAGES = PACKAGES | {'array', 'enumitem', 'multicol', 'amsmath', 'amssymb', 'amsfonts', 'amsthm', 'mathtools', 'babel', 'textcomp', 'microtype', 'fancyhdr', 'lastpage', 'longtable', 'booktabs', 'ragged2e', 'setspace', 'calc', 'url', 'ulem', 'soul', 'changepage', 'needspace', 'caption', 'float', 'tabulary', 'supertabular', 'fontawesome5', 'pifont', 'marvosym', 'parskip'}
SOURCE_COMMANDS = COMMANDS | set('''
RequirePackage DocumentMetadata providecommand newenvironment renewenvironment ensuremath
title author date maketitle thanks abstract subsection subsubsection paragraph subparagraph
part chapter appendix label ref pageref eqref cite nocite tableofcontents listoffigures listoftables
footnote footnotemark footnotetext caption captionof centering center raggedright raggedleft RaggedRight RaggedLeft Centering justifying
rmfamily sffamily ttfamily textnormal textrm textsf texttt emph underline textsc textsl textsuperscript textsubscript
normalfont normalsize tiny footnotesize scriptsize small large Large LARGE huge Huge bfseries mdseries itshape upshape scshape slshape normalcolor
textcolor colorbox fcolorbox pagecolor colorlet textwidth textheight columnwidth columnsep tabcolsep arraystretch baselinestretch baselineskip
setcounter addtocounter newcounter arabic roman Roman alph Alph thepage thesection thesubsection thechapter value stepcounter refstepcounter
setlength addtolength newlength settowidth settoheight settodepth lengthtest dimexpr relax
newgeometry restoregeometry geometry onehalfspacing doublespacing singlespacing setstretch
thispagestyle pagenumbering fancyhf fancyhead fancyfoot headrulewidth footrulewidth headheight headsep footskip leftmark rightmark
fancypagestyle markboth markright sectionmark subsectionmark
newpage clearpage cleardoublepage pagebreak nopagebreak linebreak nolinebreak newline leavevmode hspace vspace vfill hfill hskip vskip medskip smallskip bigskip
parbox makebox framebox raisebox rule hrule vrule hrulefill dotfill strut hphantom vphantom phantom smash
multicolumn multirow topmidrule toprule midrule bottomrule cmidrule cline hline noalign extrarowheight raggedbottom flushbottom
item setlist setlistdepth descriptionlabel renewlist newlist
href url nolinkurl texorpdfstring bookmark currentpdfbookmark pdfbookmark
IfFileExists
begin end bgroup egroup begingroup endgroup
newtheorem theoremstyle qed proofname eqref tag notag nonumber numberwithin
frac dfrac tfrac sqrt binom dbinom tbinom sum prod int iint iiint oint lim log ln exp sin cos tan min max inf sup det gcd mod bmod pmod
left right middle big Big bigg Bigg bigl bigr Bigl Bigr biggl biggr Biggl Biggr
mathbf mathit mathrm mathsf mathtt mathcal mathbb mathfrak boldsymbol text operatorname substack overset underset overline widehat hat bar vec dot ddot tilde widetilde
alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega
Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega infty partial nabla forall exists in notin subset subseteq supset supseteq emptyset varnothing cup cap land lor neg implies iff to mapsto le leq ge geq neq approx equiv sim simeq pm mp cdot times div cdots ldots dots vdots ddots ell Re Im
textquotedblleft textquotedblright textquoteleft textquoteright textendash textemdash textellipsis textregistered textcopyright textdegree textnumero textordmasculine textordfeminine textperthousand pounds euro LaTeX TeX today linebreak discretionary
selectlanguage foreignlanguage hyphenation sloppy fussy frenchspacing nonfrenchspacing marginpar marginparwidth marginparsep
faIcon faGithub faLinkedin faEnvelope faPhone faMapMarkerAlt ding Letter Telefon Mobilefone
'''.split())
SOURCE_ENVIRONMENTS = {'document', 'minipage', 'tabular', 'tabular*', 'tabularx', 'tabulary', 'longtable', 'supertabular', 'array', 'itemize', 'enumerate', 'description', 'center', 'flushleft', 'flushright', 'quote', 'quotation', 'verse', 'abstract', 'figure', 'figure*', 'table', 'table*', 'multicols', 'multicols*', 'adjustwidth', 'spacing', 'singlespace', 'onehalfspace', 'doublespace', 'math', 'displaymath', 'equation', 'equation*', 'align', 'align*', 'aligned', 'gather', 'gather*', 'gathered', 'multline', 'multline*', 'split', 'cases', 'matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix', 'smallmatrix', 'proof', 'textblock*'}
UNSAFE_SOURCE_COMMANDS = set('input include includeonly openin openout closein closeout read readline write write18 immediate delayed shipout special directlua latelua luaexec catcode mathcode lccode uccode sfcode delcode chardef mathchardef countdef dimendef skipdef muskipdef toksdef let futurelet def gdef edef xdef csname endcsname expandafter noexpand unexpanded expanded scantokens everyjob everyeof everypar everymath everydisplay everyhbox everyvbox everycr output toks token global long outer protected endlinechar escapechar newlinechar inputlineno jobname interaction batchmode scrollmode nonstopmode errorstopmode errorcontextlines dump use externaldocument bibliography bibliographystyle addbibresource filecontents filecontentsdef verbatiminput VerbatimInput lstinputlisting includeonly attachfile textattachfile openoutany openinany makeatletter makeatother ExplSyntaxOn ExplSyntaxOff pdfobj pdfcatalog pdfnames pdfannot pdfstartlink pdfendlink pdfxform pdfrefxform pdfextension pdfvariable pdfprimitive primitive shellescape ShellEscape'.split())


class CompileFailure(ValueError):
    def __init__(self, message: str, diagnostics: list[dict] | None = None, log: str = ''):
        super().__init__(message)
        self.diagnostics = diagnostics or [{'severity': 'error', 'message': message}]
        self.log = log[-6000:]


def source_error(tex: str, message: str, position: int = 0) -> None:
    raise CompileFailure(message, [{'severity': 'error', 'message': message, 'line': tex.count('\n', 0, max(0, position)) + 1}])


def clean_source(tex: str) -> str:
    # Replace comments with spaces while retaining source-line offsets.
    return re.sub(r'(?<!\\)%[^\r\n]*', lambda m: ' ' * len(m.group(0)), tex)


def validate_expert_source(tex: str) -> None:
    if len(tex.encode('utf-8')) > MAX_TEX or '\x00' in tex or '^^' in tex:
        source_error(tex, 'Source exceeds 512 KB or contains unsupported control-character escapes.')
    source = clean_source(tex)
    document = re.search(r'\\documentclass\s*(?:\[[^\]]*\])?\s*\{\s*([A-Za-z]+)\s*\}', source)
    if not document or document.group(1) not in {'article', 'report', 'book', 'letter', 'scrartcl'}:
        source_error(tex, 'Use a supported document class: article, report, book, letter or scrartcl.')
    if not re.search(r'\\begin\s*\{document\}', source) or not re.search(r'\\end\s*\{document\}', source):
        source_error(tex, 'The source needs a document environment: \\begin{document} … \\end{document}.')
    for match in re.finditer(r'\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}', source):
        packages = {part.strip() for part in match.group(1).split(',')}
        if not packages.issubset(SOURCE_PACKAGES):
            source_error(tex, 'Unsupported package: ' + ', '.join(sorted(packages - SOURCE_PACKAGES)) + '. Source mode supports the installed resume/text/math package subset.', match.start())
    custom = set(re.findall(r'\\(?:newcommand|renewcommand|providecommand)\*?\s*(?:\{\s*)?\\([A-Za-z]+)', source))
    environments = set(re.findall(r'\\(?:newenvironment|renewenvironment)\*?\s*\{([A-Za-z]+\*?)\}', source))
    custom |= environments | {'end' + name for name in environments}
    for match in re.finditer(r'\\([A-Za-z@]+)', source):
        command = match.group(1)
        if command in UNSAFE_SOURCE_COMMANDS or command.startswith(('pdf', 'lua', 'file_', 'sys_', '__')) and command not in SOURCE_COMMANDS:
            source_error(tex, f'Unsafe or unsupported operation \\{command} is disabled. Source mode cannot access external files or run programs.', match.start())
        if command not in SOURCE_COMMANDS and command not in custom:
            source_error(tex, f'Unsupported command \\{command}. Use a supported text/layout command or define a text macro with \\newcommand.', match.start())
        # Require literal, reviewable arguments at every file/package/link entry
        # point. TeX also accepts a macro token as an argument without braces;
        # accepting that would bypass the package/path checks below.
        if command in {'usepackage', 'RequirePackage', 'documentclass', 'includegraphics', 'IfFileExists', 'href', 'url', 'nolinkurl'}:
            rest = source[match.start():]
            argument = re.match(r'\\' + command + r'\*?\s*(?:\[[^\]]*\])?\s*\{([^{}]+)\}', rest)
            if not argument:
                source_error(tex, f'\\{command} needs a literal braced argument in source mode. Dynamic package, file and link arguments are disabled.', match.start())
            if command == 'documentclass' and argument.group(1).strip() not in {'article', 'report', 'book', 'letter', 'scrartcl'}:
                source_error(tex, 'This document class is not supported.', match.start())
    for match in re.finditer(r'\\(?:begin|end)\s*\{([^}]+)\}', source):
        if match.group(1) not in SOURCE_ENVIRONMENTS | environments:
            source_error(tex, 'Unsupported environment: ' + match.group(1) + '.', match.start())
    for match in re.finditer(r'\\includegraphics\*?\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}', source):
        if match.group(1) != 'photo.png':
            source_error(tex, 'Only the current resume photo may be included, using {photo.png}. External paths and files are disabled.', match.start())
    for match in re.finditer(r'\\IfFileExists\s*\{([^}]+)\}', source):
        if match.group(1) != 'photo.png':
            source_error(tex, 'Only the current photo.png may be checked. External file access is disabled.', match.start())
    for match in re.finditer(r'\\(?:href|url|nolinkurl)\s*\{([^}]+)\}', source):
        target = match.group(1).replace('\\&', '&').replace('\\_', '_').replace('\\#', '#').replace('\\%', '%')
        if not re.match(r'^(?:https?://|mailto:|tel:)', target, re.I) or any(c in target for c in ('\\', '\x00', '{', '}')):
            source_error(tex, 'Links must use HTTP, HTTPS, mailto or tel targets. File/program/PDF action links are disabled.', match.start())


def unmatched_brace_line(tex: str) -> int | None:
    source = clean_source(tex)
    stack = []
    for index, char in enumerate(source):
        if char not in '{}':
            continue
        escapes = 0
        previous = index - 1
        while previous >= 0 and source[previous] == '\\':
            escapes += 1
            previous -= 1
        if escapes % 2:
            continue
        if char == '{':
            stack.append(index)
        elif stack:
            stack.pop()
        else:
            return source.count('\n', 0, index) + 1
    return source.count('\n', 0, stack[0]) + 1 if stack else None


def compile_diagnostics(log: str, source: str = '') -> list[dict]:
    diagnostics = []
    for match in re.finditer(r'(?:[A-Za-z]:)?[^\r\n]*?resume\.tex:(\d+):\s*([^\r\n]+)', log):
        diagnostics.append({'severity': 'error', 'message': match.group(2).strip(), 'line': int(match.group(1))})
    if not diagnostics:
        error = re.search(r'^!\s*(.+)', log, re.M)
        line = re.search(r'^l\.(\d+)\s', log, re.M)
        if error:
            item = {'severity': 'error', 'message': error.group(1).strip()}
            if line:
                item['line'] = int(line.group(1))
            elif source:
                inferred = unmatched_brace_line(source)
                if inferred is not None:
                    item['line'] = inferred
            diagnostics.append(item)
    unique = {(d['severity'], d.get('line'), d['message']): d for d in diagnostics}
    return list(unique.values())[:12]


class Asset(BaseModel):
    model_config = ConfigDict(extra='forbid')
    id: str = Field(max_length=150)
    mime: str
    data: str = Field(max_length=8_500_000)


class CompileJob(BaseModel):
    model_config = ConfigDict(extra='forbid')
    tex: str = Field(max_length=MAX_TEX)
    assets: list[Asset] = Field(default_factory=list, max_length=1)
    photoFit: str = 'contain'
    sourceMode: bool = False


def validate_source(tex: str, source_mode: bool = False) -> None:
    if source_mode:
        validate_expert_source(tex)
        return
    if not tex.startswith('\\documentclass[') or '% Generated by Atelier CV.' not in tex:
        raise ValueError('Only generated Atelier CV source can be compiled.')
    if not re.match(r'\\documentclass\[(?:10|11|12)pt,(?:a4paper|letterpaper)\]\{article\}', tex):
        raise ValueError('Only the supported article document class is accepted.')
    if len(tex.encode('utf-8')) > MAX_TEX or '\x00' in tex or '^^' in tex:
        raise ValueError('Source is too large or contains unsupported control sequences.')
    for package_group in re.findall(r'\\usepackage(?:\[[^\]]*\])?\{([^}]+)\}', tex):
        if not set(package_group.split(',')).issubset(PACKAGES):
            raise ValueError('The source requests an unsupported LaTeX package.')
    unknown = set(re.findall(r'\\([a-zA-Z@]+)', tex)) - COMMANDS
    if unknown:
        raise ValueError('The source contains unsupported LaTeX commands: ' + ', '.join(sorted(unknown)[:5]))
    if set(re.findall(r'\\(?:begin|end)\{([^}]+)\}', tex)) - {'document', 'minipage', 'tabularx', 'itemize', 'textblock*'}:
        raise ValueError('The source contains an unsupported LaTeX environment.')
    graphics = re.findall(r'\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}', tex)
    if any(name != 'photo.png' for name in graphics):
        raise ValueError('Only the supplied photo asset may be read.')
    # Generated macro definition is fixed. Reject injected definitions and TeX file paths.
    if tex.count('\\newcommand') != 1 or '\\newcommand{\\project}[4]' not in tex:
        raise ValueError('Unexpected macro definition.')
    if re.search(r'\\(?:input|include|openin|openout|write|read|catcode|csname|def|loop|special|directlua|pdfobj)\b', tex):
        raise ValueError('Unsafe TeX operation is disabled.')


def prepare_photo(asset: Asset, directory: Path, fit: str = 'contain') -> None:
    if asset.mime not in ('image/png', 'image/jpeg'):
        raise ValueError('Only PNG and JPEG images are accepted.')
    try:
        raw = base64.b64decode(asset.data, validate=True)
    except binascii.Error as error:
        raise ValueError('Invalid photo encoding.') from error
    if len(raw) > 6 * 1024 * 1024:
        raise ValueError('Photo exceeds 6 MB.')
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw)) as source:
                if source.format not in ('PNG', 'JPEG'):
                    raise ValueError('The photo bytes are not PNG or JPEG.')
                image = ImageOps.exif_transpose(source).convert('RGBA')
                image.thumbnail((1800, 1800))
                if fit == 'cover':
                    image = ImageOps.fit(image, (1200, 1200))
                image.save(directory / 'photo.png', format='PNG')
    except (Image.DecompressionBombWarning, Image.DecompressionBombError) as error:
        raise ValueError('Photo dimensions exceed 16 million pixels. Resize it before uploading.') from error


def compile_job(job: CompileJob) -> dict:
    validate_source(job.tex, job.sourceMode)
    executable = shutil.which(os.environ.get('PDFLATEX_BIN', 'pdflatex'))
    if not executable:
        raise ValueError('pdfLaTeX is unavailable. Install TeX Live/MiKTeX or start the Docker worker.')
    with tempfile.TemporaryDirectory(prefix='atelier-') as temp:
        folder = Path(temp)
        (folder / 'resume.tex').write_text(job.tex, encoding='utf-8')
        for asset in job.assets:
            prepare_photo(asset, folder, job.photoFit)
        env = dict(os.environ, openin_any='p', openout_any='p', shell_escape='f', TEXMFOUTPUT=temp)
        args = [executable, '-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', '-file-line-error', '-jobname=resume', 'resume.tex']
        log = ''
        for _ in range(2):
            try:
                result = run_tex_process(args, folder, env, timeout=25)
            except subprocess.TimeoutExpired as error:
                raise ValueError('Compilation exceeded the 25-second limit. Reduce content or check the reported source.') from error
            log = result.stdout.decode('utf-8', errors='replace')
            stderr = result.stderr.decode('utf-8', errors='replace')
            if result.returncode != 0:
                logfile = folder / 'resume.log'
                transcript = logfile.read_text(encoding='utf-8', errors='replace')[-12000:] if logfile.exists() else ''
                combined = log + '\n' + stderr + '\n' + transcript
                useful = re.search(r'(?:resume\.tex:\d+:|! [A-Za-z])[^\r\n]*[\s\S]{0,850}', combined)
                message = 'LaTeX compilation failed. ' + (useful.group(0) if useful else combined[-1800:])
                raise CompileFailure(message, compile_diagnostics(combined, job.tex), combined)
        output = folder / 'resume.pdf'
        if not output.is_file() or output.stat().st_size > 12 * 1024 * 1024:
            raise ValueError('No valid PDF was produced, or the output exceeded 12 MB.')
        pdf = output.read_bytes()
        reader = PdfReader(io.BytesIO(pdf))
        pages = len(reader.pages)
        if pages > 20:
            raise ValueError('The compiled document exceeds the 20-page processing limit. Reduce content or split this project.')
        diagnostics: list[str] = []
        if pages > 1:
            diagnostics.append(f'The document spans {pages} pages. No content was clipped; adjust spacing or add deliberate page breaks.')
        diagnostics.extend(dict.fromkeys(re.findall(r'(?:Overfull \\[hv]box[^\n]*|Underfull \\[hv]box[^\n]*)', log)))
        # TeX's absolute-positioning packages can paint beyond the CropBox
        # without an overfull-box diagnostic. Inspect glyph geometry as well.
        import pdfplumber
        with pdfplumber.open(io.BytesIO(pdf)) as geometry:
            outside = sum(1 for page in geometry.pages for char in page.chars if char['x0'] < -1 or char['x1'] > page.width + 1 or char['top'] < -1 or char['bottom'] > page.height + 1)
        if outside:
            diagnostics.append(f'{outside} text glyph(s) extend beyond page bounds. Move or resize sections and review PDF preview before exporting.')
        if 'textblock*' in job.tex:
            diagnostics.append('Free canvas places sections on the first page. Review overlaps and reading order in the compiled PDF; section boxes do not flow to additional pages.')
        structured = []
        for warning in diagnostics[:30]:
            line = re.search(r'lines?\s+(\d+)', warning)
            structured.append({'severity': 'warning', 'message': warning, **({'line': int(line.group(1))} if line else {})})
        return {'pdf': base64.b64encode(pdf).decode('ascii'), 'pages': pages, 'warnings': diagnostics[:30], 'diagnostics': structured}


def run_tex_process(args: list[str], directory: Path, env: dict, timeout: int) -> subprocess.CompletedProcess:
    """Do not inject the frozen Python DLL directory into system TeX binaries.

    PyInstaller documents this Windows requirement for external programs. Only
    process creation changes the parent DLL directory, under a short lock;
    communication/timeouts remain concurrent and bounded.
    """
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0
    if not (getattr(sys, 'frozen', False) and sys.platform == 'win32'):
        return subprocess.run(args, cwd=directory, env=env, capture_output=True, timeout=timeout, creationflags=flags)
    import ctypes
    bundled = Path(sys._MEIPASS).resolve()
    env = dict(env)
    env['PATH'] = os.pathsep.join(part for part in env.get('PATH', '').split(os.pathsep) if part and not Path(part).resolve().is_relative_to(bundled))
    set_directory = ctypes.windll.kernel32.SetDllDirectoryW
    set_directory.argtypes = [ctypes.c_wchar_p]
    set_directory.restype = ctypes.c_int
    with EXTERNAL_LAUNCH_LOCK:
        set_directory(None)
        try:
            process = subprocess.Popen(args, cwd=directory, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=flags)
        finally:
            set_directory(str(bundled))
    try:
        stdout, stderr = process.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        process.kill()
        process.communicate()
        raise
    return subprocess.CompletedProcess(args, process.returncode, stdout, stderr)


async def authorized(request: Request) -> None:
    token = os.environ.get('WORKER_TOKEN', '')
    if token and not secrets.compare_digest(request.headers.get('x-worker-token', ''), token):
        raise HTTPException(403, 'Worker authentication failed.')


async def bounded_body(request: Request, maximum: int) -> bytes:
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > maximum:
            raise HTTPException(413, 'Upload exceeds the permitted size.')
    return bytes(data)


@app.get('/health')
async def health() -> dict:
    return {'ok': True, 'compiler': bool(shutil.which(os.environ.get('PDFLATEX_BIN', 'pdflatex'))), 'parser': True, 'isolation': 'container' if os.environ.get('WORKER_CONTAINER') else 'trusted-local'}


@app.post('/compile')
async def compile_endpoint(request: Request) -> dict:
    await authorized(request)
    if int(request.headers.get('content-length', '0')) > 10 * 1024 * 1024:
        raise HTTPException(413, 'Compile request exceeds 10 MB.')
    raw = await bounded_body(request, 10 * 1024 * 1024)
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(413, 'Compile request exceeds 10 MB.')
    job = None
    try:
        job = CompileJob.model_validate_json(raw)
        if SLOTS.locked():
            raise HTTPException(429, 'The document worker is busy. Try again shortly.')
        async with SLOTS:
            return await asyncio.to_thread(compile_job, job)
    except (ValueError, OSError) as error:
        if job is not None and job.sourceMode:
            raise HTTPException(422, {'error': str(error), 'diagnostics': getattr(error, 'diagnostics', [{'severity': 'error', 'message': str(error)}]), 'log': getattr(error, 'log', '')}) from error
        raise HTTPException(422, str(error)) from error


def extract_job(data: bytes) -> dict:
    import json
    with tempfile.TemporaryDirectory(prefix='atelier-import-') as temp:
        path = Path(temp) / 'source.pdf'
        path.write_bytes(data)
        try:
            command = [sys.executable, '--extract-pdf', str(path)] if getattr(sys, 'frozen', False) else [sys.executable, '-m', 'worker.extract', str(path)]
            directory = Path(sys.executable).resolve().parent if getattr(sys, 'frozen', False) else Path(__file__).resolve().parent.parent
            process = subprocess.run(command, cwd=directory, capture_output=True, timeout=35, creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0)
        except subprocess.TimeoutExpired as error:
            raise ValueError('PDF processing exceeded 35 seconds. Try a simpler or smaller document.') from error
        if process.returncode:
            raise ValueError(process.stderr.decode('utf-8', errors='replace')[-700:] or 'The PDF could not be read.')
        if len(process.stdout) > 15 * 1024 * 1024:
            raise ValueError('The PDF contains too many objects to reconstruct safely.')
        return json.loads(process.stdout)


@app.post('/extract')
async def extract_endpoint(request: Request) -> dict:
    await authorized(request)
    if int(request.headers.get('content-length', '0')) > MAX_PDF:
        raise HTTPException(413, 'PDF exceeds 10 MB.')
    data = await bounded_body(request, MAX_PDF)
    if len(data) > MAX_PDF:
        raise HTTPException(413, 'PDF exceeds 10 MB.')
    if not data.startswith(b'%PDF-'):
        raise HTTPException(415, 'Upload a valid PDF file (PDF magic bytes are missing).')
    try:
        if SLOTS.locked():
            raise HTTPException(429, 'The document worker is busy. Try again shortly.')
        async with SLOTS:
            return await asyncio.to_thread(extract_job, data)
    except (ValueError, OSError) as error:
        raise HTTPException(422, str(error)) from error
