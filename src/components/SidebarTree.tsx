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
        <button className="iconBtn" title="Add Group" onClick={addGroup}>
          +
        </button>
      </div>
      <div className="tree">
        {ace.groups.map((g, gi) => (
          <div key={g.id} className="treeGroup">
            <div className="treeGroupHeader">
              <input
                className="treeGroupNameInput"
                value={g.name}
                onChange={(e) => setGroupName(gi, e.target.value)}
              />
              <div className="groupActions">
                <button title="Add Checklist" onClick={() => addChecklist(gi)}>
                  +
                </button>
                <button title="Duplicate Group" onClick={() => duplicateGroup(gi)}>
                  ⧉
                </button>
                <button
                  title="Remove Group"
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
                    >
                      {cl.name || "(unnamed)"}
                    </button>
                    <button
                      className="dupBtn"
                      title="Duplicate Checklist"
                      onClick={() => duplicateChecklist(gi, ci)}
                    >
                      ⧉
                    </button>
                    <button
                      className="removeBtn"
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
      </div>
    </>
  );
}
