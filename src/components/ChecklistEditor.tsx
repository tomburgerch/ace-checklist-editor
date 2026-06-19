import { useState } from "react";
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

  const [search, setSearch] = useState("");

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
      <main className="main" role="main">
        <div className="canvas">
          <h2>Aviation Checklist Editor</h2>
          <p>Load an .ace file or click <strong>New</strong> to start editing.</p>
        </div>
      </main>
    );
  }

  if (!selectedChecklist || gi < 0 || ci < 0) {
    return (
      <main className="main" role="main">
        <div className="canvas">Select a checklist to edit items.</div>
      </main>
    );
  }

  const lowerSearch = search.toLowerCase();
  const filteredIndices = selectedChecklist.items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) =>
      !search ||
      item.prompt.toLowerCase().includes(lowerSearch) ||
      (item.response ?? "").toLowerCase().includes(lowerSearch)
    );

  // dnd-kit requires the SortableContext `items` id array to match the
  // actually-rendered sortable nodes. When a filter is active only the
  // filtered subset is rendered, so we must hand it the rendered ids — not
  // the full list — otherwise collision detection / sorting reference rows
  // that aren't on screen and a drag reorders the wrong items.
  const renderedItemIds = filteredIndices.map(({ item }) => item.id);
  const isFiltering = search.trim().length > 0;

  return (
    <main className="main" role="main">
      <div className="canvas">
        <div className="headerBox">
          <div className="headerFields">
            <div className="field">
              <label>Checklist Name</label>
              <input
                className="h2Input"
                value={selectedChecklist.name}
                onChange={(e) => setChecklistName(gi, ci, e.target.value)}
                aria-label="Checklist name"
              />
            </div>
          </div>
          <button className="btn" onClick={() => addItem(gi, ci, -1)} aria-label="Add item at top">
            + Add Item at Top
          </button>
        </div>

        {selectedChecklist.items.length > 5 && (
          <div className="searchFilter">
            <input
              className="searchInput"
              placeholder="Filter items..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter checklist items"
            />
            {isFiltering && (
              <p className="searchHint">
                Drag-reordering only applies among the items shown by this filter.
              </p>
            )}
          </div>
        )}

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={renderedItemIds} strategy={verticalListSortingStrategy}>
            <div className="items" role="list" aria-label="Checklist items">
              {selectedChecklist.items.length === 0 && (
                <div className="emptyHint">No items in this checklist.</div>
              )}
              {filteredIndices.map(({ idx }) => (
                <ChecklistItemRow
                  key={selectedChecklist.items[idx].id}
                  gi={gi}
                  ci={ci}
                  idx={idx}
                />
              ))}
              {search && filteredIndices.length === 0 && selectedChecklist.items.length > 0 && (
                <div className="emptyHint">No items match "{search}".</div>
              )}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </main>
  );
}
