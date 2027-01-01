import * as H from './helpers';
import type { SettingsValidationCtx } from './helpers';
import { MAX_DAILY_CUPS, minCupSizeForProfile } from '../../engines/rhythm/constants';

const targetLabel = (ml: number | undefined): string =>
  ml ? `${(ml / 1000).toFixed(1)} لتر (${ml} مل)` : 'تلقائي حسب الوزن';

function setWaterTarget(ctx: SettingsValidationCtx, ml: number): void {
  const before = ctx.currentProfile.dailyWaterTargetMl;
  ctx.profilePatch.dailyWaterTargetMl = ml;
  ctx.normalizedPatch.dailyWaterTargetMl = ml;
  if ((before || 0) === ml) return;
  ctx.diffs.push({ key: 'dailyWaterTargetMl', labelAr: 'هدف الماء اليومي', beforeDisplay: targetLabel(before), afterDisplay: targetLabel(ml) });
  ctx.affectsAlarms = true;
}

/** Hydration target and body measurements. */
export function applyHydrationBodySection(ctx: SettingsValidationCtx): void {
  // --- Hydration & Body ---
  // Null or 0 returns to the automatic target. It is saved as 0, because a removed field would come back from the cloud.
  const { dailyWaterTargetLiters: liters, dailyWaterTargetMl: rawMl } = ctx.sanitizedRaw;
  const inLiters = liters !== undefined;
  const wanted = inLiters ? liters : rawMl;
  if (wanted === null || wanted === 0) {
    setWaterTarget(ctx, 0);
  } else if (wanted !== undefined) {
    const ml = H.isFiniteNumber(wanted) ? Math.round(inLiters ? wanted * 1000 : wanted) : NaN;
    const cupMl = H.isFiniteNumber(ctx.sanitizedRaw.cupSizeMl) ? ctx.sanitizedRaw.cupSizeMl : ctx.currentProfile.cupSizeMl;
    if (!Number.isFinite(ml)) ctx.errors.push(`هدف الماء ${inLiters ? 'باللتر' : 'بالملليلتر'} يجب أن يكون رقماً.`);
    else if (ml < 1000 || ml > 8000) ctx.errors.push(`هدف الماء اليومي يجب أن يكون بين ${inLiters ? '1 و8 لتر' : '1000 و8000 مل'}.`);
    // The day holds 40 cups at most: a bigger target would silently shrink.
    else if (ml > MAX_DAILY_CUPS * cupMl) ctx.errors.push(`هدف ${ml} مل يحتاج أكثر من ${MAX_DAILY_CUPS} كوباً بحجم ${cupMl} مل. كبّر حجم الكوب أولاً.`);
    else {
      setWaterTarget(ctx, ml);
      if (inLiters) ctx.normalizedPatch.dailyWaterTargetLiters = Math.round(ml / 10) / 100;
    }
  }

  if (ctx.sanitizedRaw.cupSizeMl !== undefined) {
    const val = ctx.sanitizedRaw.cupSizeMl;
    if (!H.isFiniteNumber(val)) {
      ctx.errors.push('حجم الكوب يجب أن يكون رقماً بالملليلتر.');
    } else if (val < 100 || val > 1000) {
      ctx.errors.push('حجم الكوب يجب أن يكون بين 100 و1000 مل.');
    } else if (wanted === undefined && val < minCupSizeForProfile(ctx.currentProfile)) {
      const floor = minCupSizeForProfile(ctx.currentProfile);
      ctx.errors.push(`حجم الكوب ${val} مل أقل من الحد الأدنى (${floor} مل) حتى لا يُقتطع هدف الماء عند ${MAX_DAILY_CUPS} كوباً.`);
    } else {
      const ml = Math.round(val);
      ctx.profilePatch.cupSizeMl = ml;
      ctx.normalizedPatch.cupSizeMl = ml;
      if (ctx.currentProfile.cupSizeMl !== ml) {
        ctx.diffs.push({
          key: 'cupSizeMl',
          labelAr: 'حجم كوب الماء',
          beforeDisplay: `${ctx.currentProfile.cupSizeMl} مل`,
          afterDisplay: `${ml} مل`,
        });
        ctx.affectsAlarms = true;
      }
    }
  }

  const waterRemFlag = H.readBooleanFlag(ctx.sanitizedRaw, 'waterRemindersEnabled');
  if (waterRemFlag.invalidKey) {
    ctx.errors.push('تفعيل تنبيهات الماء يجب أن يكون true أو false.');
  } else if (waterRemFlag.present && waterRemFlag.value !== undefined) {
    ctx.appSettingsPatch.waterRemindersEnabled = waterRemFlag.value;
    ctx.normalizedPatch.waterRemindersEnabled = waterRemFlag.value;
    if (ctx.currentWaterReminders !== waterRemFlag.value) {
      ctx.diffs.push({
        key: 'waterRemindersEnabled',
        labelAr: 'تنبيهات شرب الماء',
        beforeDisplay: ctx.currentWaterReminders ? 'مفعّلة' : 'متوقفة',
        afterDisplay: waterRemFlag.value ? 'مفعّلة' : 'متوقفة',
      });
      ctx.affectsAlarms = true;
    }
  }

  if (ctx.sanitizedRaw.weightKg !== undefined) {
    const val = ctx.sanitizedRaw.weightKg;
    if (!H.isFiniteNumber(val) || val < 30 || val > 250) {
      ctx.errors.push('الوزن يجب أن يكون بين 30 و250 كجم.');
    } else {
      const w = Math.round(val * 10) / 10;
      ctx.profilePatch.weightKg = w;
      ctx.normalizedPatch.weightKg = w;
      if (ctx.currentProfile.weightKg !== w) {
        ctx.diffs.push({
          key: 'weightKg',
          labelAr: 'الوزن',
          beforeDisplay: `${ctx.currentProfile.weightKg} كجم`,
          afterDisplay: `${w} كجم`,
        });
        ctx.affectsAlarms = true;
      }
    }
  }

  if (ctx.sanitizedRaw.heightCm !== undefined) {
    const val = ctx.sanitizedRaw.heightCm;
    if (!H.isFiniteNumber(val) || val < 100 || val > 240) {
      ctx.errors.push('الطول يجب أن يكون بين 100 و240 سم.');
    } else {
      const h = Math.round(val);
      ctx.profilePatch.heightCm = h;
      ctx.normalizedPatch.heightCm = h;
      if (ctx.currentProfile.heightCm !== h) {
        ctx.diffs.push({
          key: 'heightCm',
          labelAr: 'الطول',
          beforeDisplay: `${ctx.currentProfile.heightCm} سم`,
          afterDisplay: `${h} سم`,
        });
      }
    }
  }
}
