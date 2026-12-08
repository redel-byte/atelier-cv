import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { generateLatex, latexEscape, safeUrl } from "../src/lib/latex";
import { parseSeed } from "../src/lib/seed";

const seed = () =>
  parseSeed(readFileSync("fixtures/example_resume.tex", "utf8"));
describe("safe deterministic document generation", () => {
  it("escapes command injection and every TeX delimiter without double escaping", () => {
    expect(latexEscape("50% & _ # $ {x} \\input{/etc/passwd}")).toBe(
      "50\\% \\& \\_ \\# \\$ \\{x\\} \\textbackslash{}input\\{/etc/passwd\\}",
    );
    expect(latexEscape("Évaluation R² — 2026")).toBe(
      "Évaluation R\\textsuperscript{2} --- 2026",
    );
  });
  it("only allows inert HTTPS/HTTP/mail/tel link targets", () => {
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl("file:///etc/passwd")).toBeUndefined();
    expect(safeUrl("https://example.com/}\\input{x}")).toBeUndefined();
    expect(safeUrl("https://name:pass@example.com")).toBeUndefined();
    expect(safeUrl("mailto:person@example.com")).toBe(
      "mailto:person@example.com",
    );
    expect(safeUrl("https://example.com/?a=1&b=2")).toBe(
      "https://example.com/?a=1&b=2",
    );
  });
  it("uses all canonical content and stable default A4 geometry", () => {
    const doc = seed();
    const source = generateLatex(doc);
    expect(generateLatex(doc)).toBe(source);
    expect(source).toContain("a4paper");
    expect(source).toContain("left=8mm,right=8mm,top=5mm,bottom=5mm");
    expect(source).toContain("{0.65em}{0.3em}");
    expect(source.match(/\\section\*/g)).toHaveLength(7);
    expect(source).toContain("ClairData");
    expect(source).toContain("https://example.com/projets/clairdata");
    doc.header.headline.text = "Changed headline & evidence";
    expect(generateLatex(doc)).toContain("Changed headline \\& evidence");
  });
  it("exports only visible sections and deliberate flow page breaks", () => {
    const doc = seed();
    doc.sections[0].visible = false;
    doc.sections[1].pageBreakBefore = true;
    expect(generateLatex(doc)).not.toContain("\\section*{Profil}");
    expect(generateLatex(doc)).toContain("\\newpage");
  });
  it("keeps design positioning explicit and bounded by page width", () => {
    const doc = seed();
    doc.layout.mode = "freeform";
    doc.layout.nodes = [
      { id: doc.sections[0].id, xMm: 20, yMm: 41, widthMm: 200, locked: false },
    ];
    const source = generateLatex(doc);
    expect(source).toContain("\\begin{textblock*}{190mm}(20mm,41mm)");
    expect(source).toContain("\\usepackage[absolute,overlay]{textpos}");
  });
});

