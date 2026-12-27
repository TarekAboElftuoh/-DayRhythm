import type { PrayerDurations } from '../../types/rhythm/profile';
import {
  PRAYER_DURATION_LABELS_AR,
  PRAYER_DURATION_RANGES,
  sanitizePrayerDurations,
  type PrayerDurationKey,
} from '../../engines/prayer/prayerWindows';
import * as H from './helpers';
import type { SettingsValidationCtx } from './helpers';

const KEYS = Object.keys(PRAYER_DURATION_RANGES) as PrayerDurationKey[];

/**
 * `prayerDurations` plus the legacy `prayerSilenceMinutes`/`fajrSilenceMinutes`.
 * Legacy keys are translated (stored durations would otherwise win over them) and never re-emitted,
 * so validating the normalized patch again gives the same result.
 */
export function applyPrayerDurationsSection(ctx: SettingsValidationCtx): void {
  const changes: Partial<PrayerDurations> = {};

  const put = (key: PrayerDurationKey, value: number) => {
    const { min, max } = PRAYER_DURATION_RANGES[key];
    const mins = Math.min(max, Math.max(min, Math.round(value)));
    if (mins !== Math.round(value)) {
      ctx.warnings.push(`تم ضبط مدة ${PRAYER_DURATION_LABELS_AR[key]} إلى ${mins} دقيقة (النطاق ${min}–${max}).`);
    }
    changes[key] = mins;
  };

  const legacy = (rawKey: string, labelAr: string, keys: PrayerDurationKey[]) => {
    const val = ctx.sanitizedRaw[rawKey];
    if (val === undefined) return;
    if (!H.isFiniteNumber(val) || val < 0 || val > 90) {
      ctx.errors.push(`${labelAr} يجب أن تكون بين 0 و90 دقيقة.`);
      return;
    }
    keys.forEach((k) => put(k, val));
  };

  legacy('prayerSilenceMinutes', 'مدة صمت الصلاة', ['dhuhr', 'asr', 'maghrib', 'isha']);
  legacy('fajrSilenceMinutes', 'مدة صمت الفجر', ['fajr']);

  const raw = ctx.sanitizedRaw.prayerDurations;
  if (raw !== undefined) {
    if (!H.isPlainRecord(raw)) {
      ctx.errors.push('مدد الصلاة يجب أن تكون كائناً.');
    } else {
      for (const [name, val] of Object.entries(raw)) {
        const key = KEYS.find((k) => k === name);
        if (!key) {
          ctx.warnings.push(`تم تجاهل صلاة غير معروفة «${name}».`);
        } else if (!H.isFiniteNumber(val)) {
          ctx.errors.push(`مدة ${PRAYER_DURATION_LABELS_AR[key]} يجب أن تكون رقماً.`);
        } else {
          put(key, val);
        }
      }
    }
  }

  if (Object.keys(changes).length === 0) return;

  const current = sanitizePrayerDurations(ctx.currentProfile);
  ctx.profilePatch.prayerDurations = { ...current, ...changes };
  ctx.normalizedPatch.prayerDurations = changes;
  for (const key of KEYS) {
    const next = changes[key];
    if (next === undefined || next === current[key]) continue;
    ctx.diffs.push({
      key: `prayerDurations.${key}`,
      labelAr: `مدة ${PRAYER_DURATION_LABELS_AR[key]}`,
      beforeDisplay: `${current[key]} دقيقة`,
      afterDisplay: `${next} دقيقة`,
    });
    ctx.affectsAlarms = true;
  }
}
