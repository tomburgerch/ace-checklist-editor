import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_CONSTRAINTS } from "../ace/types";
import type { AceFile, AceItem, AceItemType, AceValidationIssue } from "../ace/types";
import { uid } from "../ace/parse";
import { validateAce } from "../ace/validate";

// ── LocalStorage persistence ─────────────────────────────────────
const STORAGE_KEY = "ace-editor-state";

/** Serialize AceFile to a JSON-safe object (Uint8Array → number[]) */
function serializeAceFile(ace: AceFile): unknown {
  return {
    ...ace,
    prefixBytes: Array.from(ace.prefixBytes),
    suffixBytes: Array.from(ace.suffixBytes),
  };
}

/** Deserialize AceFile from stored JSON (number[] → Uint8Array) */
function deserializeAceFile(obj: Record<string, unknown>): AceFile {
  return {
    ...obj,
    prefixBytes: new Uint8Array(obj.prefixBytes as number[]),
    suffixBytes: new Uint8Array(obj.suffixBytes as number[]),
  } as AceFile;
}

function saveToLocalStorage(ace: AceFile, filename: string) {
  try {
    const data = JSON.stringify({ ace: serializeAceFile(ace), filename });
    localStorage.setItem(STORAGE_KEY, data);
  } catch {
    // Silently ignore storage errors (quota, private mode, etc.)
  }
}

function loadFromLocalStorage(): { ace: AceFile; filename: string } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data?.ace?.header || !data?.ace?.groups) return null;
    return { ace: deserializeAceFile(data.ace), filename: data.filename };
  } catch {
    return null;
  }
}

export type Selection = { groupId: string; checklistId: string } | null;

export type EditorStore = {
  // State
  ace: AceFile | null;
  filename: string;
  selection: Selection;
  issues: AceValidationIssue[];
  issuesByPath: Map<string, AceValidationIssue[]>;
  highlightItemId: string | null;

  // Computed
  selectedGroupIdx: number;
  selectedChecklistIdx: number;
  selectedGroup: AceFile["groups"][number] | null;
  selectedChecklist: AceFile["groups"][number]["checklists"][number] | null;

  // File operations
  loadFile: (file: AceFile, filename: string) => void;
  setFilename: (name: string) => void;
  setSelection: (sel: Selection) => void;
  setHighlightItemId: (id: string | null) => void;

  // Mutations (all push undo)
  updateAce: (fn: (copy: AceFile) => void, debounce?: boolean) => void;
  addGroup: () => void;
  removeGroup: (gi: number) => void;
  addChecklist: (gi: number) => void;
  removeChecklist: (gi: number, ci: number) => void;
  addItem: (gi: number, ci: number, idx: number) => void;
  removeItem: (gi: number, ci: number, idx: number) => void;
  moveItem: (gi: number, ci: number, idx: number, dir: -1 | 1) => void;
  setItemType: (gi: number, ci: number, idx: number, type: AceItemType) => void;
  setItemField: (gi: number, ci: number, idx: number, field: keyof AceItem, value: string | number) => void;
  setHeaderField: (field: keyof AceFile["header"], value: string) => void;
  setGroupName: (gi: number, name: string) => void;
  setChecklistName: (gi: number, ci: number, name: string) => void;

  // Reorder (drag-and-drop)
  reorderItems: (gi: number, ci: number, oldIndex: number, newIndex: number) => void;
  reorderGroups: (oldIndex: number, newIndex: number) => void;
  reorderChecklists: (gi: number, oldIndex: number, newIndex: number) => void;

  // Duplicate
  duplicateGroup: (gi: number) => void;
  duplicateChecklist: (gi: number, ci: number) => void;

  // Undo/redo
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;

  // Dirty tracking
  dirty: boolean;

  // UI state
  showShortcuts: boolean;
  toggleShortcuts: () => void;
};

const MAX_UNDO = 50;
const DEBOUNCE_MS = 500; // Group rapid text edits into one undo entry

