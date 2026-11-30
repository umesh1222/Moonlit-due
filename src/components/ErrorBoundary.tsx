import React from 'react';
import { RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'Something unexpected happened.';
    try {
      const parsed = JSON.parse(readable);
      if (parsed && typeof parsed.error === 'string') {
        readable = parsed.error;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('Moonlit ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh w-full bg-[#0E0C12] text-[#F5F3F7] flex items-center justify-center p-6">
          <div className="w-full max-w-[400px] glass-surface rounded-3xl p-7 text-center space-y-4">
            <h2 className="text-lg font-semibold tracking-tight text-[#F5F3F7]">
              Something interrupted the connection
            </h2>
            <p className="text-sm text-[#9A94A6] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-sm font-medium text-[#F5F3F7] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reconnect</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
