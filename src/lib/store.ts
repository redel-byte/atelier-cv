"use client";
import { create } from "zustand";
import {
  ResumeDocumentSchema,
  findField,
  uid,
  type ResumeDocument,
  type FieldStyle,
} from "./schema";

type Change = { document: ResumeDocument; label: string };
type EditorState = {
  document: ResumeDocument | null;
  selected: string | null;
  past: Change[];
  future: Change[];
  revision: number;
  lastKey: string;
  lastTime: number;
  load: (d: ResumeDocument) => void;
  select: (id: string | null) => void;
  change: (
    label: string,
    fn: (d: ResumeDocument) => void,
    key?: string,
  ) => void;
  field: (id: string, text: string) => void;
  style: (id: string, style: Partial<FieldStyle>) => void;
  undo: () => void;
  redo: () => void;
};
export const useEditor = create<EditorState>((set, get) => ({
  document: null,
  selected: null,
  past: [],
  future: [],
  revision: 0,
  lastKey: "",
  lastTime: 0,
  load: (document) => {
    ResumeDocumentSchema.parse(document);
    set({
      document,
      selected: null,
      past: [],
      future: [],
      revision: get().revision + 1,
      lastKey: "",
    });
  },
  select: (selected) => set({ selected }),
  change: (label, fn, key) => {
    const state = get();
    if (!state.document) return;
    const next = structuredClone(state.document);
    fn(next);
    if (JSON.stringify(next) === JSON.stringify(state.document)) return;
    next.metadata.updatedAt = new Date().toISOString();
    const now = Date.now();
    const merge = !!key && key === state.lastKey && now - state.lastTime < 900;
    set({
      document: next,
      past: merge
        ? state.past
        : [...state.past, { document: state.document, label }].slice(-80),
      future: [],
      revision: state.revision + 1,
      lastKey: key ?? "",
      lastTime: now,
    });
  },
  field: (id, text) =>
    get().change(
      "Edit text",
      (d) => {
        const f = findField(d, id);
        if (f) f.text = text.slice(0, 18000);
      },
      id,
    ),
  style: (id, style) =>
    get().change("Change text style", (d) => {
      const f = findField(d, id);
      if (f) f.style = { ...f.style, ...style };
    }),
  undo: () => {
    const s = get();
    const prev = s.past.at(-1);
    if (!prev || !s.document) return;
    set({
      document: prev.document,
      past: s.past.slice(0, -1),
      future: [{ document: s.document, label: prev.label }, ...s.future],
      revision: s.revision + 1,
      lastKey: "",
    });
  },
  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next || !s.document) return;
    set({
      document: next.document,
      past: [...s.past, { document: s.document, label: next.label }],
      future: s.future.slice(1),
      revision: s.revision + 1,
      lastKey: "",
    });
  },
}));
export function duplicateSection(id: string) {
  useEditor.getState().change("Duplicate section", (d) => {
    const index = d.sections.findIndex((s) => s.id === id);
    if (index < 0) return;
    const copy = structuredClone(d.sections[index]);
    copy.id = uid();
    copy.title.id = uid();
    copy.title.text += " (copie)";
    for (const e of copy.entries) {
      e.id = uid();
      for (const f of [
        e.title,
        e.subtitle,
        e.date,
        e.body,
        ...(e.bullets ?? []),
      ])
        if (f) f.id = uid();
    }
    d.sections.splice(index + 1, 0, copy);
  });
}
