import React from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import type { TaskRecurrence } from '../../types/rhythm/dayTask';
import { CreateEventDatePicker } from '../dashboard/CreateEventDatePicker';
import { chipClass } from './DurationPicker';

type Mode = 'none' | 'daily' | 'weekly' | 'monthly' | 'completion';

const MODES: ReadonlyArray<{ mode: Mode; label: string }> = [
  { mode: 'none', label: 'لا يتكرر' },
  { mode: 'daily', label: 'يومي' },
  { mode: 'weekly', label: 'أسبوعي' },
  { mode: 'monthly', label: 'شهري' },
  { mode: 'completion', label: 'بعد الإنجاز' },
];
const WEEKDAYS = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];

const modeOf = (rec: TaskRecurrence | undefined): Mode => (!rec ? 'none' : rec.basis === 'completion' ? 'completion' : rec.freq);

function build(mode: Mode, anchorIso: string, until: string | undefined): TaskRecurrence | undefined {
  if (mode === 'none') return undefined;
  const end = until ? { until } : {};
  const day = new Date(`${anchorIso}T00:00:00Z`);
  if (mode === 'completion') return { freq: 'daily', interval: 1, basis: 'completion', ...end };
  if (mode === 'weekly') return { freq: 'weekly', interval: 1, byWeekday: [day.getUTCDay()], ...end };
  if (mode === 'monthly') return { freq: 'monthly', interval: 1, byMonthDay: day.getUTCDate(), ...end };
  return { freq: 'daily', interval: 1, ...end };
}

const Stepper: React.FC<{ label: React.ReactNode; name: string; value: number; max: number; onChange: (v: number) => void }> = ({ label, name, value, max, onChange }) => (
  <div className="flex items-center gap-1 text-xs text-zinc-300">
    <button type="button" aria-label={`إنقاص ${name}`} disabled={value <= 1} onClick={() => onChange(value - 1)} className={`${chipClass(false)} disabled:opacity-40`}>
      <Minus strokeWidth={1.75} className="h-4 w-4" />
    </button>
    <span className="min-w-[96px] text-center">{label}</span>
    <button type="button" aria-label={`زيادة ${name}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={`${chipClass(false)} disabled:opacity-40`}>
      <Plus strokeWidth={1.75} className="h-4 w-4" />
    </button>
  </div>
);

export const RecurrencePicker: React.FC<{
  value: TaskRecurrence | undefined;
  onChange: (rec: TaskRecurrence | undefined) => void;
  /** Date the series starts from; picks the default weekday / month day. */
  anchorIso: string;
  todayIso: string;
}> = ({ value, onChange, anchorIso, todayIso }) => {
  const mode = modeOf(value);
  const set = (rec: TaskRecurrence | undefined) => { haptic('tick'); onChange(rec); };
  const days = value?.byWeekday ?? [];
  // Firestore rejects a nested `undefined`: the key is removed, not blanked.
  const clearUntil = () => {
    if (!value) return;
    const next: TaskRecurrence = { ...value };
    delete next.until;
    set(next);
  };
  const toggleDay = (d: number) => {
    if (!value) return;
    const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b);
    if (next.length) set({ ...value, byWeekday: next });
  };

  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label="التكرار" className="flex flex-wrap gap-1">
        {MODES.map((m) => (
          <button key={m.mode} type="button" role="radio" aria-checked={mode === m.mode} onClick={() => { if (m.mode !== mode) set(build(m.mode, anchorIso, value?.until)); }} className={chipClass(mode === m.mode)}>
            {m.label}
          </button>
        ))}
      </div>
      {mode === 'weekly' && (
        <div role="group" aria-label="أيام الأسبوع" className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((label, d) => (
            <button key={label} type="button" aria-pressed={days.includes(d)} onClick={() => toggleDay(d)} className={`${chipClass(days.includes(d))} min-w-0! px-0!`}>
              {label}
            </button>
          ))}
        </div>
      )}
      {value && mode === 'monthly' && (
        <Stepper name="يوم الشهر" max={31} value={value.byMonthDay ?? Number(anchorIso.slice(8, 10))} onChange={(byMonthDay) => set({ ...value, byMonthDay })}
          label={<>يوم <bdi dir="ltr">{value.byMonthDay ?? Number(anchorIso.slice(8, 10))}</bdi></>} />
      )}
      {value && mode === 'completion' && (
        <Stepper name="الفاصل" max={365} value={value.interval} onChange={(interval) => set({ ...value, interval })}
          label={<>بعد <bdi dir="ltr">{value.interval}</bdi> يوم</>} />
      )}
      {value && (
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span>ينتهي</span>
          <div className="h-11 min-w-[104px] [&>div]:h-full">
            <CreateEventDatePicker value={value.until ?? anchorIso} todayIso={todayIso} onPick={(until) => set({ ...value, until })} />
          </div>
          {value.until ? (
            <button type="button" aria-label="إلغاء تاريخ الانتهاء" onClick={clearUntil} className={chipClass(false)}>
              <X strokeWidth={1.75} className="h-4 w-4" />
            </button>
          ) : <span className="text-zinc-500">(مستمر)</span>}
        </div>
      )}
    </div>
  );
};
