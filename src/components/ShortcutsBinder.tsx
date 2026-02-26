import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";

/** Invisible component that registers global keyboard shortcuts. */
export function ShortcutsBinder() {
  useKeyboardShortcuts();
  return null;
}
