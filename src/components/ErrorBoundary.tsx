import React from 'react';
import { TriangleAlert, ChevronDown, Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { exportRawAppData } from '../utils/rawDataExport';
import { safeModeUrl } from '../utils/safeMode';
import { GlassButton } from './ui/GlassButton';
import { tr } from '../engines/i18nLive';

const RECOVERY_BUTTON = 'min-h-11 px-4 py-1.5 rounded-xl border border-[var(--dr-aqua)]/35 text-[var(--dr-aqua)] text-xs font-bold hover:bg-[var(--dr-aqua)]/10 inline-flex items-center gap-1.5 dr-press cursor-pointer';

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
  exportNote?: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorDetails: '',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || tr('حدث خطأ غير متوقع أثناء التشغيل.', 'An unexpected error occurred.'),
      errorDetails: error?.stack || '',
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const details = [error?.stack, errorInfo?.componentStack].filter(Boolean).join('\n\n');
    if (details) {
      this.setState({ errorDetails: details });
    }
    console.error('[ErrorBoundary]', this.props.sectionTitle || 'root', error, errorInfo);
  }

  private handleReset = (): void => {
    this.setState({
      hasError: false,
      errorMessage: '',
      errorDetails: '',
    });
    this.props.onReset?.();
  };

  private handleExport = async (): Promise<void> => {
    const ok = await exportRawAppData();
    this.setState({ exportNote: ok ? tr('تم تصدير بياناتك', 'Your data was exported') : tr('تعذر التصدير على هذا الجهاز', 'Export failed on this device') });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { sectionTitle, compact = false } = this.props;
    const card = (
      <div
        dir={tr('rtl', 'ltr')}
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
              {tr('حدث خطأ غير متوقع في هذا الجزء', 'Something went wrong in this section')}
            </h2>
            {sectionTitle && (
              <p className="text-xs text-zinc-400">{tr('القسم المتأثر:', 'Affected section:')} {sectionTitle}</p>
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
            <span>{tr('إعادة المحاولة', 'Try again')}</span>
          </GlassButton>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 px-4 py-1.5 rounded-xl border border-[var(--dr-aqua)]/35 text-[var(--dr-aqua)] text-xs font-bold hover:bg-[var(--dr-aqua)]/10 inline-flex items-center gap-1.5 dr-press cursor-pointer"
          >
            <RefreshCw strokeWidth={1.75} className="w-4 h-4" />
            <span>{tr('تحديث الصفحة', 'Reload page')}</span>
          </button>
          <button type="button" onClick={() => void this.handleExport()} className={RECOVERY_BUTTON}>
            <Download strokeWidth={1.75} className="w-4 h-4" />
            <span>{tr('تصدير بياناتي', 'Export my data')}</span>
          </button>
          <button type="button" onClick={() => window.location.replace(safeModeUrl(window.location.href))} className={RECOVERY_BUTTON}>
            <ShieldCheck strokeWidth={1.75} className="w-4 h-4" />
            <span>{tr('فتح في الوضع الآمن', 'Open in safe mode')}</span>
          </button>
        </div>
        {this.state.exportNote && (
          <p role="status" className="text-xs text-zinc-400">{this.state.exportNote}</p>
        )}

        {(this.state.errorMessage || this.state.errorDetails) && (
          <details className="group rounded-xl border border-ink/7 bg-veil/35 px-3 py-2 text-xs">
            <summary className="cursor-pointer select-none list-none flex items-center justify-between text-zinc-400 hover:text-zinc-200">
              <span>{tr('تفاصيل الخطأ', 'Error details')}</span>
              <ChevronDown strokeWidth={1.75} className="w-4 h-4 transition-transform group-open:rotate-180" />
            </summary>
            <pre
              dir="ltr"
              className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono-tabular text-xs leading-relaxed text-zinc-400"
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
        dir={tr('rtl', 'ltr')}
        className="min-h-screen bg-well text-zinc-100 flex items-center justify-center p-6"
      >
        {card}
      </div>
    );
  }
}
