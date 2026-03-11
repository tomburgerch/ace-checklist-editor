import { useCallback, useEffect, useRef, useState } from "react";
import { useEditor } from "../store/EditorContext";
import { parseAceBytesResult, encodeAceFile, createBlankAceFile } from "../ace/parse";
import { downloadBytes, downloadBlob } from "../io/download";
import { exportDocx } from "../io/docxExport";
import { exportPdf } from "../io/pdfExport";
import { exportFmd } from "../io/fmdExport";
import { exportDynon } from "../io/dynonExport";
import { exportMarkdown } from "../io/mdExport";
import { ExportDialog } from "./ExportDialog";
import { ShortcutsDialog } from "./ShortcutsDialog";

const TEMPLATES = [
  { label: "Sling 4 TSi (POH)", file: "sling-4-tsi.ace" },
  { label: "Sling LSA (POH)", file: "sling-lsa.ace" },
  { label: "Sling 2 (POH)", file: "sling-2.ace" },
  { label: "Sling 4 (POH)", file: "sling-4.ace" },
  { label: "Sling 4 HW (POH)", file: "sling-4-hw.ace" },
];

const EXPORT_FORMATS = [
  { label: ".ace (Garmin)", extension: ".ace" },
  { label: ".fmd (ForeFlight)", extension: ".fmd" },
  { label: ".txt (Dynon)", extension: ".txt" },
  { label: ".md (Markdown)", extension: ".md" },
  { label: ".pdf", extension: ".pdf" },
  { label: ".docx", extension: ".docx" },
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
  const { ace, filename, setFilename, loadFile, dirty, undo, redo, canUndo, canRedo, showShortcuts, toggleShortcuts } = useEditor();
  const [exporting, setExporting] = useState(false);
  const [exportDialog, setExportDialog] = useState<ExportDialogState>(null);
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [showNewMenu, setShowNewMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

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

  // Close the Export menu when clicking outside
  useEffect(() => {
    if (!showExportMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowExportMenu(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [showExportMenu]);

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

  // ── Export handlers ──────────────────────────────────────────

  const openExportAce = useCallback(() => {
    if (!ace) return;
    setExportDialog({
      extension: ".ace",
      handler: (exportName: string) => {
        downloadBytes(exportName, encodeAceFile(ace));
      },
    });
  }, [ace]);

  const openExport = (extension: string) => {
    if (!ace || exporting) return;
    setShowExportMenu(false);

    if (extension === ".ace") {
      openExportAce();
      return;
    }

    setExportDialog({
      extension,
      handler: async (exportName: string) => {
        setExporting(true);
        try {
          let blob: Blob;
          switch (extension) {
            case ".fmd":
              blob = await exportFmd(ace);
              break;
            case ".txt":
              blob = exportDynon(ace);
              break;
            case ".md":
              blob = exportMarkdown(ace);
              break;
            case ".pdf":
              blob = await exportPdf(ace);
              break;
            case ".docx":
              blob = await exportDocx(ace);
              break;
            default:
              return;
          }
          downloadBlob(exportName, blob);
        } catch (err) {
          alert(`Failed to export ${extension}: ` + (err instanceof Error ? err.message : String(err)));
        } finally {
          setExporting(false);
        }
      },
    });
  };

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
        <div className="title">
          <a href="https://wagyuwings.com" target="_blank" rel="noopener noreferrer">
            <img src="/wagyu-wings-logo.png" alt="Wagyu Wings" />
          </a>
          Aviation Checklist Editor
        </div>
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
              <span className={`save-indicator${dirty ? " save-dirty" : ""}`}>
                {dirty ? "Unsaved" : "Saved"}
              </span>
            </>
          )}
          <div className="dropdown-menu-wrapper" ref={newMenuRef}>
            <button className="btn" onClick={() => setShowNewMenu((v) => !v)} title="Create a new checklist">
              New ▾
            </button>
            {showNewMenu && (
              <div className="dropdown-menu">
                <button onClick={handleNewBlank}>Blank Checklist</button>
                <div className="dropdown-menu-divider" />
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
          <div className="dropdown-menu-wrapper" ref={exportMenuRef}>
            <button
              className="btn"
              disabled={!ace || exporting}
              onClick={() => setShowExportMenu((v) => !v)}
              title="Export checklist"
            >
              {exporting ? "Exporting..." : "Export ▾"}
            </button>
            {showExportMenu && (
              <div className="dropdown-menu">
                {EXPORT_FORMATS.map((fmt) => (
                  <button key={fmt.extension} onClick={() => openExport(fmt.extension)}>
                    {fmt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            className="theme-toggle"
            onClick={toggleShortcuts}
            title="Keyboard shortcuts"
            aria-label="Keyboard shortcuts"
          >
            ?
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
      <ShortcutsDialog open={showShortcuts} onClose={toggleShortcuts} />
    </>
  );
}
