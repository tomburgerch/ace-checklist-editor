import { useState } from "react";
import { useEditor } from "../store/EditorContext";
import { parseAceBytesResult, encodeAceFile, createBlankAceFile } from "../ace/parse";
import { downloadBytes, downloadBlob } from "../io/download";
import { importDocx } from "../io/docxImport";
import { exportDocx } from "../io/docxExport";
import { exportPdf } from "../io/pdfExport";

export function TopBar() {
  const { ace, filename, setFilename, loadFile, dirty, undo, redo, canUndo, canRedo } = useEditor();
  const [exporting, setExporting] = useState(false);

  const confirmIfDirty = (): boolean => {
    if (ace && dirty) {
      return window.confirm("You have unsaved changes. Continue and lose them?");
    }
    return true;
  };

  const handleNewFile = () => {
    if (!confirmIfDirty()) return;
    loadFile(createBlankAceFile(), "checklist.ace");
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

  const handleLoadDocx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!confirmIfDirty()) { e.target.value = ""; return; }
    try {
      const buf = await f.arrayBuffer();
      const aceFile = await importDocx(buf);
      const aceName = f.name.replace(/\.docx$/i, ".ace");
      loadFile(aceFile, aceName);
    } catch (err) {
      alert("Failed to import DOCX: " + (err instanceof Error ? err.message : String(err)));
    }
    e.target.value = "";
  };

  const handleExportAce = () => {
    if (!ace) return;
    const exportName = filename.replace(/\.[^.]+$/, "") + ".ace";
    downloadBytes(exportName, encodeAceFile(ace));
  };

  const handleExportDocx = async () => {
    if (!ace || exporting) return;
    setExporting(true);
    try {
      const blob = await exportDocx(ace);
      const exportName = filename.replace(/\.[^.]+$/, "") + ".docx";
      downloadBlob(exportName, blob);
    } catch (err) {
      alert("Failed to export DOCX: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!ace || exporting) return;
    setExporting(true);
    try {
      const blob = await exportPdf(ace);
      const exportName = filename.replace(/\.[^.]+$/, "") + ".pdf";
      downloadBlob(exportName, blob);
    } catch (err) {
      alert("Failed to export PDF: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setExporting(false);
    }
  };

  return (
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
        <button className="btn" onClick={handleNewFile} title="Create a new blank checklist">
          New
        </button>
        <label className="btn">
          Load .ace
          <input
            type="file"
            accept=".ace,application/octet-stream"
            style={{ display: "none" }}
            onChange={handleLoadAce}
          />
        </label>
        <label className="btn">
          Import .docx
          <input
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            style={{ display: "none" }}
            onChange={handleLoadDocx}
          />
        </label>
        <button className="btn" disabled={!ace} onClick={handleExportAce}>
          Export .ace
        </button>
        <button className="btn" disabled={!ace || exporting} onClick={handleExportDocx}>
          {exporting ? "Exporting..." : "Export .docx"}
        </button>
        <button className="btn" disabled={!ace || exporting} onClick={handleExportPdf}>
          {exporting ? "Exporting..." : "Export .pdf"}
        </button>
      </div>
    </header>
  );
}
