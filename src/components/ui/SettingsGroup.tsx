import React from 'react';
import { FluentEmoji } from '../FluentEmoji';

type IconType = React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>;

/** Decorative 20px emoji in a fixed slot, so section titles line up. */
export const SectionEmoji: React.FC<{ emoji: string }> = ({ emoji }) => (
  <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center">
    <FluentEmoji emoji={emoji} size={20} />
  </span>
);

/** One glass surface per topic; rows are split by hairlines, never by nested cards. */
export const SettingsGroup: React.FC<
  { title: string; children: React.ReactNode } & (
    | { emoji: string; Icon?: never }
    | { Icon: IconType; emoji?: never }
  )
> = ({ title, emoji, Icon, children }) => (
  <section dir="rtl" className="glass-card rounded-2xl border px-4 pb-1 pt-4">
    <h2 className="flex items-center gap-2 pb-2 dr-phone-title text-sm font-bold text-[var(--text-primary)]">
      {Icon ? (
        <Icon strokeWidth={1.75} className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
      ) : (
        <SectionEmoji emoji={emoji!} />
      )}
      <span>{title}</span>
    </h2>
    <div className="divide-y divide-[var(--border-locked)]">{children}</div>
  </section>
);

export const SettingsRow: React.FC<{
  id?: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  stacked?: boolean;
  children?: React.ReactNode;
}> = ({ id, label, hint, stacked, children }) => (
  <div className={`min-h-14 py-3 ${stacked ? 'space-y-2' : 'flex items-center justify-between gap-4'}`}>
    <div className="min-w-0">
      <div id={id} className="dr-phone-body text-xs font-semibold text-[var(--text-primary)]">
        {label}
      </div>
      {hint && <div className="mt-1 dr-phone-meta text-xs leading-relaxed text-[var(--text-muted)]">{hint}</div>}
    </div>
    {children}
  </div>
);
