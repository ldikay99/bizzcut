// A failing panel shows a small branded fallback with Retry; the rest of the editor keeps working.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { BrandMark } from '../brand/Brand';

interface Props {
  name: string;
  children: ReactNode;
  /** full-page variant (top level) */
  page?: boolean;
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.name}]`, error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className={`panel-error ${this.props.page ? 'page' : ''}`} role="alert">
        <BrandMark size={this.props.page ? 40 : 26} muted />
        <div className="panel-error-title">{this.props.page ? 'Something went wrong' : `${this.props.name} hit a problem`}</div>
        <div className="muted small panel-error-msg">{error.message}</div>
        <div className="row">
          <button className="btn btn-small" onClick={() => this.setState({ error: null })}>
            <RotateCcw size={12} /> Retry
          </button>
          {this.props.page && (
            <button className="btn btn-small btn-ghost" onClick={() => location.reload()}>
              Reload
            </button>
          )}
        </div>
      </div>
    );
  }
}
