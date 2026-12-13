import React from 'react';
import type { LucideIcon } from 'lucide-react';

/** Use a concise MSA title and at most one action. */
export const EmptyState: React.FC<{
  icon: LucideIcon;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon: Icon, title, actionLabel, onAction }) => (
  <div dir="rtl" className="flex flex-col items-center justify-center gap-3 py-5 text-center">
    <Icon className="w-6 h-6 text-[var(--text-muted)] opacity-40" strokeWidth={1.75} aria-hidden="true" />
    <p className="text-sm text-[var(--text-muted)]">{title.trim().replace(/[.۔]+$/, '')}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="dr-press glass-btn min-h-11 min-w-11 px-4 rounded-xl text-sm font-medium cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
