import React from 'react';
import { createPortal } from 'react-dom';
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
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      role="status"
      className="pointer-events-none fixed z-[45] inset-x-7 top-[calc(env(safe-area-inset-top)+4rem)] mx-auto w-fit max-w-[min(32rem,calc(100%-3.5rem))] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-4 py-3 flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]"
    >
      <Icon className={`w-4 h-4 shrink-0 ${iconClass}`} strokeWidth={1.75} aria-hidden="true" />
      <span dir="auto" className="min-w-0 break-words">{message}</span>
    </div>,
    document.body,
  );
};
