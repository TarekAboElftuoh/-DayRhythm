import React from 'react';
import type { DayTask } from '../../types/rhythm/dayTask';
import { RitualCardShell } from './RitualCardShell';
import { useTr } from '../../engines/i18nLive';

export type CarryChoice = 'today' | 'defer' | 'archive';

const CHOICES: ReadonlyArray<{ id: CarryChoice; label: readonly [string, string] }> = [
  { id: 'today', label: ['لليوم', 'Today'] as const },
  { id: 'defer', label: ['غداً', 'Tomorrow'] as const },
  { id: 'archive', label: ['أرشفة', 'Archive'] as const },
];
const SHOWN = 3;

export const MorningCarryCard: React.FC<{
  tasks: readonly DayTask[];
  onChoose: (task: DayTask, choice: CarryChoice) => void;
  onDismiss: () => void;
}> = ({ tasks, onChoose, onDismiss }) => {
  const tr = useTr();
  return (
  <RitualCardShell title={tr('من الأمس، على مهل', 'From yesterday, no rush')} dismissLabel={tr('إخفاء لهذا اليوم', 'Hide for today')} onDismiss={onDismiss}>
    <ul className="space-y-3">
      {tasks.slice(0, SHOWN).map((t) => (
        <li key={t.id} className="space-y-2">
          <p className="text-zinc-200 font-semibold break-words" dir="auto">{t.title}</p>
          <div className="grid grid-cols-3 gap-2">
            {CHOICES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onChoose(t, c.id)}
                aria-label={`${tr(...c.label)}: ${t.title}`}
                className={`dr-press min-h-11 px-3 rounded-xl border border-hairline text-xs text-zinc-300 hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] cursor-pointer ${
                  c.id === 'today' ? 'font-semibold' : 'font-medium'
                }`}
              >
                {tr(...c.label)}
              </button>
            ))}
          </div>
        </li>
      ))}
    </ul>
    {tasks.length > SHOWN && (
      <p className="text-xs text-zinc-400">
        {tr('وبعدها', 'Then')} <bdi dir="ltr" className="font-mono-tabular">{tasks.length - SHOWN}</bdi> {tr('أخرى', 'more')}
      </p>
    )}
  </RitualCardShell>
  );
};
