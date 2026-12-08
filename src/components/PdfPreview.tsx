"use client";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";

export default function PdfPreview({
  data,
  width = 794,
  onPages,
}: {
  data: string;
  width?: number;
  onPages?: (n: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [rendering, setRendering] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let pdf: PDFDocumentProxy | undefined;
    let task:
      ReturnType<(typeof import("pdfjs-dist"))["getDocument"]> | undefined;
    const renders: { cancel: () => void }[] = [];
    async function run() {
      setRendering(true);
      try {
        const lib = await import("pdfjs-dist");
        lib.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        task = lib.getDocument({ data: bytes });
        pdf = await task.promise;
        if (cancelled) return;
        onPages?.(pdf.numPages);
        const host = root.current;
        if (!host) return;
        const nextHost = document.createElement("div");
        setError("");
        for (let n = 1; n <= pdf.numPages; n++) {
          if (cancelled) return;
          const page = await pdf.getPage(n);
          const unit = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: width / unit.width });
          const wrapper = document.createElement("div");
          wrapper.className = "pdf-page";
          wrapper.style.setProperty(
            "--total-scale-factor",
            String(viewport.scale),
          );
          wrapper.style.setProperty("--scale-round-x", "1px");
          wrapper.style.setProperty("--scale-round-y", "1px");
          wrapper.style.width = `${width}px`;
          wrapper.style.height = `${viewport.height}px`;
          const canvas = document.createElement("canvas");
          const ratio = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.floor(viewport.width * ratio);
          canvas.height = Math.floor(viewport.height * ratio);
          canvas.style.width = `${width}px`;
          canvas.style.height = `${viewport.height}px`;
          wrapper.append(canvas);
          nextHost.append(wrapper);
          const context = canvas.getContext("2d");
          if (!context) throw Error("Canvas rendering is unavailable.");
          const render = page.render({
            canvasContext: context,
            canvas,
            viewport,
            transform: [ratio, 0, 0, ratio, 0, 0],
          });
          renders.push(render);
          await render.promise;
          if (cancelled) return;
          const content = await page.getTextContent();
          const layer = document.createElement("div");
          layer.className = "textLayer";
          layer.style.setProperty("--scale-factor", String(viewport.scale));
          wrapper.append(layer);
          const textLayer = new lib.TextLayer({
            textContentSource: content,
            container: layer,
            viewport,
          });
          renders.push(textLayer);
          await textLayer.render();
          const annotations = await page.getAnnotations();
          for (const a of annotations) {
            if (
              a.subtype !== "Link" ||
              !a.url ||
              !/^https?:|^mailto:|^tel:/.test(a.url)
            )
              continue;
            const [x1, y1] = viewport.convertToViewportPoint(
              a.rect[0],
              a.rect[1],
            );
            const [x2, y2] = viewport.convertToViewportPoint(
              a.rect[2],
              a.rect[3],
            );
            const link = document.createElement("a");
            link.className = "pdf-link";
            link.href = a.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.setAttribute("aria-label", a.url);
            Object.assign(link.style, {
              left: `${Math.min(x1, x2)}px`,
              top: `${Math.min(y1, y2)}px`,
              width: `${Math.abs(x2 - x1)}px`,
              height: `${Math.abs(y2 - y1)}px`,
            });
            wrapper.append(link);
          }
          if (cancelled) return;
          if (n === 1) host.replaceChildren(nextHost);
        }
      } catch (e) {
        if (!cancelled)
          setError(
            e instanceof Error ? e.message : "Could not display this PDF.",
          );
      } finally {
        if (!cancelled) setRendering(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
      for (const r of renders) r.cancel();
      void task?.destroy();
    };
  }, [data, width, onPages]);
  return (
    <div className="pdf-preview">
      {rendering && (
        <span className="pdf-render-status" role="status">
          Updating preview…
        </span>
      )}
      {error && (
        <div role="alert" className="alert error">
          {error}
        </div>
      )}
      <div ref={root} />
    </div>
  );
}
