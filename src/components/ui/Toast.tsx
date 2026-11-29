import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

const TONE: Record<ToastTone, { Icon: typeof Info; iconClass: string }> = {
  success: { Icon: CheckCircle2, iconClass: 'text-[var(--dr-success)]' },
  error: { Icon: XCircle, iconClass: 'text-[var(--dr-danger)]' },
  warning: { Icon: AlertTriangle, iconClass: 'text-[var(--dr-warning)]' },
  info: { Icon: Info, iconClass: 'text-[var(--dr-aqua)]' },
};

/** One toast shape for success, error and info messages; the icon carries the type. */
export const Toast: React.FC<{ message: string; tone?: ToastTone }> = ({ message, tone = 'info' }) => {
  const { Icon, iconClass } = TONE[tone];
  return (
    <div
      role="status"
      className="fixed top-[calc(env(safe-area-inset-top)+4rem)] inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:max-w-lg z-50 glass-elevated rounded-xl border px-4 py-2.5 flex items-center gap-2 text-xs font-semibold text-[var(--dr-aqua)] break-words"
    >
      <Icon className={`w-4 h-4 shrink-0 ${iconClass}`} strokeWidth={1.75} aria-hidden="true" />
      <span className="min-w-0">{message}</span>
    </div>
  );
};