export function useEditorStore(): EditorStore {
  // Restore from localStorage on initial mount
  const restored = useRef(loadFromLocalStorage());

  const [ace, setAce] = useState<AceFile | null>(restored.current?.ace ?? null);
  const [filename, setFilename] = useState(restored.current?.filename ?? "checklist.ace");
  const [selection, setSelection] = useState<Selection>(() => {
    const file = restored.current?.ace;
    if (file && file.groups.length > 0 && file.groups[0].checklists.length > 0) {
      return { groupId: file.groups[0].id, checklistId: file.groups[0].checklists[0].id };
    }
    return null;
  });
  const [highlightItemId, setHighlightItemId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const toggleShortcuts = useCallback(() => setShowShortcuts((v) => !v), []);

  // Undo/redo stacks
  const [undoStack, setUndoStack] = useState<AceFile[]>([]);
  const [redoStack, setRedoStack] = useState<AceFile[]>([]);

  // Debounce tracking for text edits
  const lastUndoPushRef = useRef<number>(0);

  const issues = useMemo(
    () => (ace ? validateAce(ace, DEFAULT_CONSTRAINTS) : []),
    [ace],
  );

  const issuesByPath = useMemo(() => {
    const map = new Map<string, AceValidationIssue[]>();
    for (const issue of issues) {
      const existing = map.get(issue.path);
      if (existing) existing.push(issue);
      else map.set(issue.path, [issue]);
    }
    return map;
  }, [issues]);

  // Resolve selection IDs to indices
  const selectedGroupIdx = useMemo(() => {
    if (!ace || !selection) return -1;
    return ace.groups.findIndex((g) => g.id === selection.groupId);
  }, [ace, selection]);

  const selectedChecklistIdx = useMemo(() => {
    if (!ace || !selection || selectedGroupIdx < 0) return -1;
    return ace.groups[selectedGroupIdx].checklists.findIndex(
      (cl) => cl.id === selection.checklistId,
    );
  }, [ace, selection, selectedGroupIdx]);

  const selectedGroup = useMemo(() => {
    if (!ace || selectedGroupIdx < 0) return null;
    return ace.groups[selectedGroupIdx];
  }, [ace, selectedGroupIdx]);

  const selectedChecklist = useMemo(() => {
    if (!selectedGroup || selectedChecklistIdx < 0) return null;
    return selectedGroup.checklists[selectedChecklistIdx];
  }, [selectedGroup, selectedChecklistIdx]);

  const updateAce = useCallback(
    (fn: (copy: AceFile) => void, debounce?: boolean) => {
      if (!ace) return;
      // When debounce is true, only push to undo if enough time has elapsed
      // since the last push. This groups rapid keystrokes into one undo entry.
      const now = Date.now();
      const shouldPushUndo = !debounce || (now - lastUndoPushRef.current > DEBOUNCE_MS);
      if (shouldPushUndo) {
        setUndoStack((prev) => {
          const next = [...prev, ace];
          return next.length > MAX_UNDO ? next.slice(-MAX_UNDO) : next;
        });
        lastUndoPushRef.current = now;
      }
      setRedoStack([]); // Clear redo on new edit
      setDirty(true);
      const copy = structuredClone(ace);
      fn(copy);
      setAce(copy);
    },
    [ace],
  );

  const loadFile = useCallback((file: AceFile, name: string) => {
    setAce(file);
    setFilename(name);
    setUndoStack([]);
    setRedoStack([]);
    setDirty(false);
    // Select first group/checklist if available
    if (file.groups.length > 0 && file.groups[0].checklists.length > 0) {
      setSelection({
        groupId: file.groups[0].id,
        checklistId: file.groups[0].checklists[0].id,
      });
    } else if (file.groups.length > 0) {
      setSelection(null);
    } else {
      setSelection(null);
    }
  }, []);

  // Persist ace + filename to localStorage whenever they change
  useEffect(() => {
    if (ace) {
      saveToLocalStorage(ace, filename);
    }
  }, [ace, filename]);

  const addGroup = useCallback(() => {
    updateAce((copy) => {
      copy.groups.push({
        id: uid(),
        name: "New Group",
        indent: 0,
        checklists: [],
      });
    });
  }, [updateAce]);

  const removeGroup = useCallback(
    (gi: number) => {
      if (!ace) return;
      const removedId = ace.groups[gi]?.id;
      updateAce((copy) => {
        copy.groups.splice(gi, 1);
      });
      // Clear selection if we removed the selected group
      if (selection?.groupId === removedId) {
        setSelection(null);
      }
    },
    [ace, updateAce, selection],
  );

  const addChecklist = useCallback(
    (gi: number) => {
      if (!ace) return;
      const newId = uid();
      updateAce((copy) => {
        copy.groups[gi].checklists.push({
          id: newId,
          name: "New Checklist",
          indent: 0,
          items: [],
        });
      });
      setSelection({
        groupId: ace.groups[gi].id,
        checklistId: newId,
      });
    },
    [ace, updateAce],
  );

  const removeChecklist = useCallback(
    (gi: number, ci: number) => {
      if (!ace) return;
      const removedId = ace.groups[gi]?.checklists[ci]?.id;
      updateAce((copy) => {
        copy.groups[gi].checklists.splice(ci, 1);
      });
      if (selection?.checklistId === removedId) {
        setSelection(null);
      }
    },
    [ace, updateAce, selection],
  );

  const addItem = useCallback(
    (gi: number, ci: number, idx: number) => {
      updateAce((copy) => {
        const items = copy.groups[gi].checklists[ci].items;
        items.splice(idx + 1, 0, {
          id: uid(),
          type: "r",
          indent: 0,
          prompt: "",
          response: "",
        });
      });
    },
    [updateAce],
  );

  const removeItem = useCallback(
    (gi: number, ci: number, idx: number) => {
      updateAce((copy) => {
        copy.groups[gi].checklists[ci].items.splice(idx, 1);
      });
    },
    [updateAce],
  );

  const moveItem = useCallback(
    (gi: number, ci: number, idx: number, dir: -1 | 1) => {
      updateAce((copy) => {
        const items = copy.groups[gi].checklists[ci].items;
        const target = idx + dir;
        if (target < 0 || target >= items.length) return;
        [items[idx], items[target]] = [items[target], items[idx]];
      });
    },
    [updateAce],
  );

  const setItemType = useCallback(
    (gi: number, ci: number, idx: number, type: AceItemType) => {
      updateAce((copy) => {
        const it = copy.groups[gi].checklists[ci].items[idx];
        it.type = type;
        if (type === "r" || type === "c") {
          if (it.response === undefined) it.response = "DONE";
        } else {
          delete it.response;
        }
      });
    },
    [updateAce],
  );

  const setItemField = useCallback(
    (gi: number, ci: number, idx: number, field: keyof AceItem, value: string | number) => {
      updateAce((copy) => {
        const it = copy.groups[gi].checklists[ci].items[idx];
        (it as Record<string, unknown>)[field] = value;
      }, true); // debounce: group rapid keystrokes into one undo entry
    },
    [updateAce],
  );

  const setHeaderField = useCallback(
    (field: keyof AceFile["header"], value: string) => {
      updateAce((copy) => {
        copy.header[field] = value;
      }, true); // debounce
    },
    [updateAce],
  );

  const setGroupName = useCallback(
    (gi: number, name: string) => {
      updateAce((copy) => {
        copy.groups[gi].name = name;
      }, true); // debounce
    },
    [updateAce],
  );

  const setChecklistName = useCallback(
    (gi: number, ci: number, name: string) => {
      updateAce((copy) => {
        copy.groups[gi].checklists[ci].name = name;
      }, true); // debounce
    },
    [updateAce],
  );

  const reorderItems = useCallback(
    (gi: number, ci: number, oldIndex: number, newIndex: number) => {
      if (oldIndex === newIndex) return;
      updateAce((copy) => {
        const items = copy.groups[gi].checklists[ci].items;
        const [moved] = items.splice(oldIndex, 1);
        items.splice(newIndex, 0, moved);
      });
    },
    [updateAce],
  );

  const reorderGroups = useCallback(
    (oldIndex: number, newIndex: number) => {
      if (oldIndex === newIndex) return;
      updateAce((copy) => {
        const [moved] = copy.groups.splice(oldIndex, 1);
        copy.groups.splice(newIndex, 0, moved);
      });
    },
    [updateAce],
  );

  const reorderChecklists = useCallback(
    (gi: number, oldIndex: number, newIndex: number) => {
      if (oldIndex === newIndex) return;
      updateAce((copy) => {
        const cls = copy.groups[gi].checklists;
        const [moved] = cls.splice(oldIndex, 1);
        cls.splice(newIndex, 0, moved);
      });
    },
    [updateAce],
  );

  const duplicateGroup = useCallback(
    (gi: number) => {
      updateAce((copy) => {
        const src = copy.groups[gi];
        const dup = structuredClone(src);
        dup.id = uid();
        dup.name = src.name + " (copy)";
        dup.checklists.forEach((cl) => {
          cl.id = uid();
          cl.items.forEach((it) => { it.id = uid(); });
        });
        copy.groups.splice(gi + 1, 0, dup);
      });
    },
    [updateAce],
  );

  const duplicateChecklist = useCallback(
    (gi: number, ci: number) => {
      if (!ace) return;
      const newId = uid();
      updateAce((copy) => {
        const src = copy.groups[gi].checklists[ci];
        const dup = structuredClone(src);
        dup.id = newId;
        dup.name = src.name + " (copy)";
        dup.items.forEach((it) => { it.id = uid(); });
        copy.groups[gi].checklists.splice(ci + 1, 0, dup);
      });
      setSelection({
        groupId: ace.groups[gi].id,
        checklistId: newId,
      });
    },
    [ace, updateAce],
  );

  const undo = useCallback(() => {
    if (undoStack.length === 0 || !ace) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, ace]);
    setAce(prev);
  }, [ace, undoStack]);

  const redo = useCallback(() => {
    if (redoStack.length === 0 || !ace) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, ace]);
    setAce(next);
  }, [ace, redoStack]);

  return {
    ace,
    filename,
    selection,
    issues,
    issuesByPath,
    highlightItemId,
    selectedGroupIdx,
    selectedChecklistIdx,
    selectedGroup,
    selectedChecklist,
    loadFile,
    setFilename,
    setSelection,
    setHighlightItemId,
    dirty,
    updateAce,
    setHeaderField,
    addGroup,
    removeGroup,
    addChecklist,
    removeChecklist,
    addItem,
    removeItem,
    moveItem,
    setItemType,
    setItemField,
    setGroupName,
    setChecklistName,
    reorderItems,
    reorderGroups,
    reorderChecklists,
    duplicateGroup,
    duplicateChecklist,
    undo,
    redo,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    showShortcuts,
    toggleShortcuts,
  };
}
