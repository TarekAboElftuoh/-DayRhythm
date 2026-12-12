import React from 'react';
import { flatSurface } from '../ui/sheetTokens';

type Icon = React.ComponentType<{ className?: string; strokeWidth?: number }>;

/** Card shell shared by the Settings sections. */
export const SettingsCard: React.FC<{
  title: string;
  Icon: Icon;
  children: React.ReactNode;
}> = ({ title, Icon: SectionIcon, children }) => (
  <section dir="rtl" className={`settings-card rounded-2xl border p-4 space-y-3 text-xs ${flatSurface}`}>
    <h3 className="text-sm font-bold text-white flex items-center gap-2">
      <SectionIcon strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
      <span>{title}</span>
    </h3>
    {children}
  </section>
);

export const settingsRow = 'flex min-h-11 items-center justify-between gap-3 border-b border-[var(--dr-hairline)] py-2 last:border-b-0';

export const chipClass = (active: boolean) =>
  `min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
    active ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]' : 'border-[var(--dr-hairline)] text-zinc-400 hover:text-white'
  }`;
