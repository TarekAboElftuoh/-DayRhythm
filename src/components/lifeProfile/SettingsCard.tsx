import React, { createContext, useContext } from 'react';
import { flatSurface } from '../ui/sheetTokens';
import { SettingsTopicIcon, type SettingsTopic } from '../settings/SettingsTopicIcon';

/** Label of the phone accordion around a card; null on PC, where cards keep their own frame. */
export const SettingsPaneLabel = createContext<string | null>(null);

/** Inside a phone accordion a section is a flat block, so controls get the full width. */
export const flatSection = 'border-t border-hairline pt-4 first:border-t-0 first:pt-0';

/** Section title: full size on a PC card, a quiet group label under a phone accordion title. */
export const sectionTitle = (pane: string | null) =>
  pane === null ? 'dr-phone-title text-sm font-bold text-ink' : 'dr-phone-meta text-xs font-semibold! text-[var(--text-muted)]';

/** Card shell shared by the Settings sections. */
export const SettingsCard: React.FC<{
  title: string;
  topic: SettingsTopic;
  children: React.ReactNode;
}> = ({ title, topic, children }) => {
  const pane = useContext(SettingsPaneLabel);
  // The accordion header already says it, icon included.
  const repeatsPane = pane !== null && title.startsWith(pane);
  return (
    <section dir="rtl" aria-label={title} className={`settings-card space-y-3 dr-phone-meta text-xs ${pane === null ? `rounded-2xl border p-4 ${flatSurface}` : flatSection}`}>
      {!repeatsPane && (
        <h3 className={`${sectionTitle(pane)} flex items-center gap-2`}>
          <SettingsTopicIcon topic={topic} />
          <span>{title}</span>
        </h3>
      )}
      {children}
    </section>
  );
};

export const settingsRow = 'flex min-h-11 items-center justify-between gap-3 border-b border-hairline py-2 last:border-b-0';

export const chipClass = (active: boolean) =>
  `min-h-[44px] pointer-fine:sm:min-h-[36px] px-3 py-1.5 rounded-xl border dr-phone-meta text-xs font-medium cursor-pointer dr-press ${
    active ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]' : 'border-[var(--dr-hairline)] text-zinc-400 hover:text-ink'
  }`;
