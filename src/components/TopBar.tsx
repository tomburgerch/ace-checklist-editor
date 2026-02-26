import { useEditor } from "../store/EditorContext";
import { parseAceBytesResult, encodeAceFile } from "../ace/parse";
import { downloadBytes } from "../io/download";
import { importDocx } from "../io/docxImport";
import { exportDocx } from "../io/docxExport";

export function TopBar() {
  const { ace, filename, setFilename, loadFile, undo, redo, canUndo, canRedo } = useEditor();

  const handleLoadAce = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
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
    if (!ace) return;
    try {
      const blob = await exportDocx(ace);
      const exportName = filename.replace(/\.[^.]+$/, "") + ".docx";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = exportName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert("Failed to export DOCX: " + (err instanceof Error ? err.message : String(err)));
    }
  };

  return (
    <header className="topbar">
      <div className="title">Garmin .ACE Editor</div>
      <div className="actions">
        {ace && (
          <>
            <button className="btn btn-subtle" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
              ↩
            </button>
            <button className="btn btn-subtle" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
              ↪
            </button>
            <div className="filename-field">
              <input
                className="filename-input"
                value={filename.replace(/\.[^.]+$/, "")}
                onChange={(e) => setFilename(e.target.value + ".ace")}
                title="Export filename"
              />
              <span className="filename-ext">.ace</span>
            </div>
          </>
        )}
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
        <button className="btn" disabled={!ace} onClick={handleExportDocx}>
          Export .docx
        </button>
      </div>
    </header>
  );
}
