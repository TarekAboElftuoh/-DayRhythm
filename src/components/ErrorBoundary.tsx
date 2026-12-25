import React from 'react';
import { Check, ChevronDown, ClipboardCopy, RefreshCw, TriangleAlert } from 'lucide-react';
import { reportError } from '../services/errorTracking';
import { GlassButton } from './ui/GlassButton';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  sectionTitle?: string;
  compact?: boolean;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorDetails: string;
  copyStatus: 'idle' | 'copied' | 'failed';
}

const COPY_LABELS = { idle: 'نسخ تفاصيل الخطأ', copied: 'تم النسخ', failed: 'تعذر النسخ' } as const;

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorDetails: '',
      copyStatus: 'idle',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'حدث خطأ غير متوقع أثناء التشغيل.',
      errorDetails: error?.stack || '',
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const details = [error?.stack, errorInfo?.componentStack].filter(Boolean).join('\n\n');
    if (details) {
      this.setState({ errorDetails: details });
    }
    console.error('[ErrorBoundary]', this.props.sectionTitle || 'root', error, errorInfo);
    reportError(error, { section: this.props.sectionTitle || 'root' });
  }

  private handleReset = (): void => {
    this.setState({
      hasError: false,
      errorMessage: '',
      errorDetails: '',
      copyStatus: 'idle',
    });
    this.props.onReset?.();
  };

  private handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(this.state.errorDetails || this.state.errorMessage);
      this.setState({ copyStatus: 'copied' });
    } catch {
      this.setState({ copyStatus: 'failed' });
    }
    setTimeout(() => this.setState({ copyStatus: 'idle' }), 2000);
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { sectionTitle, compact = false } = this.props;
    const { copyStatus } = this.state;
    const CopyIcon = copyStatus === 'copied' ? Check : ClipboardCopy;
    const card = (
      <div
        dir="rtl"
        role="alert"
        className={`w-full rounded-2xl border border-[var(--dr-aqua)]/35 bg-[var(--bg-card,var(--dr-well))]/95 p-5 space-y-3.5 text-zinc-100 shadow-lg ${
          compact ? '' : 'max-w-md'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--dr-aqua)]/10 border border-[var(--dr-aqua)]/35 flex items-center justify-center shrink-0 text-[var(--dr-aqua)]">
            <TriangleAlert strokeWidth={1.75} className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-zinc-100">
              حدث خطأ غير متوقع في هذا الجزء
            </h2>
            {sectionTitle && (
              <p className="text-xs text-zinc-400">القسم المتأثر: {sectionTitle}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton
            variant="primary"
            size="md"
            onClick={this.handleReset}
            className="text-xs"
          >
            <RefreshCw strokeWidth={1.75} className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </GlassButton>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 px-4 py-1.5 rounded-xl border border-[var(--dr-aqua)]/35 text-[var(--dr-aqua)] text-xs font-bold hover:bg-[var(--dr-aqua)]/10 inline-flex items-center gap-1.5 dr-press cursor-pointer"
          >
            <RefreshCw strokeWidth={1.75} className="w-4 h-4" />
            <span>تحديث الصفحة</span>
          </button>
          {(this.state.errorMessage || this.state.errorDetails) && (
            <button
              type="button"
              onClick={() => void this.handleCopy()}
              className="min-h-11 px-4 py-1.5 rounded-xl border border-ink/7 text-zinc-300 text-xs font-bold hover:text-zinc-100 inline-flex items-center gap-1.5 dr-press cursor-pointer"
            >
              <CopyIcon strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
              <span role="status">{COPY_LABELS[copyStatus]}</span>
            </button>
          )}
        </div>

        {(this.state.errorMessage || this.state.errorDetails) && (
          <details className="group rounded-xl border border-ink/7 bg-veil/35 px-3 py-2 text-xs">
            <summary className="cursor-pointer select-none list-none flex items-center justify-between text-zinc-400 hover:text-zinc-200">
              <span>تفاصيل الخطأ</span>
              <ChevronDown strokeWidth={1.75} className="w-4 h-4 transition-transform group-open:rotate-180" />
            </summary>
            <pre
              dir="ltr"
              className="select-text mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono-tabular text-xs leading-relaxed text-zinc-400"
            >
              {this.state.errorDetails || this.state.errorMessage}
            </pre>
          </details>
        )}
      </div>
    );

    if (compact) {
      return card;
    }

    return (
      <div
        dir="rtl"
        className="min-h-screen bg-well text-zinc-100 flex items-center justify-center p-6"
      >
        {card}
      </div>
    );
  }
}
