import { zipSync, strToU8 } from "fflate";
import { documentAssets } from "./persistence";
import type { ResumeDocument } from "./schema";
export async function download(
  data: Blob | string,
  name: string,
  type = "text/plain",
) {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  if (window.atelierDesktop) {
    const result = await window.atelierDesktop.saveFile({
      name,
      mime: blob.type || type,
      bytes: await blob.arrayBuffer(),
    });
    return !result.canceled;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
export function pdfBlob(data: string) {
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
    type: "application/pdf",
  });
}
export async function exportProject(doc: ResumeDocument) {
  return download(
    JSON.stringify(
      {
        format: "atelier-cv-project",
        version: 1,
        document: doc,
        assets: await documentAssets(doc),
      },
      null,
      2,
    ),
    `${doc.metadata.title}.json`,
    "application/json",
  );
}
export async function exportWord(doc: ResumeDocument, fromVisual: boolean) {
  let resume = doc;
  if (doc.source?.enabled && !fromVisual) {
    const { resumeFromActiveLatex } = await import("./docx-source");
    const edited = resumeFromActiveLatex(doc);
    if (!edited)
      throw Error(
        "This LaTeX draft has changes Word export cannot read. Choose Word from visual resume to export the Editor draft, or export the active LaTeX draft as PDF.",
      );
    resume = edited;
  }
  const { generateDocx } = await import("./docx");
  const blob = await generateDocx(resume).catch(() => {
    throw Error(
      "Could not generate the Word document. Check the resume and try again.",
    );
  });
  const filename = doc.metadata.title
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .trim()
    .slice(0, 140);
  return download(blob, `${filename || "resume"}.docx`);
}
export async function exportSource(doc: ResumeDocument, tex: string) {
  const files: Record<string, Uint8Array> = {
    [doc.source?.enabled ? "main.tex" : "resume.tex"]: strToU8(tex),
    "resume.json": strToU8(JSON.stringify(doc, null, 2)),
    "README.txt": strToU8(
      doc.source?.enabled
        ? "Compile main.tex with pdfLaTeX. Custom source and the visual resume JSON are independent. Reopen the JSON project in Atelier CV to continue either editing mode.\n"
        : "Compile resume.tex with pdfLaTeX (TeX Live recommended). Assets belong beside the source. This source was generated from semantic JSON. Edit the JSON in Atelier CV to retain visual editing.\n",
    ),
  };
  for (const asset of await documentAssets(doc)) {
    const ext = asset.mime === "image/png" ? "png" : "jpg";
    const bytes = Uint8Array.from(atob(asset.data), (c) => c.charCodeAt(0));
    files[`asset-${asset.id}.${ext}`] = bytes;
    if (asset.id === doc.header.photoAssetId) {
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: asset.mime }),
      );
      const canvas = document.createElement("canvas");
      const cover = doc.header.photoFit === "cover";
      const ratio = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      canvas.width = cover ? 1200 : Math.round(bitmap.width * ratio);
      canvas.height = cover ? 1200 : Math.round(bitmap.height * ratio);
      const context = canvas.getContext("2d");
      if (!context) throw Error("Image processing is unavailable.");
      if (cover) {
        const size = Math.min(bitmap.width, bitmap.height);
        context.drawImage(
          bitmap,
          (bitmap.width - size) / 2,
          (bitmap.height - size) / 2,
          size,
          size,
          0,
          0,
          1200,
          1200,
        );
      } else context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const base64 = canvas.toDataURL("image/png").split(",")[1];
      files["photo.png"] = Uint8Array.from(atob(base64), (c) =>
        c.charCodeAt(0),
      );
    }
  }
  return download(
    new Blob([zipSync(files) as Uint8Array<ArrayBuffer>], {
      type: "application/zip",
    }),
    `${doc.metadata.title}-latex.zip`,
  );
}
