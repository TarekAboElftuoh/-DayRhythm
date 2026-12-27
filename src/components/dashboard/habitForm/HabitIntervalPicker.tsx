import React from 'react';
import { NumberScrub } from '../../ui/scrub/NumberScrub';
import { haptic } from '../../../services/hapticBridge';

const QUICK = [30, 40, 60] as const;
export const INTERVAL_MIN = 2;
export const INTERVAL_MAX = 365;

/** "Every N days". `days` 0 is an older monthly habit that still runs on its day of the month. */
export const HabitIntervalPicker: React.FC<{
  days: number;
  onChange: (days: number) => void;
  startIso: string;
  dayOfMonth: number;
}> = ({ days, onChange, startIso, dayOfMonth }) => (
  <div className="space-y-2">
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="فترات جاهزة">
      {QUICK.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={days === n}
          onClick={() => { haptic('tick'); onChange(n); }}
          className={`dr-press dr-press--chip min-h-11 cursor-pointer rounded-xl border dr-phone-meta text-[13px] font-semibold ${
            days === n
              ? 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
              : 'border-hairline bg-[var(--bg-surface)] text-[var(--text-muted)]'
          }`}
        >
          <bdi dir="ltr">{n}</bdi> يوماً
        </button>
      ))}
    </div>
    <NumberScrub label="عدد الأيام" value={days || 30} min={INTERVAL_MIN} max={INTERVAL_MAX} step={1} unit="يوم" typedHint onChange={onChange} />
    <p className="text-center dr-phone-meta text-[13px] text-[var(--text-muted)]">
      {days > 0 ? (
        <>تتكرر كل <bdi dir="ltr">{days}</bdi> يوماً بدءاً من <bdi dir="ltr">{startIso}</bdi></>
      ) : (
        <>تتكرر يوم <bdi dir="ltr">{dayOfMonth}</bdi> من كل شهر · اختر عدداً لتغييرها</>
      )}
    </p>
  </div>
);
