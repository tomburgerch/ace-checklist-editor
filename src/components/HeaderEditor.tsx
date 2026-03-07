import { useEditor } from "../store/EditorContext";
import type { AceFile } from "../ace/types";

const HEADER_FIELDS: { key: keyof AceFile["header"]; label: string; readOnly?: boolean }[] = [
  { key: "titleLine", label: "Title / Part Number", readOnly: true },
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
        {HEADER_FIELDS.map(({ key, label, readOnly }) => {
          const path = `header.${key}`;
          const fieldIssues = issuesByPath.get(path) ?? [];
          return (
            <div key={key} className="headerEditorField">
              <label>{label}</label>
              <input
                value={ace.header[key]}
                onChange={(e) => setHeaderField(key, e.target.value)}
                readOnly={readOnly}
                className={`${fieldIssues.length > 0 ? "field-error" : ""} ${readOnly ? "field-readonly" : ""}`}
                title={readOnly ? "This field cannot be changed (required by Garmin)" : fieldIssues.map((i) => i.message).join("\n") || undefined}
                aria-label={label}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
