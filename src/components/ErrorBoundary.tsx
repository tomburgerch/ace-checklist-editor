import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, color: "var(--danger, #e5484d)" }}>
          <h2>Something went wrong</h2>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 13, color: "var(--text, #1a1d23)" }}>
            {this.state.error.message}
          </pre>
          <button
            style={{
              marginTop: 16,
              padding: "8px 16px",
              background: "var(--panel, #ffffff)",
              color: "var(--text, #1a1d23)",
              border: "1px solid var(--border, #e2e4e9)",
              borderRadius: 8,
              cursor: "pointer",
            }}
            onClick={() => this.setState({ error: null })}
          >
            Reset
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
