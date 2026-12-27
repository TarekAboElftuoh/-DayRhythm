import React from 'react';
import type { DayTask } from '../../types/rhythm/dayTask';
import { RitualCardShell } from './RitualCardShell';

export type CarryChoice = 'today' | 'defer' | 'archive';

const CHOICES: ReadonlyArray<{ id: CarryChoice; label: string }> = [
  { id: 'today', label: 'لليوم' },
  { id: 'defer', label: 'غداً' },
  { id: 'archive', label: 'أرشفة' },
];
const SHOWN = 3;

export const MorningCarryCard: React.FC<{
  tasks: readonly DayTask[];
  onChoose: (task: DayTask, choice: CarryChoice) => void;
  onDismiss: () => void;
}> = ({ tasks, onChoose, onDismiss }) => (
  <RitualCardShell title="من الأمس، على مهل" dismissLabel="إخفاء لهذا اليوم" onDismiss={onDismiss}>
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
                aria-label={`${c.label}: ${t.title}`}
                className={`dr-press dr-press--chip min-h-11 px-3 rounded-xl border border-hairline text-xs text-zinc-300 hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] cursor-pointer ${
                  c.id === 'today' ? 'font-semibold' : 'font-medium'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </li>
      ))}
    </ul>
    {tasks.length > SHOWN && (
      <p className="text-xs text-zinc-400">
        وبعدها <bdi dir="ltr" className="font-mono-tabular">{tasks.length - SHOWN}</bdi> أخرى
      </p>
    )}
  </RitualCardShell>
);
