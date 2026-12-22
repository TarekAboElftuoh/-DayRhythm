import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { FluentEmoji } from '../FluentEmoji';

/** Use a concise MSA title and at most one action. */
export const EmptyState: React.FC<{
  icon?: LucideIcon;
  emoji?: string;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}> = ({ icon: Icon, emoji, title, actionLabel, onAction, compact = false }) => {
  const cleanTitle = title.trim().replace(/[.۔]+$/, '');
  const visual = emoji ? (
    <FluentEmoji emoji={emoji} size={20} className="shrink-0" />
  ) : Icon ? (
    <Icon className="w-5 h-5 text-[var(--text-muted)] opacity-50 shrink-0" strokeWidth={1.75} aria-hidden="true" />
  ) : null;

  if (compact) {
    return (
      <div dir="rtl" className="flex items-center justify-between gap-3 py-1">
        <div className="flex items-center gap-2 min-w-0">
          {visual}
          <p className="text-sm text-[var(--text-muted)] truncate">{cleanTitle}</p>
        </div>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="dr-press glass-btn min-h-11 min-w-11 px-3 rounded-xl text-sm font-medium shrink-0 cursor-pointer"
          >
            {actionLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div dir="rtl" className="flex flex-col items-center justify-center gap-3 py-5 text-center">
      {visual}
      <p className="text-sm text-[var(--text-muted)]">{cleanTitle}</p>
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
};
