import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useEditor } from "../store/EditorContext";
import { ChecklistItemRow } from "./ChecklistItemRow";

export function ChecklistEditor() {
  const {
    ace,
    selectedGroupIdx: gi,
    selectedChecklistIdx: ci,
    selectedChecklist,
    setChecklistName,
    addItem,
    reorderItems,
  } = useEditor();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || gi < 0 || ci < 0) return;

    const items = selectedChecklist?.items ?? [];
    const oldIndex = items.findIndex((it) => it.id === active.id);
    const newIndex = items.findIndex((it) => it.id === over.id);
    if (oldIndex >= 0 && newIndex >= 0) {
      reorderItems(gi, ci, oldIndex, newIndex);
    }
  };

  if (!ace) {
    return (
      <main className="main">
        <div className="canvas">
          <h2>Garmin Checklist Editor</h2>
          <p>Load an .ace file to start editing.</p>
        </div>
      </main>
    );
  }

  if (!selectedChecklist || gi < 0 || ci < 0) {
    return (
      <main className="main">
        <div className="canvas">Select a checklist to edit items.</div>
      </main>
    );
  }

  const itemIds = selectedChecklist.items.map((it) => it.id);

  return (
    <main className="main">
      <div className="canvas">
        <div className="headerBox">
          <div className="headerFields">
            <div className="field">
              <label>Checklist Name</label>
              <input
                className="h2Input"
                value={selectedChecklist.name}
                onChange={(e) => setChecklistName(gi, ci, e.target.value)}
              />
            </div>
          </div>
          <button className="btn" onClick={() => addItem(gi, ci, -1)}>
            + Add Item at Top
          </button>
        </div>

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
            <div className="items">
              {selectedChecklist.items.length === 0 && (
                <div className="emptyHint">No items in this checklist.</div>
              )}
              {selectedChecklist.items.map((_, idx) => (
                <ChecklistItemRow
                  key={selectedChecklist.items[idx].id}
                  gi={gi}
                  ci={ci}
                  idx={idx}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </main>
  );
}
