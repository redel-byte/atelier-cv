import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Plus, X } from "lucide-react";
import { IconButton } from "@/components/Controls";
import ImportDialog from "@/components/ImportDialog";
import PdfPreview from "@/components/PdfPreview";
import type { CompileResult } from "@/lib/compile-client";
import { newField, uid, type ResumeDocument, type Section } from "@/lib/schema";
import { useEditor } from "@/lib/store";

export type StudioModal = "import" | "add" | "shortcuts" | "compare" | null;
const focusable =
  'button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],summary,[tabindex="0"]';

export function StudioDialogs({
  modal,
  doc,
  onClose,
  onImport,
  comparison: compare,
  comparing: compareBusy,
}: {
  modal: StudioModal;
  doc: ResumeDocument;
  onClose: () => void;
  onImport: (document: ResumeDocument) => Promise<void>;
  comparison: { before: CompileResult; after: CompileResult } | null;
  comparing: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const change = useEditor((state) => state.change);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<Section["type"]>("custom");
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement;
    const frame = requestAnimationFrame(() => {
      const root = ref.current;
      (
        root?.querySelector<HTMLElement>("[data-dialog-initial-focus]") ??
        root?.querySelector<HTMLElement>(focusable)
      )?.focus();
    });
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const root = ref.current;
      if (!root) return;
      const items = Array.from(
        root.querySelectorAll<HTMLElement>(focusable),
      ).filter(
        (element) =>
          element.tabIndex >= 0 && element.getClientRects().length > 0,
      );
      if (!items.length) return;
      const first = items[0],
        last = items.at(-1)!;
      if (
        !root.contains(document.activeElement) ||
        document.activeElement === (e.shiftKey ? first : last)
      ) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, [modal]);

  function addSection() {
    if (!newTitle.trim()) return;
    change("Add section", (d) => {
      d.sections.push({
        id: uid(),
        type: newType,
        title: newField(newTitle.trim()),
        visible: true,
        locked: true,
        entries: [
          {
            id: uid(),
            kind: newType === "skills" ? "skill" : "paragraph",
            ...(newType === "skills" ? { title: newField("Category") } : {}),
            body: newField("Your experience, in your own words."),
          },
        ],
      });
    });
    setNewTitle("");
    onClose();
  }

  return (
    <div ref={ref}>
      {modal === "import" ? (
        <ImportDialog base={doc} onClose={onClose} onImport={onImport} />
      ) : (
        modal && (
          <div className="modal-backdrop">
            <section
              className={`modal ${modal === "compare" ? "compare-modal" : ""} `}
              role="dialog"
              aria-modal="true"
              aria-labelledby="modal-title"
            >
              <header className="modal-heading">
                <div>
                  <h2 id="modal-title">
                    {modal === "add"
                      ? "Add a section"
                      : modal === "shortcuts"
                        ? "Keyboard shortcuts"
                        : "Original and tailored"}
                  </h2>
                  {modal === "compare" && (
                    <p>Both previews are compiled with LaTeX.</p>
                  )}
                </div>
                <IconButton icon={X} label="Close dialog" onClick={onClose} />
              </header>
              {modal === "add" ? (
                <>
                  <label className="control-label">
                    Section title
                    <input
                      data-dialog-initial-focus
                      className="text-input"
                      aria-label="New section title"
                      maxLength={200}
                      placeholder="e.g. Certifications"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") addSection();
                      }}
                    />
                  </label>
                  <label className="control-label">
                    Content type
                    <select
                      aria-label="Section type"
                      value={newType}
                      onChange={(e) =>
                        setNewType(e.target.value as Section["type"])
                      }
                    >
                      <option value="custom">Custom text section</option>
                      <option value="skills">Skills and categories</option>
                      <option value="certificates">Certifications</option>
                      <option value="volunteering">Volunteering</option>
                      <option value="references">References</option>
                    </select>
                  </label>
                  <footer className="modal-footer">
                    <button className="subtle-button" onClick={onClose}>
                      Cancel
                    </button>
                    <button
                      className="primary-button"
                      disabled={!newTitle.trim()}
                      onClick={addSection}
                    >
                      <Plus size={15} />
                      Add section
                    </button>
                  </footer>
                </>
              ) : modal === "shortcuts" ? (
                <div className="shortcuts">
                  {[
                    ["Edit selected text", "Enter / F2"],
                    ["Edit text on the page", "Double-click"],
                    ["Undo", "Ctrl / ⌘ + Z"],
                    ["Redo", "Ctrl / ⌘ + Shift + Z"],
                    ["Save locally", "Ctrl / ⌘ + S"],
                    ["Zoom in / out", "Ctrl / ⌘ + + / −"],
                    ["Zoom on the resume", "Mouse wheel"],
                    ["Pan around the resume", "Middle-button drag"],
                    ["Move unlocked section", "Arrow keys"],
                    ["Move by 5 mm", "Shift + Arrow"],
                    ["Delete selected section", "Delete"],
                    ["Exit editing / close dialog", "Esc"],
                    ["Keyboard sort a layer", "Space, arrows, Space"],
                  ].map(([label, key]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <kbd>{key}</kbd>
                    </div>
                  ))}
                </div>
              ) : modal === "compare" ? (
                <>
                  {compareBusy ? (
                    <div className="compare-loading">
                      <LoaderCircle className="spin" />
                      <p>Compiling both versions…</p>
                    </div>
                  ) : compare ? (
                    <div className="comparison-panes">
                      <div>
                        <h3>
                          Original <span>{compare.before.pages} pages</span>
                        </h3>
                        <div className="comparison-paper">
                          <PdfPreview data={compare.before.pdf} width={500} />
                        </div>
                      </div>
                      <div>
                        <h3>
                          Tailored <span>{compare.after.pages} pages</span>
                        </h3>
                        <div className="comparison-paper">
                          <PdfPreview data={compare.after.pdf} width={500} />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="alert error">
                      Could not compile the comparison. Check the worker and try
                      again.
                    </p>
                  )}
                </>
              ) : null}
            </section>
          </div>
        )
      )}
    </div>
  );
}
