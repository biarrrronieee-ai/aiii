"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode; label: string };
type State = { failed: boolean };

export class StudioErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Studio ${this.props.label} failed to render.`, error, info);
  }

  render() {
    if (this.state.failed) {
      return (
        <section className="studio-error-boundary" role="alert">
          <strong>This {this.props.label} could not be opened.</strong>
          <p>Your other project pages remain available. Reload this workspace to try again.</p>
          <button type="button" className="button button-quiet" onClick={() => window.location.reload()}>Reload workspace</button>
        </section>
      );
    }
    return this.props.children;
  }
}
