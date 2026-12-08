"use client";
import { useRef, useState } from "react";
import {
  UploadCloud,
  FileText,
  X,
  LoaderCircle,
  ShieldCheck,
  Check,
  TriangleAlert,
} from "lucide-react";
import {
  ResumeDocumentSchema,
  AssetPayloadSchema,
  cloneDocument,
  uid,
  findField,
  type ResumeDocument,
  type AssetPayload,
} from "@/lib/schema";
import { reconstructPdf, type ExtractedPdf } from "@/lib/import";
import { putAsset } from "@/lib/persistence";
import PdfPreview from "./PdfPreview";
import Paper from "./Paper";

export default function ImportDialog({
  base,
  onClose,
  onImport,
}: {
  base: ResumeDocument;
  onClose: () => void;
  onImport: (d: ResumeDocument) => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"template" | "preserve">("template");
  const [pdf, setPdf] = useState("");
  const [extracted, setExtracted] = useState<ExtractedPdf | null>(null);
  const [review, setReview] = useState<ResumeDocument | null>(null);
  const [assets, setAssets] = useState<AssetPayload[]>([]);
  async function read() {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 12 * 1024 * 1024)
        throw Error(
          "Choose a PDF under 10 MB or a project package under 12 MB.",
        );
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (file.name.toLowerCase().endsWith(".json")) {
        const pkg = JSON.parse(new TextDecoder().decode(bytes));
        const original = ResumeDocumentSchema.parse(pkg.document ?? pkg);
        const d = cloneDocument(original, original.metadata.title);
        const incoming: AssetPayload[] =
          Array.isArray(pkg.assets) && pkg.document ? pkg.assets : [];
        if (
          incoming.some(
            (a) =>
              typeof a.id !== "string" ||
              !["image/png", "image/jpeg"].includes(a.mime) ||
              typeof a.data !== "string" ||
              a.data.length > 8_000_000,
          )
        )
          throw Error("This project contains an invalid image asset.");
        if (incoming.length > 20)
          throw Error("This project contains too many image assets.");
        const validated = incoming.map((a) => AssetPayloadSchema.parse(a));
        if (
          validated.some(
            (a) =>
              !d.assets.some((ref) => ref.id === a.id && ref.mime === a.mime),
          )
        )
          throw Error("An image asset does not match the project references.");
        if (new Set(validated.map((a) => a.id)).size !== validated.length)
          throw Error("This project contains duplicate asset IDs.");
        const replacements = new Map(validated.map((a) => [a.id, uid()]));
        if (d.header.photoAssetId && !replacements.has(d.header.photoAssetId))
          throw Error(
            "This project is missing its photo. Import the complete JSON project with assets.",
          );
        d.assets = d.assets
          .filter((a) => replacements.has(a.id))
          .map((a) => ({ ...a, id: replacements.get(a.id)! }));
        if (d.header.photoAssetId)
          d.header.photoAssetId = replacements.get(d.header.photoAssetId);
        setAssets(
          validated.map((a) => ({ ...a, id: replacements.get(a.id)! })),
        );
        setReview(d);
      } else {
        if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-")
          throw Error("This file is not a valid PDF.");
        const response = await fetch("/api/import", {
          method: "POST",
          headers: { "Content-Type": "application/pdf" },
          body: bytes,
        });
        const result = await response.json();
        if (!response.ok) throw Error(result.error ?? "PDF extraction failed.");
        const data = result as ExtractedPdf;
        setExtracted(data);
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        setPdf(btoa(binary));
        setReview(reconstructPdf(data, file.name, mode, base));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read this file.");
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!review) return;
    setBusy(true);
    try {
      for (const a of assets) await putAsset(a);
      await onImport(ResumeDocumentSchema.parse(review));
      onClose();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not save reconstruction.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className={`modal import-modal ${review ? "review-mode" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
      >
        <header className="modal-heading">
          <div>
            <span className="modal-eyebrow">Bring your experience along</span>
            <h2 id="import-title">
              {review ? "Review editable reconstruction" : "Import a resume"}
            </h2>
            <p>
              {review
                ? "Check the reading order and double-click reconstructed text to correct it before saving."
                : "Turn a PDF into editable content, or reopen an Atelier CV project."}
            </p>
          </div>
          <button
            className="icon-button"
            aria-label="Close import"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        {!review ? (
          <>
            <div
              className={`upload-zone ${file ? "has-file" : ""}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
              }}
            >
              <div className="upload-mark">
                <UploadCloud size={27} />
              </div>
              <h3>
                {file ? file.name : "A fresh start from your existing resume"}
              </h3>
              <p>
                {file
                  ? `${(file.size / 1024).toFixed(0)} KB · Ready to review`
                  : "Drop a PDF or JSON project here"}
              </p>
              <input
                ref={fileRef}
                aria-label="Import a file"
                type="file"
                accept=".pdf,.json,application/pdf,application/json"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <button
                className="subtle-button"
                onClick={() => fileRef.current?.click()}
              >
                {file ? "Choose another file" : "Browse files"}
              </button>
              <small>Machine-readable PDF · up to 10 MB and 10 pages</small>
            </div>
            <div className="import-modes">
              <label className={mode === "template" ? "chosen" : ""}>
                <input
                  type="radio"
                  name="import-mode"
                  value="template"
                  checked={mode === "template"}
                  onChange={() => setMode("template")}
                />
                <div>
                  <strong>Rebuild in this template</strong>
                  <p>
                    Extract your content into a clean, flexible layout.
                    Recommended for reliable editing.
                  </p>
                </div>
              </label>
              <label className={mode === "preserve" ? "chosen" : ""}>
                <input
                  type="radio"
                  name="import-mode"
                  value="preserve"
                  checked={mode === "preserve"}
                  onChange={() => setMode("preserve")}
                />
                <div>
                  <strong>Keep original style hints</strong>
                  <p>
                    Best-effort typography and margins. Complex columns and
                    images require review.
                  </p>
                </div>
              </label>
            </div>
            <div className="import-privacy">
              <ShieldCheck size={17} />
              <p>
                Processed by your own worker. No external upload service.
                Scanned PDFs need OCR and cannot be reconstructed by this
                importer yet.
              </p>
            </div>
            <footer className="modal-footer">
              <button className="subtle-button" onClick={onClose}>
                Cancel
              </button>
              <button
                className="primary-button"
                disabled={!file || busy}
                onClick={() => void read()}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <FileText size={16} />
                )}{" "}
                {busy ? "Extracting text and layout…" : "Review reconstruction"}
              </button>
            </footer>
          </>
        ) : (
          <>
            <div className="review-toolbar">
              <span>
                <Check size={14} />
                {review.sections.length} editable sections
              </span>
              <span>
                {extracted?.pages.length ?? "JSON"}{" "}
                {extracted ? "source pages" : "project"}
              </span>
              <span>
                <TriangleAlert size={14} />
                Review uncertain text and formatting
              </span>
            </div>
            <div className="review-panes">
              {pdf && (
                <div className="review-pane">
                  <h3>
                    Original PDF <span>Reference</span>
                  </h3>
                  <div className="review-preview">
                    <div className="review-scaled">
                      <PdfPreview data={pdf} />
                    </div>
                  </div>
                </div>
              )}
              <div className="review-pane">
                <h3>
                  Editable reconstruction <span>Double-click to edit</span>
                </h3>
                <div className="review-preview">
                  <div className="review-scaled">
                    <Paper
                      doc={review}
                      onFieldChange={(id, text) =>
                        setReview((d) => {
                          if (!d) return d;
                          const copy = structuredClone(d);
                          const f = findField(copy, id);
                          if (f) f.text = text;
                          return copy;
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
            {review.importSource && review.importSource.warnings.length > 0 && (
              <details className="review-warnings">
                <summary>
                  {review.importSource.warnings.length} reconstruction notes
                </summary>
                <ul>
                  {review.importSource.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </details>
            )}
            <footer className="modal-footer">
              <span className="help-text">
                Your current resume is kept as a separate document.
              </span>
              <button
                className="subtle-button"
                onClick={() => {
                  setReview(null);
                  setError("");
                }}
              >
                Back
              </button>
              <button
                className="primary-button"
                disabled={busy}
                onClick={() => void confirm()}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Check size={16} />
                )}
                Use editable reconstruction
              </button>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
