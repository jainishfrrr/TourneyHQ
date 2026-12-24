import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';

/**
 * Last line of defence: a render error in any page shows a recoverable screen
 * instead of a blank app. Data is never touched here — reloading re-reads it
 * from storage / the server, which stays the source of truth.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Unhandled UI error', error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="min-h-[60vh] flex flex-col items-center justify-center text-center px-6 py-16">
        <span className="h-12 w-12 rounded-xl bg-danger-dim text-danger flex items-center justify-center mb-4"><TriangleAlert size={24} /></span>
        <h1 className="font-display text-xl font-semibold text-ink">Something went wrong</h1>
        <p className="text-sm text-muted mt-1.5 max-w-sm">This page hit an unexpected error. Your tournament data is safe — try again, or go back to the dashboard.</p>
        <div className="flex items-center gap-2 mt-5">
          <Button onClick={() => this.setState({ error: null })}>Try again</Button>
          <Button variant="secondary" onClick={() => { window.location.assign('/'); }}>Go to dashboard</Button>
        </div>
      </div>
    );
  }
}
