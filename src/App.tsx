import "./App.css";
import { EditorProvider } from "./store/EditorContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { TopBar } from "./components/TopBar";
import { Sidebar } from "./components/Sidebar";
import { ChecklistEditor } from "./components/ChecklistEditor";
import { ShortcutsBinder } from "./components/ShortcutsBinder";

export default function App() {
  return (
    <EditorProvider>
      <ShortcutsBinder />
      <ErrorBoundary>
        <div className="layout">
          <TopBar />
          <Sidebar />
          <ChecklistEditor />
        </div>
      </ErrorBoundary>
    </EditorProvider>
  );
}
