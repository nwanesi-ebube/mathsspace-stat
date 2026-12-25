import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import React from 'react';

interface ErrorBoundaryProps {
  studioName: string;
  onReturnHome: () => void;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred in this workspace.',
    };
  }

  public override componentDidCatch(error: Error): void {
    // Log solely to the browser console for diagnosis during development.
    console.error(`[${this.props.studioName}]`, error);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div
          role="alert"
          className="w-full max-w-md border p-6 panel-surface"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              size={22}
              aria-hidden="true"
              className="shrink-0 mt-0.5"
              style={{ color: 'var(--color-accent)' }}
            />
            <div>
              <h2 className="text-lg font-bold">{this.props.studioName} encountered an error</h2>
              <p className="mt-1 text-sm" style={{ color: 'var(--color-muted-text)' }}>
                The rest of the workspace is unaffected. You can try reloading this studio or return
                to Home.
              </p>
              <p
                className="mt-3 border px-3 py-2 text-xs control-surface break-words"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-background)',
                  color: 'var(--color-text)',
                }}
              >
                {this.state.errorMessage}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Try again
            </button>
            <button
              type="button"
              onClick={this.props.onReturnHome}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              <Home size={16} aria-hidden="true" />
              Return to Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
