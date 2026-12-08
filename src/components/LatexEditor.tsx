"use client";
import { useEffect, useRef } from "react";
import { EditorView, basicSetup } from "codemirror";
import { EditorState, Prec } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import {
  undo,
  redo,
  indentWithTab,
  isolateHistory,
  undoDepth,
  redoDepth,
} from "@codemirror/commands";
import { StreamLanguage } from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";

export default function LatexEditor({
  value,
  onChange,
  onCompile,
  onHistoryChange,
  line,
}: {
  value: string;
  onChange: (text: string) => void;
  onCompile: () => void;
  onHistoryChange: (history: { undo: boolean; redo: boolean }) => void;
  line?: { number: number; serial: number };
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const changeRef = useRef(onChange);
  const compileRef = useRef(onCompile);
  const historyRef = useRef(onHistoryChange);
  changeRef.current = onChange;
  compileRef.current = onCompile;
  historyRef.current = onHistoryChange;
  useEffect(() => {
    if (!host.current) return;
    let previousHistory = { undo: false, redo: false };
    const reportHistory = (state: EditorState) => {
      const next = { undo: undoDepth(state) > 0, redo: redoDepth(state) > 0 };
      if (
        next.undo !== previousHistory.undo ||
        next.redo !== previousHistory.redo
      ) {
        previousHistory = next;
        historyRef.current(next);
      }
    };
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          StreamLanguage.define(stex),
          Prec.highest(
            keymap.of([
              {
                key: "Mod-Enter",
                run: () => {
                  compileRef.current();
                  return true;
                },
              },
              indentWithTab,
            ]),
          ),
          EditorView.contentAttributes.of({
            role: "textbox",
            "aria-label": "LaTeX source code",
            "aria-multiline": "true",
            spellcheck: "false",
          }),
          EditorState.transactionFilter.of((transaction) =>
            transaction.newDoc.length > 512000 ? [] : transaction,
          ),
          EditorView.updateListener.of((update) => {
            if (update.docChanged)
              changeRef.current(update.state.doc.toString());
            reportHistory(update.state);
          }),
          EditorView.theme({
            "&": { height: "100%", fontSize: "13px" },
            ".cm-scroller": {
              overflow: "auto",
              fontFamily: 'Consolas, "Cascadia Code", monospace',
              lineHeight: "1.75",
            },
            ".cm-content": { padding: "16px 0", minHeight: "100%" },
            ".cm-line": { padding: "0 18px" },
            ".cm-gutters": {
              backgroundColor: "#f5f8fc",
              color: "#94a3b8",
              borderRight: "1px solid #e6edf5",
            },
            ".cm-activeLineGutter": { backgroundColor: "#e9f1fc" },
            ".cm-activeLine": { backgroundColor: "#f5f9ff" },
            "&.cm-focused": { outline: "none" },
            ".cm-selectionBackground": {
              backgroundColor: "#d8e7ff !important",
            },
          }),
        ],
      }),
    });
    editor.current = view;
    historyRef.current(previousHistory);
    const command = (event: Event) => {
      const name = (event as CustomEvent<string>).detail;
      if (name === "undo") undo(view);
      if (name === "redo") redo(view);
      if (name === "focus") view.focus();
    };
    window.addEventListener("atelier:source-command", command);
    return () => {
      window.removeEventListener("atelier:source-command", command);
      view.destroy();
      editor.current = null;
    };
    // The editor owns its caret and undo history. External replacements sync below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== value)
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        annotations: isolateHistory.of("full"),
      });
  }, [value]);
  useEffect(() => {
    const view = editor.current;
    if (!view || !line) return;
    const position = view.state.doc.line(
      Math.max(1, Math.min(view.state.doc.lines, line.number)),
    ).from;
    view.dispatch({
      selection: { anchor: position },
      effects: EditorView.scrollIntoView(position, { y: "center" }),
    });
    view.focus();
  }, [line]);
  return <div className="latex-code-editor" ref={host} />;
}
