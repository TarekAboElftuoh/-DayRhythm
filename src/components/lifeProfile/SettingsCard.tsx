import React from 'react';

type Icon = React.ComponentType<{ className?: string; strokeWidth?: number }>;

/** Card shell shared by the Settings sections. */
export const SettingsCard: React.FC<{
  title: string;
  Icon: Icon;
  children: React.ReactNode;
}> = ({ title, Icon: SectionIcon, children }) => (
  <section dir="rtl" className="rounded-2xl border border-white/[0.07] bg-black p-4 space-y-3 text-xs">
    <h3 className="text-sm font-bold text-white flex items-center gap-2">
      <SectionIcon strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
      <span>{title}</span>
    </h3>
    {children}
  </section>
);

export const chipClass = (active: boolean) =>
  `min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
    active ? 'border-[var(--dr-aqua)] bg-[#7FFFD4]/15 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400 hover:text-white'
  }`;
