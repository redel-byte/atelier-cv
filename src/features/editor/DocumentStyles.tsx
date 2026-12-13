import { NumberControl } from "@/components/Controls";
import type { ResumeDocument } from "@/lib/schema";
import { useEditor } from "@/lib/store";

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
export function PageSetupControls() {
  const doc = useEditor((state) => state.document)!;
  const change = useEditor((state) => state.change);
  return (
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
  );
}
