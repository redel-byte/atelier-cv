import { useEffect, useState } from "react";
import {
  Check,
  History,
  ImagePlus,
  Layers3,
  LayoutTemplate,
  Palette,
  RefreshCw,
  Save,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { NumberControl, Toggle } from "@/components/Controls";
import Layers from "@/components/Layers";
import { listSnapshots, saveSnapshot, type Snapshot } from "@/lib/persistence";
import { uid, type ResumeDocument } from "@/lib/schema";
import { useEditor } from "@/lib/store";
import { PageSetupControls, ThemeControls } from "./DocumentStyles";

const tools = [
  { id: "content", label: "Content", icon: Layers3 },
  { id: "templates", label: "Templates", icon: LayoutTemplate },
  { id: "styles", label: "Styles", icon: Palette },
  { id: "assets", label: "Assets", icon: ImagePlus },
  { id: "history", label: "History", icon: History },
] as const;

export type EditorTool = (typeof tools)[number]["id"];
export type EditorPanel = EditorTool | "suggestions";

export function EditorToolBar({
  panel,
  onSelect,
}: {
  panel: EditorPanel;
  onSelect: (panel: EditorTool) => void;
}) {
  return (
    <div className="editor-tools" role="group" aria-label="Editor tools">
      {tools.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className="editor-tool"
          title={label}
          aria-label={label}
          aria-pressed={id === panel}
          onClick={() => onSelect(id)}
        >
          <Icon size={17} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

export function EditorTools({
  doc,
  seed,
  panel,
  assetUrl,
  onAdd,
  onChoosePhoto,
  onUploadPhoto,
  onNotice,
}: {
  doc: ResumeDocument;
  seed: ResumeDocument;
  panel: EditorTool;
  assetUrl: string;
  onAdd: () => void;
  onChoosePhoto: () => void;
  onUploadPhoto: (file?: File) => Promise<void>;
  onNotice: (message: string) => void;
}) {
  const past = useEditor((state) => state.past);
  const change = useEditor((state) => state.change);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [snapshotName, setSnapshotName] = useState("");
  useEffect(() => {
    if (panel !== "history") return;
    let active = true;
    void listSnapshots(doc.id)
      .then((items) => {
        if (active) setSnapshots(items);
      })
      .catch(() => {
        if (active) onNotice("Named versions could not be read.");
      });
    return () => {
      active = false;
    };
  }, [doc.id, panel, onNotice]);

  async function addSnapshot() {
    const name =
      snapshotName.trim() ||
      `Version ${new Date().toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}`;
    try {
      await saveSnapshot({
        id: uid(),
        documentId: doc.id,
        name,
        createdAt: new Date().toISOString(),
        document: structuredClone(doc),
      });
      setSnapshots(await listSnapshots(doc.id));
      setSnapshotName("");
      onNotice("Named version saved.");
    } catch {
      onNotice("Could not save the named version.");
    }
  }

  return (
    <>
      {panel === "content" ? (
        <Layers onAdd={onAdd} />
      ) : panel === "styles" ? (
        <>
          <div className="sidebar-heading">
            <div>
              <h2>Styles</h2>
            </div>
            <Palette size={19} />
          </div>
          <div className="sidebar-content">
            <PageSetupControls />
            <ThemeControls />
            <button
              type="button"
              className="subtle-button full"
              onClick={() =>
                change("Restore default styles", (d) => {
                  d.theme = structuredClone(seed.theme);
                })
              }
            >
              Reset styles
            </button>
            <button
              type="button"
              className="subtle-button full"
              onClick={() => {
                change("Restore template styles", (d) => {
                  d.theme = structuredClone(seed.theme);
                  d.page = structuredClone(seed.page);
                });
                onNotice("Template styles restored.");
              }}
            >
              <RefreshCw size={14} />
              Reset page and styles
            </button>
          </div>
        </>
      ) : panel === "templates" ? (
        <>
          <div className="sidebar-heading">
            <div>
              <h2>Templates</h2>
            </div>
          </div>
          <div className="sidebar-content templates-list">
            {(
              [
                {
                  id: "original",
                  name: "French original",
                  description: "Faithful to your starter template",
                },
                {
                  id: "modern",
                  name: "Modern editorial",
                  description: "Sans serif with more breathing room",
                },
                {
                  id: "minimal",
                  name: "Quiet classic",
                  description: "Restrained headings, clean rules",
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                className={`template-choice ${doc.templateId === t.id ? "chosen" : ""}`}
                onClick={() =>
                  change("Apply template", (d) => {
                    d.templateId = t.id;
                    if (t.id === "original")
                      d.theme = structuredClone(seed.theme);
                    if (t.id === "modern") {
                      d.theme.fontFamily = "Helvetica";
                      d.theme.headingSizePt = 12;
                      d.theme.accent = "#173B5E";
                    }
                    if (t.id === "minimal") {
                      d.theme.fontFamily = "Times";
                      d.theme.headingSizePt = 12;
                      d.theme.accent = "#242B35";
                    }
                  })
                }
              >
                <div className={`template-thumb thumb-${t.id}`}>
                  <div className="thumb-name" />
                  <div className="thumb-contact" />
                  {Array.from({ length: 5 }, (_, i) => (
                    <div key={i}>
                      <b />
                      <i />
                      <i />
                    </div>
                  ))}
                  <span>{doc.templateId === t.id && <Check size={16} />}</span>
                </div>
                <strong>{t.name}</strong>
                <small>{t.description}</small>
              </button>
            ))}
          </div>
          <div className="sidebar-tip">
            <p>
              Templates change styling while retaining your content and semantic
              reading order.
            </p>
          </div>
        </>
      ) : panel === "assets" ? (
        <>
          <div className="sidebar-heading">
            <div>
              <h2>Assets</h2>
            </div>
          </div>
          <div className="sidebar-content">
            <div
              className="photo-upload-card"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void onUploadPhoto(e.dataTransfer.files[0]);
              }}
            >
              {assetUrl ? (
                <img src={assetUrl} alt="Uploaded profile" />
              ) : (
                <ImagePlus size={36} />
              )}
              <strong>
                {assetUrl ? "Your profile photo" : "Add a profile photo"}
              </strong>
              <p>PNG or JPEG · up to 6 MB</p>
              <button className="subtle-button" onClick={() => onChoosePhoto()}>
                <Upload size={14} />
                {assetUrl ? "Replace image" : "Upload image"}
              </button>
            </div>
            <Toggle
              label="Show photo"
              checked={doc.header.photoVisible}
              onChange={(v) =>
                change("Toggle photo", (d) => {
                  d.header.photoVisible = v;
                })
              }
            />
            <NumberControl
              label="Photo dimensions"
              value={doc.header.photoSizeMm}
              min={15}
              max={55}
              unit="mm"
              onChange={(n) =>
                change("Resize photo", (d) => {
                  d.header.photoSizeMm = n;
                })
              }
            />
            <label className="control-label">
              Image fit
              <select
                aria-label="Photo fit"
                value={doc.header.photoFit}
                onChange={(e) =>
                  change("Change photo fit", (d) => {
                    d.header.photoFit = e.target.value as "contain" | "cover";
                  })
                }
              >
                <option value="contain">Fit entire image</option>
                <option value="cover">Fill square crop</option>
              </select>
            </label>
            {assetUrl && (
              <button
                className="subtle-button danger full"
                onClick={() =>
                  change("Remove photo", (d) => {
                    delete d.header.photoAssetId;
                    d.assets = [];
                  })
                }
              >
                <X size={14} />
                Remove image
              </button>
            )}
            <div className="help-card">
              <ShieldCheck size={17} />
              <p>
                Images stay in your local workspace and your exported project.
                Include assets when downloading LaTeX source.
              </p>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="sidebar-heading">
            <div>
              <h2>History</h2>
            </div>
          </div>
          <div className="sidebar-content">
            <h3>Named versions</h3>
            <input
              className="text-input"
              placeholder="Name this version…"
              aria-label="Version name"
              value={snapshotName}
              onChange={(e) => setSnapshotName(e.target.value)}
            />
            <button
              className="subtle-button full"
              onClick={() => void addSnapshot()}
            >
              <Save size={14} />
              Save version
            </button>
            {snapshots.length === 0 && (
              <p className="empty-message">
                Save a checkpoint before making a big change.
              </p>
            )}
            {snapshots.map((s) => (
              <div className="snapshot" key={s.id}>
                <History size={15} />
                <div>
                  <strong>{s.name}</strong>
                  <small>{new Date(s.createdAt).toLocaleString()}</small>
                  <button
                    className="text-button"
                    onClick={() => {
                      change("Restore named version", (d) => {
                        Object.assign(d, structuredClone(s.document));
                      });
                      onNotice("Version restored. You can undo this change.");
                    }}
                  >
                    Restore version
                  </button>
                </div>
              </div>
            ))}
            <h3 className="history-heading">Session changes</h3>
            {[...past]
              .reverse()
              .slice(0, 15)
              .map((c, i) => (
                <div className="history-change" key={i}>
                  <span />
                  <p>{c.label}</p>
                </div>
              ))}
            {!past.length && (
              <p className="empty-message">Your edits will appear here.</p>
            )}
          </div>
        </>
      )}
    </>
  );
}
