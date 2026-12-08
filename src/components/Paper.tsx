"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { GripVertical, ImagePlus, LockKeyhole } from "lucide-react";
import { useEditor } from "@/lib/store";
import { getAsset } from "@/lib/persistence";
import type { Field, Entry, Section, ResumeDocument } from "@/lib/schema";
const FieldChangeContext = createContext<
  ((id: string, text: string) => void) | null
>(null);
const ReviewContext = createContext<{
  editableFieldIds?: string[];
  readOnlyLayout?: boolean;
  proposedFieldId?: string;
}>({});

function Editable({
  field,
  className = "",
  placeholder = "Click to edit",
  locked = false,
}: {
  field: Field;
  className?: string;
  placeholder?: string;
  locked?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [editing, setEditing] = useState(false);
  const selected = useEditor((s) => s.selected === field.id);
  const select = useEditor((s) => s.select);
  const updateDefault = useEditor((s) => s.field);
  const updateOverride = useContext(FieldChangeContext);
  const review = useContext(ReviewContext);
  const readOnly =
    locked ||
    (review.editableFieldIds !== undefined &&
      !review.editableFieldIds.includes(field.id));
  const update = updateOverride ?? updateDefault;
  useEffect(() => {
    if (ref.current && ref.current.textContent !== field.text) {
      const focused = document.activeElement === ref.current;
      ref.current.textContent = field.text;
      if (focused) {
        const range = document.createRange();
        range.selectNodeContents(ref.current);
        range.collapse(false);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
      }
    }
  }, [field.text, editing]);
  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      const range = document.createRange();
      range.selectNodeContents(ref.current!);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    }
  }, [editing]);
  const st = field.style;
  const style: CSSProperties = {
    fontSize: st?.fontSizePt ? `${st.fontSizePt}pt` : undefined,
    fontWeight: st?.bold === undefined ? undefined : st.bold ? 700 : 400,
    fontStyle:
      st?.italic === undefined ? undefined : st.italic ? "italic" : "normal",
    color: st?.color,
    textAlign: st?.align,
    lineHeight: st?.lineHeight,
    display: st?.align ? "block" : undefined,
  };
  return (
    <span
      ref={ref}
      data-field={field.id}
      data-ai-proposal={review.proposedFieldId === field.id || undefined}
      data-confidence={field.provenance?.confidence}
      title={
        field.provenance
          ? `Extracted from page ${field.provenance.page} · ${Math.round(field.provenance.confidence * 100)}% confidence`
          : undefined
      }
      data-placeholder={placeholder}
      role="textbox"
      aria-label={placeholder}
      aria-multiline={false}
      aria-readonly={readOnly}
      tabIndex={readOnly ? -1 : 0}
      className={`editable ${className} ${selected ? "is-selected" : ""} ${editing ? "is-editing" : ""} ${field.provenance && field.provenance.confidence < 0.8 ? "uncertain" : ""}`}
      style={style}
      contentEditable={editing && !readOnly}
      suppressContentEditableWarning
      onClick={(e) => {
        e.stopPropagation();
        select(field.id);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (!readOnly) setEditing(true);
      }}
      onFocus={() => select(field.id)}
      onInput={(e) => update(field.id, e.currentTarget.innerText)}
      onBlur={() => setEditing(false)}
      onPaste={(e) => {
        e.preventDefault();
        document.execCommand(
          "insertText",
          false,
          e.clipboardData.getData("text/plain"),
        );
      }}
      onKeyDown={(e) => {
        if (!readOnly && !editing && (e.key === "Enter" || e.key === "F2")) {
          e.preventDefault();
          setEditing(true);
        } else if (
          editing &&
          (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey))
        ) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (editing && !(e.ctrlKey || e.metaKey)) e.stopPropagation();
      }}
    />
  );
}
export function EntryView({
  entry,
  sectionId,
}: {
  entry: Entry;
  sectionId: string;
}) {
  return (
    <div className={`resume-entry entry-${entry.kind}`} data-entry={entry.id}>
      {entry.kind === "skill" ? (
        <>
          {entry.title ? (
            <Editable
              field={entry.title}
              className="skill-label"
              placeholder="Skill category"
            />
          ) : (
            <span />
          )}
          {entry.body ? (
            <Editable
              field={entry.body}
              className="skill-value"
              placeholder="Skills"
            />
          ) : (
            <span />
          )}
        </>
      ) : (
        <>
          {(entry.title || entry.date) && (
            <div className="entry-heading">
              {entry.title && (
                <Editable
                  field={entry.title}
                  className="entry-title"
                  placeholder="Entry title"
                />
              )}
              {entry.date && (
                <Editable
                  field={entry.date}
                  className="entry-date"
                  placeholder="Dates"
                />
              )}
            </div>
          )}
          {entry.subtitle && (
            <div className="entry-subtitle">
              <Editable
                field={entry.subtitle}
                placeholder="Technologies or organization"
              />
            </div>
          )}
          {entry.body && (
            <div className="entry-body">
              <Editable
                field={entry.body}
                placeholder={`${entry.kind === "paragraph" ? "Paragraph" : "Description"}`}
              />
            </div>
          )}
          {entry.bullets?.map((f) => (
            <div key={f.id} className="entry-bullet">
              • <Editable field={f} placeholder="Bullet point" />
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function SectionView({
  section,
  doc,
}: {
  section: Section;
  doc: ResumeDocument;
}) {
  const selected = useEditor((s) => s.selected === section.id);
  const select = useEditor((s) => s.select);
  const change = useEditor((s) => s.change);
  const node = doc.layout.nodes.find((n) => n.id === section.id);
  const review = useContext(ReviewContext);
  const free = doc.layout.mode === "freeform";
  const style: CSSProperties =
    free && node
      ? {
          position: "absolute",
          left: `${node.xMm}mm`,
          top: `${node.yMm}mm`,
          width: `${node.widthMm}mm`,
        }
      : { breakBefore: section.pageBreakBefore ? "page" : undefined };
  function drag(e: PointerEvent<HTMLButtonElement>) {
    if (review.readOnlyLayout || !free || !node || node.locked) return;
    e.preventDefault();
    e.stopPropagation();
    select(section.id);
    const startX = e.clientX,
      startY = e.clientY,
      initialX = node.xMm,
      initialY = node.yMm;
    const ratio =
      (e.currentTarget.closest(".paper")?.getBoundingClientRect().width ??
        794) / (doc.page.format === "A4" ? 210 : 215.9);
    e.currentTarget.setPointerCapture(e.pointerId);
    const target = e.currentTarget;
    const move = (event: globalThis.PointerEvent) => {
      const x =
        Math.round((initialX + (event.clientX - startX) / ratio) * 2) / 2;
      const y =
        Math.round((initialY + (event.clientY - startY) / ratio) * 2) / 2;
      change(
        "Move section",
        (d) => {
          const n = d.layout.nodes.find((n) => n.id === section.id);
          if (n) {
            n.xMm = Math.max(0, Math.min(210 - n.widthMm, x));
            n.yMm = Math.max(0, Math.min(285, y));
          }
        },
        `drag-${section.id}`,
      );
    };
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
  }
  return (
    <section
      data-section={section.id}
      className={`resume-section ${selected ? "section-selected" : ""} ${section.pageBreakBefore ? "break-before" : ""}`}
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        select(section.id);
      }}
    >
      <div className="section-handle">
        <button
          title={free ? "Drag section" : "Select section"}
          aria-label={`Select ${section.title.text}`}
          onPointerDown={drag}
          onClick={() => select(section.id)}
        >
          {(free ? node?.locked : section.locked) ? (
            <LockKeyhole size={12} />
          ) : (
            <GripVertical size={14} />
          )}
        </button>
        <span>{section.title.text}</span>
      </div>
      <h2
        style={{
          fontSize: section.style?.fontSizePt
            ? `${section.style.fontSizePt}pt`
            : undefined,
          color: section.style?.color,
        }}
      >
        <Editable field={section.title} placeholder="Section heading" />
      </h2>
      <div className={section.type === "skills" ? "skills-table" : ""}>
        {section.entries.map((entry) => (
          <EntryView key={entry.id} entry={entry} sectionId={section.id} />
        ))}
      </div>
    </section>
  );
}

export default function Paper({
  doc,
  grid = false,
  onPhoto,
  onHeight,
  onFieldChange,
  paperId,
  editableFieldIds,
  readOnlyLayout = false,
  proposedFieldId,
}: {
  doc: ResumeDocument;
  grid?: boolean;
  onPhoto?: () => void;
  onHeight?: (h: number) => void;
  onFieldChange?: (id: string, text: string) => void;
  paperId?: string;
  editableFieldIds?: string[];
  readOnlyLayout?: boolean;
  proposedFieldId?: string;
}) {
  const select = useEditor((s) => s.select);
  const [photo, setPhoto] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    setPhoto("");
    if (doc.header.photoAssetId)
      void getAsset(doc.header.photoAssetId).then((a) => {
        if (active && a) setPhoto(`data:${a.mime};base64,${a.data}`);
      });
    return () => {
      active = false;
    };
  }, [doc.header.photoAssetId]);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(() =>
      onHeight?.(ref.current!.scrollHeight),
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [onHeight]);
  const theme = doc.theme;
  const width = doc.page.format === "A4" ? 210 : 215.9;
  const minHeight = doc.page.format === "A4" ? 297 : 279.4;
  const css = {
    "--accent": theme.accent,
    "--section-before": `${theme.sectionSpacing}pt`,
    "--section-after": `${theme.sectionAfter}pt`,
    "--entry-spacing": `${theme.entrySpacing}pt`,
    "--heading-size": `${theme.headingSizePt}pt`,
    width: `${width}mm`,
    minHeight: `${minHeight}mm`,
    fontFamily:
      theme.fontFamily === "Latin Modern"
        ? "Latin Modern, Georgia, serif"
        : theme.fontFamily === "Helvetica"
          ? "Arial, sans-serif"
          : "Times New Roman, serif",
    fontSize: `${theme.fontSizePt}pt`,
    lineHeight: theme.lineHeight * 1.236,
    padding: `${doc.page.marginsMm.top}mm ${doc.page.marginsMm.right}mm ${doc.page.marginsMm.bottom}mm ${doc.page.marginsMm.left}mm`,
  } as CSSProperties;
  return (
    <ReviewContext.Provider
      value={{ editableFieldIds, readOnlyLayout, proposedFieldId }}
    >
      <FieldChangeContext.Provider value={onFieldChange ?? null}>
        <div
          ref={ref}
          id={
            paperId ?? (onFieldChange ? "import-review-paper" : "resume-paper")
          }
          className={`paper template-${doc.templateId} ${grid ? "show-grid" : ""} ${doc.layout.mode === "freeform" ? "freeform" : ""}`}
          style={css}
          onClick={() => select(null)}
        >
          <header data-section={doc.header.id} className="resume-header">
            <div className="header-text">
              <div className="resume-name">
                <Editable field={doc.header.name} placeholder="Full name" />
              </div>
              <div className="resume-headline">
                <Editable field={doc.header.headline} placeholder="Job title" />
              </div>
              <div className="resume-contacts">
                {doc.header.contacts.map((f, i) => (
                  <span key={f.id}>
                    <Editable field={f} placeholder={`Contact ${i + 1}`} />
                    {i % 2 === 0 && i < doc.header.contacts.length - 1 ? (
                      <span className="contact-divider"> | </span>
                    ) : i < doc.header.contacts.length - 1 ? (
                      <br />
                    ) : null}
                  </span>
                ))}
              </div>
            </div>
            {doc.header.photoVisible && (
              <button
                aria-label={
                  readOnlyLayout
                    ? "Profile photo preview"
                    : "Upload profile photo"
                }
                disabled={readOnlyLayout}
                className="resume-photo"
                onClick={(e) => {
                  e.stopPropagation();
                  onPhoto?.();
                }}
                style={{
                  width: `${doc.header.photoSizeMm}mm`,
                  height: `${doc.header.photoSizeMm}mm`,
                }}
              >
                {photo ? (
                  <img
                    src={photo}
                    alt="Profile"
                    style={{ objectFit: doc.header.photoFit }}
                  />
                ) : (
                  <>
                    <span className="photo-icon">
                      <ImagePlus size={18} />
                    </span>
                    <span>Photo</span>
                  </>
                )}
              </button>
            )}
          </header>
          {doc.sections
            .filter((s) => s.visible)
            .map((s) => (
              <SectionView key={s.id} section={s} doc={doc} />
            ))}
        </div>
      </FieldChangeContext.Provider>
    </ReviewContext.Provider>
  );
}
