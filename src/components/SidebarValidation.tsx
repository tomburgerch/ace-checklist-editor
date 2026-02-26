import { useEditor } from "../store/EditorContext";
import { humanizePath, pathToIndices } from "../ace/humanize";

export function SidebarValidation() {
  const { ace, issues, setSelection, setHighlightItemId } = useEditor();

  if (!ace) return null;

  const handleIssueClick = (path: string) => {
    const indices = pathToIndices(path);
    if (!indices) return;

    const group = ace.groups[indices.groupIdx];
    if (!group) return;

    if (indices.checklistIdx != null) {
      const cl = group.checklists[indices.checklistIdx];
      if (cl) {
        setSelection({ groupId: group.id, checklistId: cl.id });

        // Highlight the specific item if applicable
        if (indices.itemIdx != null) {
          const item = cl.items[indices.itemIdx];
          if (item) {
            setHighlightItemId(item.id);
            // Clear highlight after animation
            setTimeout(() => setHighlightItemId(null), 1500);
            // Scroll to item
            setTimeout(() => {
              const el = document.querySelector(`[data-item-id="${item.id}"]`);
              el?.scrollIntoView({ behavior: "smooth", block: "center" });
            }, 50);
          }
        }
      }
    }
  };

  return (
    <>
      <div className="sectionTitle" style={{ marginTop: 16 }}>
        Validation
      </div>
      {issues.length === 0 ? (
        <div className="ok">No issues found.</div>
      ) : (
        <ul className="issues">
          {issues.slice(0, 50).map((it, idx) => (
            <li
              key={idx}
              className={it.level + " issue-clickable"}
              onClick={() => handleIssueClick(it.path)}
              title={it.suggestions?.join("\n") || ""}
            >
              <b>{it.level.toUpperCase()}</b>{" "}
              <span className="issue-location">{humanizePath(it.path, ace)}</span>:{" "}
              {it.message}
              {it.suggestions && it.suggestions.length > 0 && (
                <div className="issue-suggestion">💡 {it.suggestions[0]}</div>
              )}
            </li>
          ))}
          {issues.length > 50 && (
            <li className="muted">...and {issues.length - 50} more issues</li>
          )}
        </ul>
      )}
    </>
  );
}
