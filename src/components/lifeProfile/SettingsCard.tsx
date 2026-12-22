import React from 'react';
import { flatSurface } from '../ui/sheetTokens';
import { SettingsTopicIcon, type SettingsTopic } from '../settings/SettingsTopicIcon';

/** Card shell shared by the Settings sections. */
export const SettingsCard: React.FC<{
  title: string;
  topic: SettingsTopic;
  children: React.ReactNode;
}> = ({ title, topic, children }) => (
  <section dir="rtl" className={`settings-card rounded-2xl border p-4 space-y-3 dr-phone-meta text-xs ${flatSurface}`}>
    <h3 className="dr-phone-title text-sm font-bold text-ink flex items-center gap-2">
      <SettingsTopicIcon topic={topic} />
      <span>{title}</span>
    </h3>
    {children}
  </section>
);

export const settingsRow = 'flex min-h-11 items-center justify-between gap-3 border-b border-hairline py-2 last:border-b-0';

export const chipClass = (active: boolean) =>
  `min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border dr-phone-meta text-xs font-medium cursor-pointer dr-press dr-press--chip ${
    active ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]' : 'border-[var(--dr-hairline)] text-zinc-400 hover:text-ink'
  }`;
