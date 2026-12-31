import * as C from './constants';
import * as H from './helpers';
import type { SettingsValidationCtx } from './helpers';
import { applyHydrationBodySection } from './hydrationBody';

export function applyFastingHydrationSection(ctx: SettingsValidationCtx): void {
  // --- Fasting Settings ---
  const hasFastingDayMutation =
    ctx.sanitizedRaw.fastingDays !== undefined ||
    ctx.sanitizedRaw.addFastingDays !== undefined ||
    ctx.sanitizedRaw.removeFastingDays !== undefined ||
    ctx.sanitizedRaw.fastingMonThu !== undefined;

  if (hasFastingDayMutation) {
    let nextDays = [...ctx.currentProfile.fastingDays];
    let fastingDaysValid = true;

    if (ctx.sanitizedRaw.fastingDays !== undefined) {
      const parsed = H.normalizeWeekdayArray(
        ctx.sanitizedRaw.fastingDays,
        'أيام الصيام الأسبوعية',
        ctx.errors
      );
      if (parsed) nextDays = parsed;
      else fastingDaysValid = false;
    }

    if (ctx.sanitizedRaw.addFastingDays !== undefined) {
      const toAdd = H.normalizeWeekdayArray(
        ctx.sanitizedRaw.addFastingDays,
        'إضافة أيام صيام',
        ctx.errors
      );
      if (toAdd) {
        nextDays = Array.from(new Set([...nextDays, ...toAdd])).sort((a, b) => a - b);
      } else {
        fastingDaysValid = false;
      }
    }

    if (ctx.sanitizedRaw.removeFastingDays !== undefined) {
      const toRemove = H.normalizeWeekdayArray(
        ctx.sanitizedRaw.removeFastingDays,
        'إزالة أيام صيام',
        ctx.errors
      );
      if (toRemove) {
        const removeSet = new Set(toRemove);
        nextDays = nextDays.filter((d) => !removeSet.has(d));
      } else {
        fastingDaysValid = false;
      }
    }

    if (ctx.sanitizedRaw.fastingMonThu !== undefined) {
      if (typeof ctx.sanitizedRaw.fastingMonThu !== 'boolean') {
        ctx.errors.push('صيام الإثنين والخميس يجب أن يكون قيمة منطقية (تفعيل/إيقاف).');
        fastingDaysValid = false;
      } else {
        ctx.normalizedPatch.fastingMonThu = ctx.sanitizedRaw.fastingMonThu;
        if (ctx.sanitizedRaw.fastingMonThu) {
          nextDays = Array.from(new Set([...nextDays, 1, 4])).sort((a, b) => a - b);
        } else {
          nextDays = nextDays.filter((d) => d !== 1 && d !== 4);
        }
      }
    }

    if (fastingDaysValid) {
      ctx.profilePatch.fastingDays = nextDays;
      ctx.normalizedPatch.fastingDays = nextDays;
      const prevSorted = [...ctx.currentProfile.fastingDays].sort((a, b) => a - b);
      if (!H.sameNumberArray(prevSorted, nextDays)) {
        ctx.diffs.push({
          key: 'fastingDays',
          labelAr: 'أيام الصيام الأسبوعية',
          beforeDisplay: H.formatWeekdaysAr(prevSorted),
          afterDisplay: H.formatWeekdaysAr(nextDays),
        });
        ctx.affectsAlarms = true;
      }
    }
  }

  if (ctx.sanitizedRaw.fastingWhiteDays !== undefined) {
    if (typeof ctx.sanitizedRaw.fastingWhiteDays !== 'boolean') {
      ctx.errors.push('تفعيل صيام الأيام البيض يجب أن يكون true أو false.');
    } else if (ctx.sanitizedRaw.fastingWhiteDays) {
      // White Days never start by themselves (see dailyFasting.ts): a yes here would change nothing.
      ctx.errors.push('صيام الأيام البيض لا يعمل تلقائياً. فعّل صيام اليوم نفسه عند حلوله.');
    } else {
      const prev = ctx.currentProfile.fastingWhiteDays !== false;
      ctx.profilePatch.fastingWhiteDays = ctx.sanitizedRaw.fastingWhiteDays;
      ctx.normalizedPatch.fastingWhiteDays = ctx.sanitizedRaw.fastingWhiteDays;
      if (prev !== ctx.sanitizedRaw.fastingWhiteDays) {
        ctx.diffs.push({
          key: 'fastingWhiteDays',
          labelAr: 'صيام الأيام البيض (13-15 هجري)',
          beforeDisplay: prev ? 'مفعّل' : 'متوقف',
          afterDisplay: ctx.sanitizedRaw.fastingWhiteDays ? 'مفعّل' : 'متوقف',
        });
        ctx.affectsAlarms = true;
      }
    }
  }

  if (ctx.sanitizedRaw.fastingOverride !== undefined) {
    const val = ctx.sanitizedRaw.fastingOverride;
    if (typeof val === 'string' && C.VALID_FASTING_OVERRIDES.has(val)) {
      const mode = val as 'auto' | 'fasting' | 'normal';
      ctx.fastingOverrideOut = mode;
      ctx.normalizedPatch.fastingOverride = mode;
      if (ctx.currentFastingOverride !== mode) {
        ctx.diffs.push({
          key: 'fastingOverride',
          labelAr: 'حالة الصيام اليوم',
          beforeDisplay: C.FASTING_OVERRIDE_LABELS_AR[ctx.currentFastingOverride],
          afterDisplay: C.FASTING_OVERRIDE_LABELS_AR[mode],
        });
        ctx.affectsAlarms = true;
      }
    } else {
      ctx.errors.push('قيمة حالة الصيام اليوم غير صالحة (المسموح: auto أو fasting أو normal).');
    }
  }

  applyHydrationBodySection(ctx);
}
