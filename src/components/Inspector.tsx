"use client";
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Bold,
  Italic,
  Link,
  LockKeyhole,
  LockKeyholeOpen,
  Copy,
  Trash2,
  RotateCcw,
  Plus,
  ArrowUp,
  ArrowDown,
  SlidersHorizontal,
} from "lucide-react";
import { useEditor, duplicateSection } from "@/lib/store";
import {
  findField,
  fieldSection,
  newField,
  uid,
  type ResumeDocument,
  type Entry,
} from "@/lib/schema";
import { NumberControl, Toggle, IconButton } from "./Controls";

export function ThemeControls() {
  const doc = useEditor((s) => s.document)!;
  const change = useEditor((s) => s.change);
  return (
    <>
      <div className="property-group">
        <h3>Typography</h3>
        <label className="control-label">
          Font family
          <select
            aria-label="Font family"
            value={doc.theme.fontFamily}
            onChange={(e) =>
              change("Change font", (d) => {
                d.theme.fontFamily = e.target
                  .value as ResumeDocument["theme"]["fontFamily"];
              })
            }
          >
            <option>Latin Modern</option>
            <option>Helvetica</option>
            <option>Times</option>
          </select>
        </label>
        <div className="control-grid">
          <NumberControl
            label="Body size"
            value={doc.theme.fontSizePt}
            min={8}
            max={14}
            step={0.5}
            unit="pt"
            onChange={(n) =>
              change("Change body size", (d) => {
                d.theme.fontSizePt = n;
              })
            }
          />
          <NumberControl
            label="Heading size"
            value={doc.theme.headingSizePt}
            min={10}
            max={24}
            step={0.5}
            unit="pt"
            onChange={(n) =>
              change("Change heading size", (d) => {
                d.theme.headingSizePt = n;
              })
            }
          />
        </div>
        <NumberControl
          label="Line height"
          value={doc.theme.lineHeight}
          min={0.85}
          max={1.7}
          step={0.05}
          unit="×"
          onChange={(n) =>
            change("Change line height", (d) => {
              d.theme.lineHeight = n;
            })
          }
        />
      </div>
      <div className="property-group">
        <h3>Color</h3>
        <label className="color-input">
          <input
            aria-label="Accent color"
            type="color"
            value={doc.theme.accent}
            onChange={(e) =>
              change(
                "Change accent color",
                (d) => {
                  d.theme.accent = e.target.value;
                },
                "accent",
              )
            }
          />
          <span>Accent</span>
          <code>{doc.theme.accent.toUpperCase()}</code>
        </label>
        <div className="color-swatches">
          {[
            "#173B5E",
            "#2F6658",
            "#644887",
            "#3E6DA8",
            "#965441",
            "#242B35",
          ].map((color) => (
            <button
              key={color}
              title={`Use ${color}`}
              aria-label={`Use ${color}`}
              className={doc.theme.accent === color ? "chosen" : ""}
              style={{ background: color }}
              onClick={() =>
                change("Change accent color", (d) => {
                  d.theme.accent = color;
                })
              }
            />
          ))}
        </div>
      </div>
      <div className="property-group">
        <h3>Spacing</h3>
        <div className="control-grid">
          <NumberControl
            label="Before section"
            value={doc.theme.sectionSpacing}
            max={24}
            step={0.5}
            unit="pt"
            onChange={(n) =>
              change("Change section spacing", (d) => {
                d.theme.sectionSpacing = n;
              })
            }
          />
          <NumberControl
            label="After heading"
            value={doc.theme.sectionAfter}
            max={15}
            step={0.5}
            unit="pt"
            onChange={(n) =>
              change("Change heading spacing", (d) => {
                d.theme.sectionAfter = n;
              })
            }
          />
        </div>
        <NumberControl
          label="Between entries"
          value={doc.theme.entrySpacing}
          max={20}
          step={0.5}
          unit="pt"
          onChange={(n) =>
            change("Change entry spacing", (d) => {
              d.theme.entrySpacing = n;
            })
          }
        />
        <button
          className="subtle-button full"
          onClick={() =>
            change("Apply compact density", (d) => {
              d.theme.fontSizePt = 10;
              d.theme.sectionSpacing = 5;
              d.theme.entrySpacing = 2;
            })
          }
        >
          Apply compact spacing
        </button>
      </div>
    </>
  );
}
export default function Inspector({
  seed,
  onNotice,
  textOverride,
}: {
  seed: ResumeDocument;
  onNotice: (s: string) => void;
  textOverride?: {
    fieldId: string;
    text: string;
    onChange: (text: string) => void;
  };
}) {
  const doc = useEditor((s) => s.document)!;
  const id = useEditor((s) => s.selected);
  const change = useEditor((s) => s.change);
  const style = useEditor((s) => s.style);
  const sourceField = id ? findField(doc, id) : undefined;
  const field =
    sourceField && textOverride?.fieldId === id
      ? { ...sourceField, text: textOverride.text }
      : sourceField;
  const section = id ? fieldSection(doc, id) : undefined;
  const node = doc.layout.nodes.find((n) => n.id === section?.id);
  const entry = section?.entries.find(
    (e) =>
      e.id === id ||
      [e.title, e.subtitle, e.date, e.body, ...(e.bullets ?? [])].some(
        (f) => f?.id === id,
      ),
  );
  function addEntry() {
    if (!section) return;
    change("Add entry", (d) => {
      const s = d.sections.find((x) => x.id === section.id)!;
      const kind =
        s.type === "skills"
          ? "skill"
          : s.type === "projects"
            ? "project"
            : s.type === "education"
              ? "education"
              : s.type === "experience"
                ? "experience"
                : "paragraph";
      const e: Entry = { id: uid(), kind, body: newField("Your text here.") };
      if (kind !== "paragraph") {
        e.title = newField(kind === "skill" ? "New category" : "New entry");
        if (kind !== "skill") {
          e.date = newField("");
          e.subtitle = newField("");
        }
      }
      s.entries.push(e);
    });
  }
  return (
    <>
      <div className="inspector-heading">
        <span className="selection-icon">
          <SlidersHorizontal size={16} />
        </span>
        <div>
          <h2>
            {field
              ? "Text properties"
              : section
                ? "Section properties"
                : "Document properties"}
          </h2>
          <p>
            {field
              ? "Fine-tune this text element"
              : section
                ? section.title.text
                : "A strong foundation for your story"}
          </p>
        </div>
      </div>
      <div className="inspector-scroll">
        {field && (
          <>
            <div className="property-group">
              <h3>Content</h3>
              <textarea
                className="field-content"
                aria-label="Selected text"
                data-ai-proposal={
                  textOverride?.fieldId === field.id || undefined
                }
                maxLength={18000}
                value={field.text}
                rows={Math.min(
                  7,
                  Math.max(2, Math.ceil(field.text.length / 32)),
                )}
                onChange={(e) =>
                  textOverride?.fieldId === field.id
                    ? textOverride.onChange(e.target.value)
                    : useEditor.getState().field(field.id, e.target.value)
                }
              />
              <small className="help-text">
                Changes appear on the page immediately.
              </small>
              {field.provenance && (
                <small className="help-text import-confidence">
                  Imported from page {field.provenance.page} ·{" "}
                  {Math.round(field.provenance.confidence * 100)}% confidence.
                  Check against your original PDF.
                </small>
              )}
            </div>
            <div className="property-group">
              <h3>Typography</h3>
              <div className="control-grid">
                <NumberControl
                  label="Font size"
                  value={
                    field.style?.fontSizePt ??
                    (id === doc.header.name.id
                      ? 24.88
                      : id === doc.header.headline.id
                        ? 14.4
                        : section?.title.id === id
                          ? doc.theme.headingSizePt
                          : doc.theme.fontSizePt)
                  }
                  min={6}
                  max={48}
                  step={0.5}
                  unit="pt"
                  onChange={(n) => style(field.id, { fontSizePt: n })}
                />
                <label className="control-label">
                  Color
                  <input
                    type="color"
                    aria-label="Text color"
                    className="text-color"
                    value={field.style?.color ?? "#173B5E"}
                    onChange={(e) => style(field.id, { color: e.target.value })}
                  />
                </label>
              </div>
              <div className="format-toolbar">
                <IconButton
                  icon={Bold}
                  label="Bold"
                  active={field.style?.bold}
                  onClick={() =>
                    style(field.id, {
                      bold: !(
                        field.style?.bold ??
                        (id === doc.header.name.id ||
                          id === section?.title.id ||
                          id === entry?.title?.id ||
                          id === entry?.subtitle?.id)
                      ),
                    })
                  }
                />
                <IconButton
                  icon={Italic}
                  label="Italic"
                  active={field.style?.italic}
                  onClick={() =>
                    style(field.id, {
                      italic: !(
                        field.style?.italic ??
                        (id === entry?.subtitle?.id || id === entry?.date?.id)
                      ),
                    })
                  }
                />
                <span />
                {(
                  [
                    ["left", AlignLeft],
                    ["center", AlignCenter],
                    ["right", AlignRight],
                    ["justify", AlignJustify],
                  ] as const
                ).map(([align, Icon]) => (
                  <IconButton
                    key={align}
                    icon={Icon}
                    label={`Align ${align}`}
                    active={field.style?.align === align}
                    onClick={() => style(field.id, { align })}
                  />
                ))}
              </div>
            </div>
            <div className="property-group">
              <h3>
                <Link size={13} />
                Link
              </h3>
              <input
                className="text-input"
                aria-label="Link target"
                maxLength={2000}
                placeholder="https://example.com"
                value={field.url ?? ""}
                onChange={(e) =>
                  change(
                    "Change link",
                    (d) => {
                      findField(d, field.id)!.url = e.target.value;
                    },
                    `url-${field.id}`,
                  )
                }
              />
              <small className="help-text">
                HTTPS, email and phone links are preserved in PDF.
              </small>
            </div>
            <button
              className="subtle-button full"
              onClick={() =>
                change("Reset field formatting", (d) => {
                  const f = findField(d, field.id)!;
                  delete f.style;
                })
              }
            >
              <RotateCcw size={14} />
              Reset text formatting
            </button>
          </>
        )}
        {section && (
          <div className="property-group">
            <h3>Section layout</h3>
            <Toggle
              label="Show section"
              checked={section.visible}
              onChange={(v) =>
                change("Toggle section visibility", (d) => {
                  d.sections.find((s) => s.id === section.id)!.visible = v;
                })
              }
            />
            <Toggle
              label="Lock position"
              checked={node?.locked ?? section.locked}
              onChange={(v) =>
                change("Toggle position lock", (d) => {
                  d.sections.find((s) => s.id === section.id)!.locked = v;
                  const n = d.layout.nodes.find((n) => n.id === section.id);
                  if (n) n.locked = v;
                })
              }
            />
            {doc.layout.mode === "freeform" && node ? (
              <>
                <div className="control-grid">
                  <NumberControl
                    label="X position"
                    value={node.xMm}
                    max={210 - node.widthMm}
                    step={0.5}
                    unit="mm"
                    disabled={node.locked}
                    onChange={(n) =>
                      change("Move section", (d) => {
                        d.layout.nodes.find((n) => n.id === section.id)!.xMm =
                          n;
                      })
                    }
                  />
                  <NumberControl
                    label="Y position"
                    value={node.yMm}
                    max={285}
                    step={0.5}
                    unit="mm"
                    disabled={node.locked}
                    onChange={(n) =>
                      change("Move section", (d) => {
                        d.layout.nodes.find((n) => n.id === section.id)!.yMm =
                          n;
                      })
                    }
                  />
                </div>
                <NumberControl
                  label="Width"
                  value={node.widthMm}
                  min={25}
                  max={210 - node.xMm}
                  step={0.5}
                  unit="mm"
                  disabled={node.locked}
                  onChange={(n) =>
                    change("Resize section", (d) => {
                      d.layout.nodes.find((n) => n.id === section.id)!.widthMm =
                        n;
                    })
                  }
                />
                <small className="help-text">
                  Drag the section handle or use arrow keys. Positions snap to
                  0.5 mm. Free canvas supports one page.
                </small>
              </>
            ) : (
              <>
                <Toggle
                  label="Start on a new page"
                  checked={section.pageBreakBefore ?? false}
                  onChange={(v) =>
                    change("Change page break", (d) => {
                      d.sections.find(
                        (s) => s.id === section.id,
                      )!.pageBreakBefore = v;
                    })
                  }
                />
                <small className="help-text">
                  Structured flow keeps text aligned. Switch to Free canvas to
                  unlock section positions.
                </small>
              </>
            )}
            <div className="button-row">
              <button
                className="subtle-button"
                onClick={() => duplicateSection(section.id)}
              >
                <Copy size={14} />
                Duplicate
              </button>
              <button
                className="subtle-button danger"
                onClick={() =>
                  change("Delete section", (d) => {
                    d.sections = d.sections.filter((s) => s.id !== section.id);
                  })
                }
              >
                <Trash2 size={14} />
                Delete
              </button>
            </div>
            <button className="subtle-button full" onClick={addEntry}>
              <Plus size={14} />
              Add {section.type === "skills" ? "skill row" : "entry"}
            </button>
            {entry && (
              <div className="entry-actions">
                <span>Selected entry</span>
                <div className="button-row">
                  <button
                    className="subtle-button"
                    onClick={() =>
                      change("Move entry up", (d) => {
                        const s = d.sections.find((s) => s.id === section.id)!;
                        const i = s.entries.findIndex((e) => e.id === entry.id);
                        if (i > 0)
                          [s.entries[i - 1], s.entries[i]] = [
                            s.entries[i],
                            s.entries[i - 1],
                          ];
                      })
                    }
                  >
                    <ArrowUp size={14} />
                    Move up
                  </button>
                  <button
                    className="subtle-button"
                    onClick={() =>
                      change("Move entry down", (d) => {
                        const s = d.sections.find((s) => s.id === section.id)!;
                        const i = s.entries.findIndex((e) => e.id === entry.id);
                        if (i < s.entries.length - 1)
                          [s.entries[i], s.entries[i + 1]] = [
                            s.entries[i + 1],
                            s.entries[i],
                          ];
                      })
                    }
                  >
                    <ArrowDown size={14} />
                    Down
                  </button>
                </div>
                <button
                  className="subtle-button danger full"
                  onClick={() =>
                    change("Delete entry", (d) => {
                      const s = d.sections.find((s) => s.id === section.id)!;
                      s.entries = s.entries.filter((e) => e.id !== entry.id);
                    })
                  }
                >
                  <Trash2 size={14} />
                  Delete entry
                </button>
              </div>
            )}
          </div>
        )}
        {!id && (
          <>
            <div className="property-group">
              <h3>Page setup</h3>
              <label className="control-label">
                Paper size
                <select
                  aria-label="Paper size"
                  value={doc.page.format}
                  onChange={(e) =>
                    change("Change paper size", (d) => {
                      d.page.format = e.target.value as "A4" | "Letter";
                    })
                  }
                >
                  <option value="A4">A4 · 210 × 297 mm</option>
                  <option value="Letter">US Letter · 216 × 279 mm</option>
                </select>
              </label>
              <div className="control-grid">
                {(["top", "bottom", "left", "right"] as const).map((side) => (
                  <NumberControl
                    key={side}
                    label={`${side.charAt(0).toUpperCase() + side.slice(1)} margin`}
                    value={doc.page.marginsMm[side]}
                    min={3}
                    max={35}
                    step={0.5}
                    unit="mm"
                    onChange={(n) =>
                      change("Change margins", (d) => {
                        d.page.marginsMm[side] = n;
                      })
                    }
                  />
                ))}
              </div>
            </div>
            <ThemeControls />
            <button
              className="subtle-button full"
              onClick={() => {
                change("Restore template styles", (d) => {
                  d.theme = structuredClone(seed.theme);
                  d.page = structuredClone(seed.page);
                });
                onNotice("Template styles restored.");
              }}
            >
              <RotateCcw size={14} />
              Restore template styles
            </button>
          </>
        )}
        <div className="inspector-note">
          <LockKeyhole size={15} />
          <p>
            <strong>Designed for real documents</strong>Your PDF is typeset with
            LaTeX. Use PDF preview to check the final layout.
          </p>
        </div>
      </div>
    </>
  );
}
