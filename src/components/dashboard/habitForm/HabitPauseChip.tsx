import React, { useId, useState } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { CirclePause } from 'lucide-react';
import { CreateEventDatePicker } from '../CreateEventDatePicker';
import { PillGroup } from '../../ui/scrub/PillGroup';
import { haptic } from '../../../services/hapticBridge';
import type { DynamicHabit } from '../../../types/rhythm/habits';
import type { HabitPause, HabitPauseKind } from '../../../types/rhythm/waveOne';
import {
  activeHabitPause, HABIT_PAUSE_LABELS, habitConsistency, habitConsistencyRatio, habitDayState, type HabitDayAction,
} from '../../../engines/rhythm/habitPause';

interface HabitPauseControlsProps {
  habit: DynamicHabit;
  today: string;
  pause?: HabitPause | null;
  onHabitDayAction: (action: HabitDayAction) => void;
}

const KINDS: ReadonlyArray<{ id: HabitPauseKind; label: string }> = (['travel', 'illness', 'fasting', 'rest'] as const)
  .map((id) => ({ id, label: HABIT_PAUSE_LABELS[id] }));
const DAY_LABEL = new Intl.DateTimeFormat('ar-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayLabel = (iso: string) => DAY_LABEL.format(new Date(`${iso}T00:00:00Z`));

const BUTTON = 'dr-press min-h-11 cursor-pointer rounded-xl border border-hairline bg-[var(--bg-surface)] px-3 text-ink transition-colors hover:border-[var(--dr-aqua)]';
const CHIP = 'dr-press dr-press--chip flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl border px-3 text-start dr-phone-meta text-xs font-medium transition-colors';

/** One 44px chip for the profile-wide habit pause; the options open underneath it. */
export function HabitPauseControls({ habit, today, pause, onHabitDayAction }: HabitPauseControlsProps) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<HabitPauseKind>('rest');
  const [until, setUntil] = useState(today);
  const reduced = useReducedMotion();
  const panelId = useId();
  const active = activeHabitPause(pause, today);
  const state = habitDayState(habit, today, today);
  const ratio = habitConsistencyRatio(habitConsistency(habit, today, pause));
  const chipText = active
    ? `متوقفة · ${HABIT_PAUSE_LABELS[active.kind]} · حتى ${dayLabel(active.endDate)}`
    : state === 'skipped' ? 'تم تخطي اليوم' : 'توقف العادات';
  const chipTone = active
    ? 'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
    : `border-hairline bg-[var(--bg-surface)] ${state === 'skipped' ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)]'}`;
  const setPause = (next: HabitPause | null) => {
    onHabitDayAction({ kind: 'set-pause', pause: next });
    haptic('tick');
    setOpen(false);
  };

  return (
    <div dir="rtl" className="space-y-2 dr-phone-meta text-xs text-[var(--text-muted)]">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)} className={`${CHIP} ${chipTone}`}>
        <CirclePause strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">{chipText}</span>
      </button>
      <div id={panelId}>
        <AnimatePresence initial={false}>
          {open && (
            <m.div
              initial={{ opacity: 0, y: reduced ? 0 : -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduced ? 0 : -4 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="space-y-2 rounded-xl border border-hairline bg-[var(--bg-surface)] p-3"
            >
              {active ? (
                <>
                  <button type="button" className={`${BUTTON} w-full text-[var(--dr-aqua)]`} onClick={() => setPause(null)}>استئناف العادات</button>
                  <p>الإيقاف يشمل كل العادات</p>
                  {active.kind === 'fasting' && <p>راجع مواعيد جرعات النهار خلال الصيام</p>}
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <span className="shrink-0">السبب</span>
                    <PillGroup options={KINDS} value={kind} onChange={setKind} layoutId="habit-pause-kind" label="سبب التوقف" className="min-w-0 flex-1" />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="shrink-0">حتى</span>
                    <div className="h-11 min-w-0 flex-1">
                      <CreateEventDatePicker value={until} todayIso={today} label={dayLabel(until)} onPick={(iso) => { if (iso >= today) setUntil(iso); }} />
                    </div>
                  </div>
                  <p>يشمل كل العادات حتى هذا التاريخ</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={`${BUTTON} flex-1 text-[var(--dr-aqua)]`} onClick={() => setPause({ kind, startDate: today, endDate: until })}>
                      إيقاف كل العادات
                    </button>
                    {(state === 'due' || state === 'skipped') && (
                      <button type="button" className={BUTTON} onClick={() => onHabitDayAction({ kind: state === 'due' ? 'skip' : 'unskip' })}>
                        {state === 'due' ? 'تخطي هذه العادة اليوم' : 'التراجع عن التخطي'}
                      </button>
                    )}
                  </div>
                </>
              )}
              <p>الانتظام خلال <bdi dir="ltr" className="tabular-nums">30</bdi> يوماً · {ratio === null ? 'لا أيام مستحقة بعد' : <bdi dir="ltr" className="tabular-nums">{Math.round(100 * ratio)}%</bdi>}</p>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
