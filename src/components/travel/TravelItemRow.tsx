import React from 'react';
import { CirclePause, RotateCcw } from 'lucide-react';
import { TruncatedTitle } from '../ui/TruncatedTitle';
import { GlassButton } from '../ui/GlassButton';

/** One tappable travel item. The section header names the action once; the row carries it for screen readers. */
export const TravelItemRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  deferred?: boolean;
  onClick: () => void;
}> = ({ icon, title, subtitle, deferred = false, onClick }) => {
  const ActionIcon = deferred ? RotateCcw : CirclePause;
  return (
    <GlassButton
      variant="default"
      size="md"
      onClick={onClick}
      aria-label={`${deferred ? 'استعادة' : 'تأجيل'} ${title}`}
      className={`w-full min-h-[44px] justify-between! gap-3 px-3 text-start ${
        deferred
          ? 'border-amber-400/30 sun:border-amber-600/30 bg-amber-400/10 sun:bg-amber-500/[0.08] hover:bg-emerald-400/10 hover:border-emerald-400/40'
          : 'hover:border-amber-400/40 hover:bg-amber-400/[0.05]'
      }`}
    >
      <span className="flex items-center gap-2 min-w-0">
        {icon}
        <span className="min-w-0">
          <TruncatedTitle className={`dr-phone-meta text-xs font-medium ${deferred ? 'text-amber-100' : 'text-ink'}`}>{title}</TruncatedTitle>
          {subtitle && <TruncatedTitle className="dr-phone-meta text-xs text-[var(--text-muted)]">{subtitle}</TruncatedTitle>}
        </span>
      </span>
      <ActionIcon strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
    </GlassButton>
  );
};
