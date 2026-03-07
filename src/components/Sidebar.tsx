import { useEditor } from "../store/EditorContext";
import { HeaderEditor } from "./HeaderEditor";
import { SidebarTree } from "./SidebarTree";
import { SidebarValidation } from "./SidebarValidation";

export function Sidebar() {
  const { ace } = useEditor();

  return (
    <aside className="sidebar" role="complementary" aria-label="Sidebar">
      {!ace ? (
        <div className="hint">
          Load an <code>.ace</code> file or click <strong>New</strong> to begin.
        </div>
      ) : (
        <>
          <HeaderEditor />
          <SidebarTree />
          <SidebarValidation />
        </>
      )}
    </aside>
  );
}
