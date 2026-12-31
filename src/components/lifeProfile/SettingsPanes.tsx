import React, { useRef, useState } from 'react';
import { SettingsPaneLabel } from './SettingsCard';
import { CHOICE_ON } from '../ui/choiceStyles';
import { GlassAccordion } from '../ui/GlassAccordion';
import { SettingsTopicIcon, type SettingsTopic } from '../settings/SettingsTopicIcon';

export interface SettingsPane {
  id: string;
  label: string;
  node: React.ReactNode;
}

const SECTION_TOPICS: Record<string, SettingsTopic> = {
  day: 'days',
  prayer: 'prayer',
  sleep: 'sleep',
  body: 'water',
  alerts: 'alerts',
  location: 'location',
  gemini: 'memory',
  account: 'account',
};

/** Once a section has parted open (200 ms), bring it up when its content is below the fold. */
function revealSection(id: string) {
  window.setTimeout(() => {
    const el = document.getElementById(id);
    if (!el || el.getBoundingClientRect().bottom <= window.innerHeight) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, 220);
}

/** Phone: collapsible sections with first open. PC: section list beside the content. */
export const SettingsPanes: React.FC<{ sections: SettingsPane[]; twoPane: boolean }> = ({ sections, twoPane }) => {
  const [activeId, setActiveId] = useState(sections[0]?.id);
  const paneRef = useRef<HTMLDivElement>(null);

  if (!twoPane) {
    return (
      <div className="space-y-2.5">
        {sections.map((s, idx) => {
          const topic = SECTION_TOPICS[s.id];
          return (
            <div key={s.id} id={`settings-section-${s.id}`} className="scroll-mt-16">
            <GlassAccordion
              title={s.label}
              icon={topic ? <SettingsTopicIcon topic={topic} /> : undefined}
              defaultOpen={idx === 0}
              onOpenChange={(open) => { if (open) revealSection(`settings-section-${s.id}`); }}
            >
              <SettingsPaneLabel value={s.label}>{s.node}</SettingsPaneLabel>
            </GlassAccordion>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex gap-4">
      <nav aria-label="أقسام الإعدادات" className="w-48 shrink-0 overflow-y-auto space-y-1">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={s.id === activeId ? 'true' : undefined}
            onClick={() => { setActiveId(s.id); paneRef.current?.scrollTo(0, 0); }}
            className={`dr-press w-full flex min-h-12 items-center gap-2.5 px-3 rounded-xl border text-start text-sm cursor-pointer [&>svg]:text-[var(--dr-aqua)] transition-colors ${
              s.id === activeId ? CHOICE_ON : 'border-transparent font-semibold text-[var(--dr-ink-soft)] hover:text-ink'
            }`}
          >
            {SECTION_TOPICS[s.id] && <SettingsTopicIcon topic={SECTION_TOPICS[s.id]} />}
            <span>{s.label}</span>
          </button>
        ))}
      </nav>
      {/* Sections stay mounted so their local state survives switching. */}
      <div ref={paneRef} className="flex-1 min-w-0 overflow-y-auto pb-16">
        {sections.map((s) => (
          <div
            key={s.id}
            hidden={s.id !== activeId}
            className="motion-safe:starting:opacity-0 motion-safe:transition-opacity motion-safe:duration-[180ms] motion-safe:ease-out"
          >
            {s.node}
          </div>
        ))}
      </div>
    </div>
  );
};
