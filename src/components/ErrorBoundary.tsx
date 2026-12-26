import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
    isPermissionError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'Terjadi kesalahan pada aplikasi.';
    let isPermissionError = false;
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && parsed.operationType && parsed.error) {
        isPermissionError = String(parsed.error).toLowerCase().includes('permission');
        message = `${parsed.error} (Operasi: ${parsed.operationType}, Path: ${parsed.path || '-'})`;
      }
    } catch {
      // Bukan JSON FirestoreErrorInfo
    }
    return {
      hasError: true,
      errorMessage: message,
      isPermissionError,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-lg w-full glass-panel rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-red-700 dark:text-red-400">
                {this.state.isPermissionError ? 'Akses Ditolak oleh Keamanan Database' : 'Gangguan Aplikasi'}
              </p>
              <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                Terjadi Kesalahan Saat Memuat Data
              </h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 break-words glass-subtle border rounded-lg p-3 font-mono">
              {this.state.errorMessage}
            </p>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Muat Ulang Halaman
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '', isPermissionError: false })}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 glass-input border hover:bg-white/75 dark:hover:bg-slate-800/60 rounded-lg transition-colors whitespace-nowrap"
              >
                Coba Kembali
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
