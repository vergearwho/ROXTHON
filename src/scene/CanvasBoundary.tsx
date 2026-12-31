import { Component, type ErrorInfo, type ReactNode } from 'react';

interface CanvasBoundaryProps {
  readonly children: ReactNode;
  readonly fallback?: ReactNode;
}

interface CanvasBoundaryState {
  readonly hasError: boolean;
  readonly message: string;
}

/**
 * React error boundary shell reserved for isolating future WebGL/R3F canvas failures
 * from the rest of the application UI.
 */
export class CanvasBoundary extends Component<
  CanvasBoundaryProps,
  CanvasBoundaryState
> {
  public override state: CanvasBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): CanvasBoundaryState {
    return {
      hasError: true,
      message: error.message,
    };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('CanvasBoundary caught an error:', error, info);
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <section className="roxthon-card roxthon-error" role="alert">
          <h2>Graphics Surface Error</h2>
          <p>{this.state.message || 'Unable to initialize graphics view.'}</p>
        </section>
      );
    }
    return this.props.children;
  }
}
