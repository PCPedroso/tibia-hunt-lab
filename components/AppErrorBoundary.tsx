'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

function isExternalExtensionDisconnectError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as {
    code?: unknown;
    message?: unknown;
    name?: unknown;
    stack?: unknown;
  };
  const stack = typeof candidate.stack === 'string' ? candidate.stack : '';
  const message =
    typeof candidate.message === 'string' ? candidate.message : '';
  if (stack.includes('chrome-extension://')) {
    return true;
  }
  if (
    candidate.code === 4900 &&
    message === 'Message channel disconnected'
  ) {
    return true;
  }
  return false;
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  private handleWindowError = (event: ErrorEvent) => {
    if (
      event.filename?.startsWith('chrome-extension://') ||
      isExternalExtensionDisconnectError(event.error)
    ) {
      event.preventDefault();
    }
  };

  private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (isExternalExtensionDisconnectError(event.reason)) {
      event.preventDefault();
    }
  };

  componentDidMount() {
    window.addEventListener('error', this.handleWindowError, true);
    window.addEventListener(
      'unhandledrejection',
      this.handleUnhandledRejection,
      true,
    );
  }

  componentWillUnmount() {
    window.removeEventListener('error', this.handleWindowError, true);
    window.removeEventListener(
      'unhandledrejection',
      this.handleUnhandledRejection,
      true,
    );
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--thl-bg)] text-[var(--thl-text)]">
          <div className="max-w-md w-full p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-4">
            <h1 className="font-display text-xl font-semibold">
              Tibia HuntLab
            </h1>
            <p className="text-sm text-[var(--thl-text-muted)]">
              Ocorreu um erro inesperado ao sincronizar os dados. Suas
              configurações locais permanecem seguras.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-sm font-semibold cursor-pointer"
            >
              Recarregar aplicativo
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
