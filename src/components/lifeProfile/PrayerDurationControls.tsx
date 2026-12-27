import React from 'react';
import type { LifeProfile } from '../../types/dayrhythm';
import {
  PRAYER_DURATION_LABELS_AR,
  PRAYER_DURATION_RANGES,
  sanitizePrayerDurations,
  type PrayerDurationKey,
} from '../../engines/prayer/prayerWindows';
import { NumberScrub } from '../ui/scrub/NumberScrub';
import { haptic } from '../../services/hapticBridge';

export const PrayerDurationControls: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
}> = ({ draft, updateDraft }) => {
  const durations = sanitizePrayerDurations(draft);
  const setDuration = (key: PrayerDurationKey, value: number) =>
    updateDraft((p) => {
      const prayerDurations = { ...sanitizePrayerDurations(p), [key]: value };
      // Legacy mirrors stay in step with fajr/dhuhr.
      return { ...p, prayerDurations, fajrSilenceMinutes: prayerDurations.fajr, prayerSilenceMinutes: prayerDurations.dhuhr };
    });

  return (
    <div className="space-y-1.5 dr-phone-meta text-xs">
      <span className="text-zinc-400 block">مدة الصلاة من الأذان (د)</span>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {(Object.keys(PRAYER_DURATION_RANGES) as PrayerDurationKey[]).map((key) => {
          const { min, max } = PRAYER_DURATION_RANGES[key];
          return (
            <div key={key} className="space-y-1">
              <span className="text-zinc-400 block">
                {PRAYER_DURATION_LABELS_AR[key]} ({min}–{max})
              </span>
              <NumberScrub label={PRAYER_DURATION_LABELS_AR[key]} value={durations[key]} min={min} max={max} step={5} unit="د" onChange={(n) => { haptic('tick'); setDuration(key, n); }} />
            </div>
          );
        })}
      </div>
    </div>
  );
};