describe("native compiler integration", () => {
  it("compiles the complete seed to selectable linked one-page A4 with baseline anchors", () => {
    const source = generateLatex(seed());
    const code = [
      "import sys,io,base64,json",
      "from worker.app import compile_job,CompileJob",
      "from pypdf import PdfReader",
      "import pdfplumber",
      "result=compile_job(CompileJob(tex=sys.stdin.read()))",
      'raw=base64.b64decode(result["pdf"])',
      "from pathlib import Path",
      'Path("tmp/pdfs").mkdir(parents=True,exist_ok=True)',
      'Path("tmp/pdfs/generated-default.pdf").write_bytes(raw)',
      "pdf=PdfReader(io.BytesIO(raw))",
      'text=" ".join(p.extract_text() for p in pdf.pages)',
      "positions={}",
      "p=pdfplumber.open(io.BytesIO(raw)).pages[0]",
      'positions={s:p.search(s)[0]["top"] for s in ["Profil","Compétences techniques","Formation","Langues"]}',
      'baseline=pdfplumber.open("fixtures/example_resume.pdf").pages[0]',
      'errors={s:abs(positions[s]-baseline.search(s)[0]["top"]) for s in positions}',
      'print(json.dumps({"pages":len(pdf.pages),"width":float(pdf.pages[0].mediabox.width),"height":float(pdf.pages[0].mediabox.height),"words":len(text.split()),"baselineWords":len(baseline.extract_text().split()),"links":len(pdf.pages[0].get("/Annots",[])),"anchorErrors":errors,"headings":all(s in text for s in ["Profil","Formation","Langues","ClairData"])}))',
    ].join("\n");
    const result = spawnSync("python", ["-c", code], {
      input: source,
      encoding: "utf8",
      timeout: 65000,
      windowsHide: true,
    });
    expect(result.status, result.stderr).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.pages).toBe(1);
    expect(output.width).toBeCloseTo(595.276, 2);
    expect(output.height).toBeCloseTo(841.89, 2);
    expect(output.words).toBeGreaterThan(output.baselineWords * 0.95);
    expect(output.links).toBeGreaterThanOrEqual(7);
    expect(output.headings).toBe(true);
    // The example's section anchors should stay within 5 PDF points.
    for (const error of Object.values(output.anchorErrors))
      expect(error).toBeLessThan(5);
  }, 70000);

  it("compiles field styling, alternate fonts/paper, page breaks and free section boxes without dropping content", () => {
    const styled = seed();
    styled.header.name.style = {
      fontSizePt: 20,
      bold: false,
      italic: true,
      color: "#37628A",
      align: "center",
    };
    styled.header.headline.style = { fontSizePt: 12, align: "right" };
    styled.sections[0].title.style = { align: "center", fontSizePt: 14 };
    styled.sections[1].entries[0].title!.style = {
      align: "right",
      fontSizePt: 8,
      color: "#37628A",
    };
    styled.sections[1].entries[0].body!.style = {
      align: "right",
      fontSizePt: 9,
      lineHeight: 1.1,
    };
    styled.sections[3].entries[0].title!.style = { align: "left", bold: false };
    styled.sections[3].entries[0].subtitle!.style = {
      align: "center",
      italic: false,
    };
    styled.sections[4].entries[0].subtitle = {
      id: "education-added-subtitle",
      text: "Additional institution evidence",
    };
    const helvetica = seed();
    helvetica.theme.fontFamily = "Helvetica";
    helvetica.page.format = "Letter";
    helvetica.templateId = "modern";
    const times = seed();
    times.theme.fontFamily = "Times";
    times.templateId = "minimal";
    const paged = seed();
    paged.sections[4].pageBreakBefore = true;
    const free = seed();
    free.layout.mode = "freeform";
    free.layout.nodes = [
      { id: free.header.id, xMm: 8, yMm: 5, widthMm: 194, locked: true },
      ...free.sections.map((s, i) => ({
        id: s.id,
        xMm: 8,
        yMm: [38, 60, 134, 166, 232, 260, 272][i],
        widthMm: 194,
        locked: false,
      })),
    ];
    const code = [
      "import sys,io,base64,json",
      "from worker.app import compile_job,CompileJob",
      "from pypdf import PdfReader",
      "sources=json.load(sys.stdin)",
      "results=[]",
      "for index,source in enumerate(sources):",
      " try: r=compile_job(CompileJob(tex=source))",
      ' except Exception as e: raise ValueError("Style case "+str(index)+": "+str(e)) from e',
      ' p=PdfReader(io.BytesIO(base64.b64decode(r["pdf"])))',
      ' text=" ".join(page.extract_text() for page in p.pages)',
      ' results.append({"pages":len(p.pages),"width":float(p.pages[0].mediabox.width),"height":float(p.pages[0].mediabox.height),"headings":all(s in text for s in ["Profil","Formation","Langues","ClairData"]),"subtitle":"Additional institution evidence" in text,"warnings":r["warnings"]})',
      "print(json.dumps(results))",
    ].join("\n");
    const response = spawnSync("python", ["-c", code], {
      input: JSON.stringify(
        [styled, helvetica, times, paged, free].map(generateLatex),
      ),
      encoding: "utf8",
      timeout: 150000,
      windowsHide: true,
    });
    expect(response.status, response.stderr).toBe(0);
    const results = JSON.parse(response.stdout);
    expect(results.every((r: { headings: boolean }) => r.headings)).toBe(true);
    expect(results[0].subtitle).toBe(true);
    expect(results[1].width).toBeCloseTo(612, 1);
    expect(results[1].height).toBeCloseTo(792, 1);
    expect(results[3].pages).toBeGreaterThanOrEqual(2);
    expect(results[3].warnings.some((s: string) => s.includes("spans"))).toBe(
      true,
    );
    expect(results[4].pages).toBe(1);
    expect(
      results[4].warnings.some((s: string) => s.includes("Free canvas")),
    ).toBe(true);
  }, 160000);
});
