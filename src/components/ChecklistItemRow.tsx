import { memo } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { AceItemType } from "../ace/types";
import { DEFAULT_CONSTRAINTS } from "../ace/types";
import { useEditor } from "../store/EditorContext";

function charCountClass(len: number, max: number): string {
  if (len > max) return "char-count char-over";
  if (len >= max * 0.8) return "char-count char-warn";
  return "char-count";
}

type Props = {
  gi: number;
  ci: number;
  idx: number;
};

export const ChecklistItemRow = memo(function ChecklistItemRow({ gi, ci, idx }: Props) {
  const {
    ace,
    issuesByPath,
    highlightItemId,
    setItemType,
    setItemField,
    addItem,
    removeItem,
  } = useEditor();

  const item = ace?.groups[gi]?.checklists[ci]?.items[idx];

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item?.id ?? "" });

  if (!ace || !item) return null;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : undefined,
  };

  const itemPath = `groups[${gi}].checklists[${ci}].items[${idx}]`;
  const promptIssues = issuesByPath.get(`${itemPath}.prompt`) ?? [];
  const responseIssues = issuesByPath.get(`${itemPath}.response`) ?? [];

  const isHighlighted = highlightItemId === item.id;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={
        "row type-" + item.type + " indent-" + item.indent +
        (isHighlighted ? " row-highlight" : "")
      }
      data-item-id={item.id}
      role="listitem"
    >
      <div className="itemControls">
        <span className="dragHandle" {...attributes} {...listeners} title="Drag to reorder" aria-label="Drag to reorder">
          ⠿
        </span>
        <select
          className="typeSelect"
          value={item.type}
          onChange={(e) => setItemType(gi, ci, idx, e.target.value as AceItemType)}
          aria-label="Item type"
        >
          <option value="r">R (Resp)</option>
          <option value="c">C (Check)</option>
          <option value="w">W (Warn)</option>
          <option value="a">A (Alert)</option>
          <option value="n">N (Note)</option>
          <option value="t">T (Title)</option>
          <option value="p">P (Text)</option>
        </select>
        <input
          type="number"
          min="0"
          max="9"
          className="indentInput"
          value={item.indent}
          onChange={(e) =>
            setItemField(gi, ci, idx, "indent", parseInt(e.target.value) || 0)
          }
          aria-label="Indent level"
        />
      </div>
      <div className="cellLeft">
        <input
          className={"prompt" + (promptIssues.length > 0 ? " field-error" : "")}
          value={item.prompt}
          placeholder="Prompt..."
          title={promptIssues.map((i) => i.message).join("\n") || undefined}
          onChange={(e) => setItemField(gi, ci, idx, "prompt", e.target.value)}
          aria-label="Item prompt"
        />
        <span className={charCountClass(item.prompt.length, DEFAULT_CONSTRAINTS.maxPromptChars)}>
          {item.prompt.length}/{DEFAULT_CONSTRAINTS.maxPromptChars}
        </span>
      </div>
      <div className="cellRight">
        {item.response != null ? (
          <>
            <input
              className={"response" + (responseIssues.length > 0 ? " field-error" : "")}
              value={item.response}
              placeholder="Response..."
              title={responseIssues.map((i) => i.message).join("\n") || undefined}
              onChange={(e) => setItemField(gi, ci, idx, "response", e.target.value)}
              aria-label="Item response"
            />
            <span className={charCountClass(item.response.length, DEFAULT_CONSTRAINTS.maxResponseChars)}>
              {item.response.length}/{DEFAULT_CONSTRAINTS.maxResponseChars}
            </span>
          </>
        ) : (
          <span className="muted">—</span>
        )}
      </div>
      <div className="itemActions">
        <button title="Add After" onClick={() => addItem(gi, ci, idx)} aria-label="Add item after">
          +
        </button>
        <button title="Remove" className="danger" onClick={() => removeItem(gi, ci, idx)} aria-label="Remove item">
          ×
        </button>
      </div>
    </div>
  );
});
