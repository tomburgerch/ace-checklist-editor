import { createContext, useContext } from "react";
import { useEditorStore, type EditorStore } from "./useEditorStore";

const EditorContext = createContext<EditorStore>(null!);

// eslint-disable-next-line react-refresh/only-export-components
export function useEditor(): EditorStore {
  return useContext(EditorContext);
}

export function EditorProvider({ children }: { children: React.ReactNode }) {
  const store = useEditorStore();
  return <EditorContext.Provider value={store}>{children}</EditorContext.Provider>;
}
