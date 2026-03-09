type ShortcutsDialogProps = {
  open: boolean;
  onClose: () => void;
};

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
const mod = isMac ? "Cmd" : "Ctrl";

const SHORTCUTS = [
  { keys: `${mod}+Z`, action: "Undo" },
  { keys: `${mod}+Shift+Z`, action: "Redo" },
  { keys: `${mod}+Y`, action: "Redo (alternate)" },
  { keys: `${mod}+S`, action: "Export .ace file" },
  { keys: `${mod}+/`, action: "Show keyboard shortcuts" },
  { keys: "Escape", action: "Close dialog" },
];

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  if (!open) return null;

  return (
    <div className="export-dialog-overlay" onClick={onClose}>
      <div
        className="export-dialog shortcuts-dialog"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
      >
        <h3 className="export-dialog-title">Keyboard Shortcuts</h3>
        <table className="shortcuts-table">
          <tbody>
            {SHORTCUTS.map((s) => (
              <tr key={s.keys}>
                <td><kbd className="shortcut-key">{s.keys}</kbd></td>
                <td className="shortcut-desc">{s.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="export-dialog-actions">
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
