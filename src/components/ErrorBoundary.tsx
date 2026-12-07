import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { captureException } from "@/lib/sentry";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: (props: { error: Error; reset: () => void }) => ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Sentry が未初期化でも例外で落ちないよう、helper 経由でガードする。
    // `componentStack` を `extra` に載せて、どのコンポーネントツリーで発生したかを
    // Sentry イベントに残す。
    //
    // Route through the helper so an uninitialized Sentry SDK still no-ops cleanly.
    // Forward `componentStack` so the Sentry event records which subtree threw.
    try {
      captureException(error, {
        extra: { componentStack: info.componentStack ?? undefined },
      });
    } catch {
      // 失敗時もフォールバック描画は継続する。
      // Continue rendering the fallback even if reporting fails.
    }
    if (import.meta.env.DEV) {
      console.error("ErrorBoundary caught:", error, info.componentStack);
    }
  }

  reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (error) {
      if (this.props.fallback) {
        return this.props.fallback({ error, reset: this.reset });
      }
      return (
        <div role="alert" className="p-4 text-sm">
          <p className="font-semibold">Something went wrong.</p>
          <p className="text-muted-foreground mt-1 text-xs">{error.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
