import React from 'react';
import type { LucideIcon } from 'lucide-react';

/** Empty list placeholder: large faint icon, short line, and one call to action. */
export const EmptyState: React.FC<{
  icon: LucideIcon;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon: Icon, title, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center gap-3 py-5 text-center">
    <Icon className="w-6 h-6 text-[var(--text-muted)] opacity-40" strokeWidth={1.75} aria-hidden="true" />
    <p className="text-sm text-[var(--text-muted)]">{title}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="glass-btn min-h-[44px] px-4 rounded-xl text-sm font-medium cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
