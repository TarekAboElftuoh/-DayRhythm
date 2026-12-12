import React, { memo, useMemo } from 'react';
import {
  DEFAULT_VIBRATE_SOUND_FAMILIES,
  type AlarmFamily,
} from '../../services/nativeBridgeTypes';
import { haptic } from '../../services/hapticBridge';
import { VIBRATE_FAMILY_CHIPS } from '../../app/vibrateSoundFamilies';

interface VibrateSoundChipsProps {
  value: readonly AlarmFamily[] | undefined;
  onChange: (next: AlarmFamily[]) => void;
}

/** Compact RTL chips row controlling which alarm families still ring with sound on Vibrate mode (D1). */
export const VibrateSoundChips = memo<VibrateSoundChipsProps>(({ value, onChange }) => {
  const activeList = value ?? DEFAULT_VIBRATE_SOUND_FAMILIES;
  const activeSet = useMemo(() => new Set<AlarmFamily>(activeList), [activeList]);

  const toggle = (family: AlarmFamily) => {
    haptic('tick');
    const next = activeSet.has(family)
      ? activeList.filter((item) => item !== family)
      : [...activeList, family];
    onChange(next);
  };

  return (
    <div className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--text-primary)]">
          تخصيص التنبيهات في وضع الاهتزاز
        </span>
        <span className="font-mono-tabular text-[var(--dr-aqua)]">
          {activeList.length > 0 ? `يرن بالصوت: ${activeList.length}` : 'اهتزاز فقط للكل'}
        </span>
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        التنبيهات المفعّلة أدناه ترن بالصوت حتى عند وضع الهاتف على الاهتزاز، والباقي يهتز فقط.
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="سلوك زر الاهتزاز">
        {VIBRATE_FAMILY_CHIPS.map(({ id, labelAr }) => {
          const active = activeSet.has(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(id)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                active
                  ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] font-bold'
                  : 'border-[var(--border-locked)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              {labelAr}
            </button>
          );
        })}
      </div>
    </div>
  );
});

VibrateSoundChips.displayName = 'VibrateSoundChips';
