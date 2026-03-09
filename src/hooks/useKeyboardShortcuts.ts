import { useEffect } from "react";
import { useEditor } from "../store/EditorContext";
import { encodeAceFile } from "../ace/parse";
import { downloadBytes } from "../io/download";

export function useKeyboardShortcuts() {
  const { ace, filename, dirty, undo, redo, toggleShortcuts } = useEditor();

  // Warn before closing with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (ace && dirty) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [ace, dirty]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;

      // Ctrl+Z / Cmd+Z — Undo
      if (mod && !e.shiftKey && e.key === "z") {
        e.preventDefault();
        undo();
        return;
      }

      // Ctrl+Shift+Z / Cmd+Shift+Z — Redo
      if (mod && e.shiftKey && e.key === "z") {
        e.preventDefault();
        redo();
        return;
      }
      // Also Ctrl+Y
      if (mod && e.key === "y") {
        e.preventDefault();
        redo();
        return;
      }

      // Ctrl+S / Cmd+S — Export .ace
      if (mod && e.key === "s") {
        e.preventDefault();
        if (ace) {
          const exportName = filename.replace(/\.[^.]+$/, "") + ".ace";
          downloadBytes(exportName, encodeAceFile(ace));
        }
        return;
      }

      // Ctrl+/ / Cmd+/ — Toggle shortcuts help
      if (mod && e.key === "/") {
        e.preventDefault();
        toggleShortcuts();
        return;
      }
    };

    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [ace, filename, undo, redo, toggleShortcuts]);
}
