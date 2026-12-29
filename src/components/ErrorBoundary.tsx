import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || "Unexpected rendering error" };
  }

  componentDidCatch(): void {
    /* surfaced cleanly in fallback UI */
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="view-scroll">
          <div className="card" style={{ borderColor: "var(--err)", maxWidth: 560, margin: "40px auto" }}>
            <h2 style={{ margin: "0 0 8px", color: "var(--err)" }}>View Recovery Guard</h2>
            <p style={{ fontSize: 13.5, color: "var(--fg-muted)", margin: "0 0 14px" }}>
              {this.state.message}
            </p>
            <button
              type="button"
              className="btn primary"
              onClick={() => this.setState({ hasError: false, message: "" })}
            >
              Recover View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
