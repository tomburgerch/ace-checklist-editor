import { useEditor } from "../store/EditorContext";
import { SidebarTree } from "./SidebarTree";
import { SidebarValidation } from "./SidebarValidation";

export function Sidebar() {
  const { ace } = useEditor();

  return (
    <aside className="sidebar">
      {!ace ? (
        <div className="hint">
          Load an <code>.ace</code> file to begin.
        </div>
      ) : (
        <>
          <SidebarTree />
          <SidebarValidation />
        </>
      )}
    </aside>
  );
}
