"use client";
import { useState } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  LockKeyhole,
  LockKeyholeOpen,
  Eye,
  EyeOff,
  Type,
  UserRound,
  Plus,
  Search,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { useEditor } from "@/lib/store";
import { allFields, type Section, type Entry } from "@/lib/schema";
import { IconButton } from "./Controls";

function EntryRow({
  entry,
  section,
  index,
}: {
  entry: Entry;
  section: Section;
  index: number;
}) {
  const select = useEditor((s) => s.select);
  const selected = useEditor((s) => s.selected);
  const change = useEditor((s) => s.change);
  const sort = useSortable({ id: entry.id });
  const fields = [
    entry.title,
    entry.subtitle,
    entry.date,
    entry.body,
    ...(entry.bullets ?? []),
  ].filter(Boolean);
  const [open, setOpen] = useState(false);
  function move(delta: number) {
    change("Reorder entry", (d) => {
      const s = d.sections.find((s) => s.id === section.id);
      if (s) s.entries = arrayMove(s.entries, index, index + delta);
    });
  }
  return (
    <div
      ref={sort.setNodeRef}
      style={{
        transform: CSS.Transform.toString(sort.transform),
        transition: sort.transition,
      }}
      className="layer-entry"
    >
      <div
        className={`layer-row entry-row ${fields.some((f) => f?.id === selected) || selected === entry.id ? "selected" : ""}`}
      >
        <button
          className="tree-toggle"
          aria-label={`Expand entry ${index + 1}`}
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </button>
        <button
          className="layer-drag"
          aria-label={`Drag entry ${index + 1}`}
          {...sort.attributes}
          {...sort.listeners}
        >
          <GripVertical size={12} />
        </button>
        <button
          className="layer-name"
          onClick={() => select((entry.title ?? entry.body)!.id)}
        >
          {entry.title?.text || entry.body?.text || "Empty entry"}
        </button>
        <div className="layer-quick">
          <IconButton
            icon={ArrowUp}
            label={`Move entry ${index + 1} up`}
            disabled={index === 0}
            onClick={() => move(-1)}
          />
          <IconButton
            icon={ArrowDown}
            label={`Move entry ${index + 1} down`}
            disabled={index === section.entries.length - 1}
            onClick={() => move(1)}
          />
        </div>
      </div>
      {open &&
        fields.map((f) => (
          <button
            key={f!.id}
            className={`layer-field ${selected === f!.id ? "selected" : ""}`}
            onClick={() => select(f!.id)}
          >
            <Type size={11} />
            <span>{f!.text || "Empty field"}</span>
          </button>
        ))}
    </div>
  );
}
function SectionRow({
  section,
  index,
  filter,
}: {
  section: Section;
  index: number;
  filter: string;
}) {
  const [open, setOpen] = useState(false);
  const select = useEditor((s) => s.select);
  const selected = useEditor((s) => s.selected);
  const change = useEditor((s) => s.change);
  const sort = useSortable({ id: section.id });
  return (
    <div
      ref={sort.setNodeRef}
      style={{
        transform: CSS.Transform.toString(sort.transform),
        transition: sort.transition,
        opacity: sort.isDragging ? 0.5 : 1,
      }}
      className={`layer-section ${!section.visible ? "hidden-layer" : ""}`}
    >
      <div className={`layer-row ${selected === section.id ? "selected" : ""}`}>
        <button
          className="tree-toggle"
          aria-label={`Expand ${section.title.text}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
        <button
          className="layer-drag"
          aria-label={`Drag ${section.title.text}`}
          {...sort.attributes}
          {...sort.listeners}
        >
          <GripVertical size={13} />
        </button>
        <button className="layer-name" onClick={() => select(section.id)}>
          <span>{section.title.text}</span>
        </button>
        <span className="layer-count">{section.entries.length}</span>
        <button
          className="layer-status"
          title={section.visible ? "Hide section" : "Show section"}
          aria-label={`${section.visible ? "Hide" : "Show"} ${section.title.text}`}
          onClick={() =>
            change("Toggle section visibility", (d) => {
              d.sections[index].visible = !section.visible;
            })
          }
        >
          {section.visible ? <Eye size={13} /> : <EyeOff size={13} />}
        </button>
      </div>
      {(open || filter) && (
        <div className="layer-children">
          <button
            className={`layer-field ${selected === section.title.id ? "selected" : ""}`}
            onClick={() => select(section.title.id)}
          >
            <Type size={12} />
            <span>Section heading</span>
          </button>
          <SortableContext
            items={section.entries.map((e) => e.id)}
            strategy={verticalListSortingStrategy}
          >
            {section.entries.map((entry, i) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                section={section}
                index={i}
              />
            ))}
          </SortableContext>
        </div>
      )}
    </div>
  );
}
export default function Layers({ onAdd }: { onAdd: () => void }) {
  const doc = useEditor((s) => s.document)!;
  const selected = useEditor((s) => s.selected);
  const select = useEditor((s) => s.select);
  const change = useEditor((s) => s.change);
  const [filter, setFilter] = useState("");
  const [headerOpen, setHeaderOpen] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  function end(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    change("Reorder layers", (d) => {
      const from = d.sections.findIndex((s) => s.id === active.id);
      const target = d.sections.findIndex(
        (s) =>
          s.id === over.id || s.entries.some((entry) => entry.id === over.id),
      );
      if (from >= 0 && target >= 0)
        d.sections = arrayMove(d.sections, from, target);
      else {
        const section = d.sections.find((s) =>
          s.entries.some((x) => x.id === active.id),
        );
        if (!section) return;
        const a = section.entries.findIndex((x) => x.id === active.id);
        const b = section.entries.findIndex((x) => x.id === over.id);
        if (b >= 0) section.entries = arrayMove(section.entries, a, b);
      }
    });
  }
  return (
    <>
      <div className="sidebar-heading">
        <div>
          <h2>Content</h2>
          <p>Your story, layer by layer.</p>
        </div>
        <IconButton icon={Plus} label="Add section" onClick={onAdd} />
      </div>
      <div className="document-card">
        <div className="mini-paper">
          <i />
          <b />
          <i />
          <i />
          <b />
          <i />
          <i />
        </div>
        <div>
          <strong>Classic A4 example</strong>
          <span>A4 · LaTeX template</span>
          <small>Fictional content · ready to edit</small>
        </div>
      </div>
      <label className="search-box">
        <Search size={15} />
        <input
          aria-label="Search layers"
          placeholder="Find a layer…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <kbd>⌕</kbd>
      </label>
      <div className="layer-list-heading">
        <span>Document layers</span>
        <span>{allFields(doc).length} fields</span>
      </div>
      <div className="layers-scroll">
        <div className="layer-header">
          <div className="layer-row">
            <button
              className="tree-toggle"
              aria-label="Expand header"
              onClick={() => setHeaderOpen(!headerOpen)}
            >
              {headerOpen ? (
                <ChevronDown size={13} />
              ) : (
                <ChevronRight size={13} />
              )}
            </button>
            <UserRound size={15} />
            <button
              className="layer-name"
              onClick={() => select(doc.header.name.id)}
            >
              Personal details
            </button>
            <LockKeyhole size={12} />
          </div>
          {headerOpen &&
            [doc.header.name, doc.header.headline, ...doc.header.contacts].map(
              (f) => (
                <button
                  key={f.id}
                  className={`layer-field ${selected === f.id ? "selected" : ""}`}
                  onClick={() => select(f.id)}
                >
                  <Type size={12} />
                  <span>{f.text}</span>
                </button>
              ),
            )}
        </div>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={end}
        >
          <SortableContext
            items={doc.sections.map((s) => s.id)}
            strategy={verticalListSortingStrategy}
          >
            {doc.sections
              .map((s, i) => ({ s, i }))
              .filter(
                ({ s }) =>
                  !filter ||
                  JSON.stringify(s)
                    .toLocaleLowerCase()
                    .includes(filter.toLocaleLowerCase()),
              )
              .map(({ s, i }) => (
                <SectionRow key={s.id} section={s} index={i} filter={filter} />
              ))}
          </SortableContext>
        </DndContext>
        <button className="add-section" onClick={onAdd}>
          <Plus size={15} />
          Add a section
        </button>
      </div>
      <div className="sidebar-tip">
        <span className="tip-symbol">⌘</span>
        <p>
          <strong>Make it yours</strong>Double-click any text on the page to
          edit. Drag layers to change their order.
        </p>
      </div>
    </>
  );
}
