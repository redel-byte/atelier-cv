"""Generate an anonymous, genuinely different digital PDF for reconstruction QA.

Usage: python scripts/make-test-pdf.py [output.pdf]
Requires reportlab. No contact data from the private starter is used.
"""
from pathlib import Path
import sys

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph


def make_pdf(output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    pdf = canvas.Canvas(str(output), pagesize=A4, pageCompression=1)
    pdf.setTitle("Anonymous two-column resume import fixture")
    pdf.setAuthor("Atelier CV test fixtures")
    width, height = A4
    navy = colors.HexColor("#173B5E")
    pdf.setFillColor(navy)
    pdf.rect(0, height - 119, width, 119, fill=1, stroke=0)
    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica-Bold", 27)
    pdf.drawString(34, height - 55, "ALEX MORGAN")
    pdf.setFont("Helvetica", 12)
    pdf.drawString(35, height - 82, "Software Engineer | Data Platforms")
    pdf.setFillColor(colors.HexColor("#EFF3F7"))
    pdf.rect(0, 0, 189, height - 119, fill=1, stroke=0)
    normal = ParagraphStyle("body", fontName="Helvetica", fontSize=10, leading=14, textColor=colors.HexColor("#26374A"), spaceAfter=8)
    small = ParagraphStyle("small", parent=normal, fontSize=9, leading=13)

    def text(content: str, x: float, y: float, span: float, style: ParagraphStyle = normal) -> float:
        paragraph = Paragraph(content, style)
        _, h = paragraph.wrap(span, height)
        paragraph.drawOn(pdf, x, y - h)
        return y - h - 9

    def heading(content: str, x: float, y: float, span: float) -> float:
        pdf.setFillColor(navy)
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(x, y - 12, content)
        pdf.setStrokeColor(colors.HexColor("#CAD5E0"))
        pdf.line(x, y - 20, x + span, y - 20)
        return y - 30

    left_x, left_w, left_y = 25, 139, height - 148
    left_y = heading("CONTACT", left_x, left_y, left_w)
    left_y = text("alex@example.org<br/>+1 202 555 0142<br/>Remote, UTC+1", left_x, left_y, left_w, small)
    pdf.linkURL("mailto:alex@example.org", (left_x, left_y + 37, left_x + left_w, left_y + 51), relative=0)
    left_y = heading("TECHNICAL SKILLS", left_x, left_y - 15, left_w)
    left_y = text("<b>Languages</b><br/>Python, TypeScript, SQL<br/><br/><b>Platforms</b><br/>PostgreSQL, Docker, Linux<br/><br/><b>Practices</b><br/>Testing, CI/CD, observability", left_x, left_y, left_w, small)
    left_y = heading("LANGUAGES", left_x, left_y - 14, left_w)
    text("English - fluent<br/>French - professional", left_x, left_y, left_w, small)

    right_x, right_w, right_y = 215, width - 245, height - 148
    right_y = heading("PROFILE", right_x, right_y, right_w)
    right_y = text("Software engineer building reliable data services and usable internal tools. Hands-on experience with Python APIs, relational databases and automated testing.", right_x, right_y, right_w)
    right_y = heading("EXPERIENCE", right_x, right_y - 13, right_w)
    right_y = text("<b>Software Engineer | Example Systems</b><br/><i>2023 - 2026</i><br/>Built Python services for processing operational datasets. Collaborated with product teams to improve internal workflows.<br/>- Implemented integration tests and CI pipelines.<br/>- Added structured logs and database monitoring.", right_x, right_y, right_w)
    right_y = heading("PROJECTS", right_x, right_y - 13, right_w)
    right_y = text("<b>Community Data Explorer</b><br/><i>Python, PostgreSQL, TypeScript | 2025</i><br/>Designed an accessible dashboard for exploring public datasets. Added filtering, CSV exports and documented API endpoints.", right_x, right_y, right_w)
    right_y = heading("EDUCATION", right_x, right_y - 13, right_w)
    text("<b>BSc Computer Science</b><br/>Example University | 2020 - 2023", right_x, right_y, right_w)
    pdf.showPage()
    pdf.save()


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "fixtures" / "english_two_column.pdf"
    make_pdf(target)
    print(target.resolve())
