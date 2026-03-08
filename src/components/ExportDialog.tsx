import { useEffect, useRef, useState } from "react";

type ExportDialogProps = {
  open: boolean;
  defaultName: string;
  extension: string;
  onConfirm: (fullName: string) => void;
  onCancel: () => void;
};

export function ExportDialog({ open, defaultName, extension, onConfirm, onCancel }: ExportDialogProps) {
  const [name, setName] = useState(defaultName);
  const inputRef = useRef<HTMLInputElement>(null);

  // Reset name and focus input when dialog opens
  useEffect(() => {
    if (open) {
      setName(defaultName);
      // Focus + select all after a frame so the DOM is ready
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [open, defaultName]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed) {
      onConfirm(trimmed + extension);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onCancel();
    }
  };

  return (
    <div className="export-dialog-overlay" onClick={onCancel} onKeyDown={handleKeyDown}>
      <form
        className="export-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <h3 className="export-dialog-title">Export Filename</h3>
        <div className="export-dialog-field">
          <input
            ref={inputRef}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="export-dialog-input"
            aria-label="Export filename"
          />
          <span className="export-dialog-ext">{extension}</span>
        </div>
        <div className="export-dialog-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
            Export
          </button>
        </div>
      </form>
    </div>
  );
}
