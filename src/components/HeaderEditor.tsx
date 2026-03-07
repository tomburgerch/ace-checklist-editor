import { useEditor } from "../store/EditorContext";
import type { AceFile } from "../ace/types";

const HEADER_FIELDS: { key: keyof AceFile["header"]; label: string }[] = [
  { key: "titleLine", label: "Title / Part Number" },
  { key: "makeAndModel", label: "Make & Model" },
  { key: "aircraftInfo", label: "Aircraft Info" },
  { key: "manufacturerId", label: "Manufacturer" },
  { key: "copyright", label: "Copyright" },
];

export function HeaderEditor() {
  const { ace, issuesByPath, setHeaderField } = useEditor();
  if (!ace) return null;

  return (
    <div className="headerEditor">
      <div className="sectionTitle">File Header</div>
      <div className="headerEditorFields">
        {HEADER_FIELDS.map(({ key, label }) => {
          const path = `header.${key}`;
          const fieldIssues = issuesByPath.get(path) ?? [];
          return (
            <div key={key} className="headerEditorField">
              <label>{label}</label>
              <input
                value={ace.header[key]}
                onChange={(e) => setHeaderField(key, e.target.value)}
                className={fieldIssues.length > 0 ? "field-error" : ""}
                title={fieldIssues.map((i) => i.message).join("\n") || undefined}
                aria-label={label}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
