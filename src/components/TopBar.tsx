import { useCallback, useEffect, useRef, useState } from "react";
import { useEditor } from "../store/EditorContext";
import { parseAceBytesResult, encodeAceFile, createBlankAceFile } from "../ace/parse";
import { downloadBytes, downloadBlob } from "../io/download";
import { exportDocx } from "../io/docxExport";
import { exportPdf } from "../io/pdfExport";
import { ExportDialog } from "./ExportDialog";

const TEMPLATES = [
  { label: "Sling 4 TSi (POH)", file: "sling-4-tsi.ace" },
  { label: "Sling LSA (POH)", file: "sling-lsa.ace" },
  { label: "Sling 2 (POH)", file: "sling-2.ace" },
  { label: "Sling 4 (POH)", file: "sling-4.ace" },
  { label: "Sling 4 HW (POH)", file: "sling-4-hw.ace" },
];

type ExportDialogState = {
  extension: string;
  handler: (exportName: string) => void;
} | null;

type Theme = "light" | "dark" | "system";

function getInitialTheme(): Theme {
  try {
    const stored = localStorage.getItem("ace-editor-theme");
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  } catch { /* ignore */ }
  return "system";
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", theme);
  }
}

export function TopBar() {
  const { ace, filename, setFilename, loadFile, dirty, undo, redo, canUndo, canRedo } = useEditor();
  const [exporting, setExporting] = useState(false);
  const [exportDialog, setExportDialog] = useState<ExportDialogState>(null);
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [showNewMenu, setShowNewMenu] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);

  // Apply theme on mount and whenever it changes
  useEffect(() => {
    applyTheme(theme);
    try { localStorage.setItem("ace-editor-theme", theme); } catch { /* ignore */ }
  }, [theme]);

  // Close the New menu when clicking outside
  useEffect(() => {
    if (!showNewMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setShowNewMenu(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowNewMenu(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [showNewMenu]);

  const cycleTheme = () => {
    setTheme((prev) => {
      if (prev === "light") return "dark";
      if (prev === "dark") return "system";
      return "light";
    });
  };

  const themeIcon = theme === "light" ? "\u2600\uFE0F" : theme === "dark" ? "\uD83C\uDF19" : "\uD83D\uDCBB";
  const themeLabel = theme === "light" ? "Light" : theme === "dark" ? "Dark" : "System";

  const baseName = filename.replace(/\.[^.]+$/, "");

  const confirmIfDirty = (): boolean => {
    if (ace && dirty) {
      return window.confirm("You have unsaved changes. Continue and lose them?");
    }
    return true;
  };

  const handleNewBlank = () => {
    if (!confirmIfDirty()) return;
    setShowNewMenu(false);
    loadFile(createBlankAceFile(), "checklist.ace");
  };

  const handleLoadTemplate = async (templateFile: string) => {
    if (!confirmIfDirty()) return;
    setShowNewMenu(false);
    try {
      const resp = await fetch(`/templates/${templateFile}`);
      if (!resp.ok) throw new Error(`Failed to fetch template: ${resp.status}`);
      const buf = new Uint8Array(await resp.arrayBuffer());
      const result = parseAceBytesResult(buf);
      if (!result.file) {
        alert("Failed to parse template file.");
        return;
      }
      loadFile(result.file, templateFile);
    } catch (err) {
      alert("Failed to load template: " + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleLoadAce = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!confirmIfDirty()) { e.target.value = ""; return; }

    const buf = new Uint8Array(await f.arrayBuffer());
    const result = parseAceBytesResult(buf);

    if (!result.file) {
      const msgs = result.errors.map((err) => {
        let msg = `${err.message}`;
        if (err.line) msg += ` (line ${err.line})`;
        if (err.suggestions.length) msg += `\n  Suggestion: ${err.suggestions[0]}`;
        return msg;
      });
      alert("Failed to load file:\n\n" + msgs.join("\n\n"));
      e.target.value = "";
      return;
    }

    if (result.errors.length > 0 || result.warnings.length > 0) {
      const allIssues = [...result.errors, ...result.warnings];
      const msgs = allIssues
        .slice(0, 10)
        .map((err) => `${err.code}: ${err.message}`)
        .join("\n");
      const extra = allIssues.length > 10 ? `\n...and ${allIssues.length - 10} more` : "";
      if (!window.confirm(`File loaded with issues:\n\n${msgs}${extra}\n\nContinue anyway?`)) {
        e.target.value = "";
        return;
      }
    }

    loadFile(result.file, f.name);
    e.target.value = "";
  };

  // ── Export handlers (open dialog instead of direct download) ──

  const openExportAce = useCallback(() => {
    if (!ace) return;
    setExportDialog({
      extension: ".ace",
      handler: (exportName: string) => {
        downloadBytes(exportName, encodeAceFile(ace));
      },
    });
  }, [ace]);

  const openExportDocx = useCallback(() => {
    if (!ace || exporting) return;
    setExportDialog({
      extension: ".docx",
      handler: async (exportName: string) => {
        setExporting(true);
        try {
          const blob = await exportDocx(ace);
          downloadBlob(exportName, blob);
        } catch (err) {
          alert("Failed to export DOCX: " + (err instanceof Error ? err.message : String(err)));
        } finally {
          setExporting(false);
        }
      },
    });
  }, [ace, exporting]);

  const openExportPdf = useCallback(() => {
    if (!ace || exporting) return;
    setExportDialog({
      extension: ".pdf",
      handler: async (exportName: string) => {
        setExporting(true);
        try {
          const blob = await exportPdf(ace);
          downloadBlob(exportName, blob);
        } catch (err) {
          alert("Failed to export PDF: " + (err instanceof Error ? err.message : String(err)));
        } finally {
          setExporting(false);
        }
      },
    });
  }, [ace, exporting]);

  const handleExportConfirm = (fullName: string) => {
    const handler = exportDialog?.handler;
    setExportDialog(null);
    handler?.(fullName);
  };

  const handleExportCancel = () => {
    setExportDialog(null);
  };

  return (
    <>
      <header className="topbar">
        <div className="title">Garmin .ACE Editor</div>
        <div className="actions">
          {ace && (
            <>
              <button className="btn btn-subtle" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
                ↩
              </button>
              <button className="btn btn-subtle" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
                ↪
              </button>
              <div className="filename-field">
                <input
                  className="filename-input"
                  value={filename.replace(/\.[^.]+$/, "")}
                  onChange={(e) => setFilename(e.target.value + ".ace")}
                  title="Export filename"
                  aria-label="Export filename"
                />
                <span className="filename-ext">.ace</span>
              </div>
            </>
          )}
          <div className="new-menu-wrapper" ref={newMenuRef}>
            <button className="btn" onClick={() => setShowNewMenu((v) => !v)} title="Create a new checklist">
              New ▾
            </button>
            {showNewMenu && (
              <div className="new-menu">
                <button onClick={handleNewBlank}>Blank Checklist</button>
                <div className="new-menu-divider" />
                {TEMPLATES.map((t) => (
                  <button key={t.file} onClick={() => handleLoadTemplate(t.file)}>
                    {t.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <label className="btn">
            Load .ace
            <input
              type="file"
              accept=".ace,application/octet-stream"
              style={{ display: "none" }}
              onChange={handleLoadAce}
            />
          </label>
          <button className="btn" disabled={!ace} onClick={openExportAce}>
            Export .ace
          </button>
          <button className="btn" disabled={!ace || exporting} onClick={openExportDocx}>
            {exporting ? "Exporting..." : "Export .docx"}
          </button>
          <button className="btn" disabled={!ace || exporting} onClick={openExportPdf}>
            {exporting ? "Exporting..." : "Export .pdf"}
          </button>
          <button
            className="theme-toggle"
            onClick={cycleTheme}
            title={`Theme: ${themeLabel} (click to cycle)`}
            aria-label={`Theme: ${themeLabel}`}
          >
            {themeIcon}
          </button>
        </div>
      </header>
      <ExportDialog
        open={exportDialog !== null}
        defaultName={baseName}
        extension={exportDialog?.extension ?? ""}
        onConfirm={handleExportConfirm}
        onCancel={handleExportCancel}
      />
    </>
  );
}
