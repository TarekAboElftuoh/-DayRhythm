import React, { useEffect, useRef, useState } from 'react';
import { m, type MotionValue } from 'framer-motion';
import { GlassButton } from '../../ui/GlassButton';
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

export function HabitPauseControls({ habit, today, pause, onHabitDayAction }: HabitPauseControlsProps) {
  const [kind, setKind] = useState<HabitPauseKind>('rest');
  const [until, setUntil] = useState(today);
  const active = activeHabitPause(pause, today);
  const state = habitDayState(habit, today, today);
  const ratio = habitConsistencyRatio(habitConsistency(habit, today, pause));
  const buttonClass = 'min-h-[44px] rounded-lg border border-[var(--border-subtle)] px-3 transition-colors hover:border-[var(--dr-aqua)]';
  const startPause = () => {
    if (!until || until < today) return;
    onHabitDayAction({ kind: 'set-pause', pause: { kind, startDate: today, endDate: until } });
  };
  return (
    <fieldset dir="rtl" className="space-y-2 rounded-xl border border-[var(--border-subtle)] p-3 text-xs text-[var(--text-secondary)]">
      <legend className="px-1">توقف العادات</legend>
      <div className="flex flex-wrap items-center gap-2">
        {active ? (
          <>
            <span role="status">العادات متوقفة مؤقتاً · {HABIT_PAUSE_LABELS[active.kind]}</span>
            <button type="button" className={buttonClass} onClick={() => onHabitDayAction({ kind: 'set-pause', pause: null })}>استئناف العادات</button>
          </>
        ) : (
          <>
            <label className="flex items-center gap-2">
              السبب
              <select className={buttonClass} value={kind} onChange={(event) => {
                const selected = event.target.value;
                if (selected === 'travel' || selected === 'illness' || selected === 'fasting' || selected === 'rest') setKind(selected);
              }}>
                <option value="travel">سفر</option>
                <option value="illness">مرض</option>
                <option value="fasting">صيام</option>
                <option value="rest">راحة</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              حتى
              <input dir="ltr" className={buttonClass} type="date" min={today} value={until} onChange={(event) => setUntil(event.target.value)} />
            </label>
            <button type="button" className={buttonClass} disabled={!until || until < today} onClick={startPause}>إيقاف العادات مؤقتاً</button>
          </>
        )}
      </div>
      {active?.kind === 'fasting' && <p>راجع مواعيد جرعات النهار خلال الصيام.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>الانتظام خلال ٣٠ يوماً · {ratio === null ? 'لا توجد أيام مستحقة بعد' : <bdi dir="ltr">{Math.round(100 * ratio)}%</bdi>}</span>
        {!active && (state === 'due' || state === 'skipped') && (
          <button type="button" className={buttonClass} onClick={() => onHabitDayAction({ kind: state === 'due' ? 'skip' : 'unskip' })}>
            {state === 'due' ? 'تخطي هذه العادة اليوم' : 'التراجع عن التخطي'}
          </button>
        )}
      </div>
    </fieldset>
  );
}

interface HabitFormFooterProps {
  isEditing: boolean;
  canSave: boolean;
  holdProgress: MotionValue<number>;
  onSaveTap: () => void;
  onSaveHoldStart: () => void;
  onSaveHoldEnd: () => void;
  /** Explicit twin of the 450ms hold: saves as مؤجلة. */
  onSaveDeferred: () => void;
  onCancel: () => void;
  onDelete?: () => void;
  /** PC only: sits under the controls column, outside the scroll area. */
  aside?: React.ReactNode;
}

const CONFIRM_RESET_MS = 4000;

export const HabitFormFooter: React.FC<HabitFormFooterProps> = ({
  isEditing,
  canSave,
  holdProgress,
  onSaveTap,
  onSaveHoldStart,
  onSaveHoldEnd,
  onSaveDeferred,
  onCancel,
  onDelete,
  aside,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const resetTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
  }, []);

  const handleDeleteClick = () => {
    if (!onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => {
        resetTimer.current = null;
        setConfirmDelete(false);
      }, CONFIRM_RESET_MS);
      return;
    }
    if (resetTimer.current !== null) {
      window.clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
    setConfirmDelete(false);
    onDelete();
  };

  return (
    <div dir="rtl" className="shrink-0 flex flex-wrap items-center gap-2 pt-1 pb-3 sm:pb-0">
      <GlassButton
        variant="primary"
        size="md"
        disabled={!canSave}
        onPointerDown={onSaveHoldStart}
        onPointerUp={onSaveHoldEnd}
        onPointerLeave={onSaveHoldEnd}
        onPointerCancel={onSaveHoldEnd}
        onClick={onSaveTap}
        className="relative flex-1 min-w-[140px] min-h-[48px] sm:min-h-0 py-2.5 text-sm sm:text-xs font-bold"
        style={{ touchAction: 'none' }}
      >
        <span className="inline-flex items-center justify-center gap-2">
          {isEditing ? 'حفظ التعديل' : 'حفظ العادة'}
          <svg className="w-4 h-4 -rotate-90" viewBox="0 0 24 24" aria-hidden>
            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
            <m.circle
              cx="12"
              cy="12"
              r="9"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              pathLength={holdProgress}
            />
          </svg>
        </span>
      </GlassButton>
      <GlassButton
        variant="default"
        size="md"
        disabled={!canSave}
        onClick={onSaveDeferred}
        className="min-h-[48px] sm:min-h-0 py-2.5 px-3 text-sm sm:text-xs font-medium"
      >
        حفظ كمؤجلة
      </GlassButton>
      {isEditing && onDelete && (
        <GlassButton
          variant="danger"
          size="md"
          onClick={handleDeleteClick}
          className={`min-h-[48px] sm:min-h-0 py-2.5 px-3 text-sm sm:text-xs font-medium ${
            confirmDelete ? 'ring-1 ring-rose-500/60 font-bold' : ''
          }`}
        >
          {confirmDelete ? 'تأكيد الحذف' : 'حذف'}
        </GlassButton>
      )}
      <button
        type="button"
        onClick={onCancel}
        className="min-h-[48px] sm:min-h-0 py-2.5 px-4 rounded-xl border border-white/15 bg-black text-sm sm:text-xs text-zinc-300 hover:border-[var(--dr-aqua)]/40 cursor-pointer"
      >
        إلغاء
      </button>
      {aside && <div className="hidden lg:block lg:w-[clamp(260px,32%,360px)] shrink-0">{aside}</div>}
    </div>
  );
};
