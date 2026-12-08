"""Bounded subprocess extraction; coordinates in PDF points, origin top-left."""
from __future__ import annotations
from collections import Counter
import json
import math
import sys

import pdfplumber
from pdfminer.pdfdocument import PDFPasswordIncorrect


def finite(value, fallback=0):
    return round(float(value), 3) if isinstance(value, (int, float)) and math.isfinite(value) else fallback


def extract(path: str) -> dict:
    pages = []
    notes = []
    total_characters = 0
    with pdfplumber.open(path, unicode_norm='NFC') as pdf:
        if len(pdf.pages) > 10:
            raise ValueError('Resumes must have at most 10 pages.')
        for number, page in enumerate(pdf.pages, 1):
            if len(page.chars) > 100000:
                raise ValueError('The PDF has too many text objects to process.')
            words = page.extract_words(extra_attrs=['fontname', 'size'], keep_blank_chars=False, x_tolerance=2, y_tolerance=3)
            # Geometry-first reading order. Separate columns sharing a baseline
            # remain visible in provenance and are flagged for review.
            groups = []
            for word in sorted(words, key=lambda w: (round(w['top'] / 3), w['x0'])):
                group = next((g for g in reversed(groups[-4:]) if abs(g[0]['top'] - word['top']) < 3), None)
                if group is None:
                    groups.append([word])
                else:
                    group.append(word)
            lines = []
            for group in groups:
                group.sort(key=lambda w: w['x0'])
                text = ' '.join(w['text'] for w in group)
                if not text.strip():
                    continue
                total_characters += len(text)
                bbox = [min(w['x0'] for w in group), min(w['top'] for w in group), max(w['x1'] for w in group), max(w['bottom'] for w in group)]
                chars = [c for c in page.chars if bbox[0] <= c['x0'] < bbox[2] and abs(c['top'] - bbox[1]) < 4]
                color = next((c.get('non_stroking_color') for c in chars if c.get('non_stroking_color') is not None), None)
                gaps = [group[i + 1]['x0'] - group[i]['x1'] for i in range(len(group) - 1)]
                ambiguous = any(gap > 65 for gap in gaps)
                line_words = [{**{k: finite(w[k]) for k in ('x0','x1','top','bottom','size')}, 'text': w['text'], 'fontname': w['fontname']} for w in group]
                lines.append({'text': text, 'bbox': [finite(v) for v in bbox], 'page': number, 'font': Counter(w['fontname'] for w in group).most_common(1)[0][0], 'size': finite(max(w['size'] for w in group)), 'color': color, 'confidence': .65 if ambiguous else .94, 'words': line_words})
            links = []
            for link in page.hyperlinks[:100]:
                uri = link.get('uri')
                if isinstance(uri, str) and len(uri) < 2000:
                    links.append({'url': uri, 'bbox': [finite(link.get(k, 0)) for k in ('x0', 'top', 'x1', 'bottom')]})
            images = [{'bbox': [finite(image.get(k, 0)) for k in ('x0', 'top', 'x1', 'bottom')], 'width': finite(image.get('width')), 'height': finite(image.get('height'))} for image in page.images[:30]]
            if images:
                notes.append(f'Page {number}: {len(images)} embedded image(s) detected. Upload the original photo separately; image bytes are not restored automatically.')
            if any(line['confidence'] < .8 for line in lines):
                notes.append(f'Page {number}: wide gaps may indicate columns or right-aligned dates. Check reading order in review.')
            pages.append({'width': finite(page.width), 'height': finite(page.height), 'lines': lines, 'links': links, 'images': images})
    scanned = total_characters < 30
    if scanned:
        notes.append('This PDF has little or no machine-readable text. Scanned or outlined text needs OCR; OCR is not enabled in this installation. Export a text-based PDF or manually rebuild the resume.')
    return {'pages': pages, 'warnings': notes, 'scanned': scanned}


if __name__ == '__main__':
    try:
        sys.stdout.buffer.write(json.dumps(extract(sys.argv[1]), ensure_ascii=False).encode('utf-8'))
    except PDFPasswordIncorrect:
        sys.stderr.write('Password-protected PDF: remove the password in your PDF application before importing.')
        sys.exit(1)
    except Exception as error:
        sys.stderr.write('PDF import failed: ' + str(error)[:500])
        sys.exit(1)
