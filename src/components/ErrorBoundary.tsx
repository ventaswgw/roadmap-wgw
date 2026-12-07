import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'Error inesperado en la aplicación.';
    try {
      const parsed = JSON.parse(readable) as { error?: string; path?: string };
      if (parsed && parsed.error) {
        readable = `Error de acceso o sincronización (${parsed.path ?? 'Firestore'}): ${parsed.error}`;
      }
    } catch {
      // mantener mensaje original
    }
    return {
      hasError: true,
      message: readable,
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RoadMap ErrorBoundary:', error, info);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F6F4] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-neutral-200 rounded-lg p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h1 className="font-display text-base font-semibold text-neutral-900">
                  Se produjo un inconveniente de sincronización
                </h1>
                <p className="text-xs text-neutral-600 mt-1 leading-relaxed">
                  {this.state.message}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reintentar conexión</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
