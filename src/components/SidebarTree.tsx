import { useEditor } from "../store/EditorContext";

export function SidebarTree() {
  const {
    ace,
    selection,
    setSelection,
    addGroup,
    removeGroup,
    addChecklist,
    removeChecklist,
    duplicateGroup,
    duplicateChecklist,
    setGroupName,
  } = useEditor();

  if (!ace) return null;

  return (
    <>
      <div className="sidebarHeader">
        <div className="sectionTitle">Groups & Checklists</div>
        <button className="iconBtn" title="Add Group" onClick={addGroup} aria-label="Add group">
          +
        </button>
      </div>
      <nav className="tree" aria-label="Checklist groups">
        {ace.groups.map((g, gi) => (
          <div key={g.id} className="treeGroup">
            <div className="treeGroupHeader">
              <input
                className="treeGroupNameInput"
                value={g.name}
                onChange={(e) => setGroupName(gi, e.target.value)}
                aria-label={`Group name: ${g.name}`}
              />
              <div className="groupActions">
                <button title="Add Checklist" onClick={() => addChecklist(gi)} aria-label={`Add checklist to ${g.name}`}>
                  +
                </button>
                <button title="Duplicate Group" onClick={() => duplicateGroup(gi)} aria-label={`Duplicate group ${g.name}`}>
                  ⧉
                </button>
                <button
                  title="Remove Group"
                  aria-label={`Remove group ${g.name}`}
                  onClick={() => {
                    if (window.confirm("Remove this group and all its checklists?")) {
                      removeGroup(gi);
                    }
                  }}
                >
                  ×
                </button>
              </div>
            </div>
            <div className="treeChecklists">
              {g.checklists.map((cl, ci) => {
                const active =
                  selection?.groupId === g.id && selection?.checklistId === cl.id;
                return (
                  <div key={cl.id} className={"treeItemContainer" + (active ? " active" : "")}>
                    <button
                      className="treeItem"
                      onClick={() =>
                        setSelection({ groupId: g.id, checklistId: cl.id })
                      }
                      aria-current={active ? "true" : undefined}
                    >
                      {cl.name || "(unnamed)"}
                    </button>
                    <button
                      className="dupBtn"
                      title="Duplicate Checklist"
                      onClick={() => duplicateChecklist(gi, ci)}
                      aria-label={`Duplicate checklist ${cl.name}`}
                    >
                      ⧉
                    </button>
                    <button
                      className="removeBtn"
                      aria-label={`Remove checklist ${cl.name}`}
                      onClick={() => {
                        if (window.confirm("Remove this checklist?")) {
                          removeChecklist(gi, ci);
                        }
                      }}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </>
  );
}
