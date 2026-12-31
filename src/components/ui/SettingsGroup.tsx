import React from 'react';
import { SettingsTopicIcon, type SettingsTopic } from '../settings/SettingsTopicIcon';

type IconType = React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>;

/** One glass surface per topic; rows are split by hairlines, never by nested cards. */
export const SettingsGroup: React.FC<
  { title: string; children: React.ReactNode } & (
    | { topic: SettingsTopic; Icon?: never }
    | { Icon: IconType; topic?: never }
  )
> = ({ title, topic, Icon, children }) => (
  <section dir="rtl" className="glass-card rounded-2xl border px-4 pb-1 pt-4">
    <h2 className="flex items-center gap-2.5 pb-2 dr-phone-title text-lg font-bold text-ink [&>svg]:text-[var(--dr-aqua)]">
      {Icon ? (
        <Icon strokeWidth={1.75} className="h-5 w-5 shrink-0" aria-hidden="true" />
      ) : (
        <SettingsTopicIcon topic={topic!} />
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
  /** Bare icon in its own column, so labels line up. */
  icon?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ id, label, hint, stacked, icon, children }) => (
  <div data-stacked={stacked || undefined} className={`min-h-14 py-3 has-[+[data-stacked]]:border-b-0! ${stacked ? 'space-y-2' : 'flex items-center justify-between gap-3'}`}>
    {icon && <span aria-hidden="true" className="inline-flex w-5 shrink-0 justify-center text-[var(--dr-aqua)] [&>svg]:size-[18px]">{icon}</span>}
    <div className="min-w-0 flex-1">
      <div id={id} className="dr-phone-body text-sm font-semibold! text-ink">
        {label}
      </div>
      {hint && <div className="mt-0.5 dr-phone-meta text-[13px] leading-5 text-[var(--dr-ink-soft)]">{hint}</div>}
    </div>
    {children}
  </div>
);
