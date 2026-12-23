import { readAutoSunThemeEnabled, setAutoSunThemeEnabled } from '../../app/autoSunThemeStore';
import { loadRolloverMode } from '../../components/dashboard/rolloverMode';
import type { OnePlusDeviceSettings } from '../../firebase/typesAndDefaults';
import type { TaskRolloverMode } from '../../types/rhythm/dayTask';
import type { SettingsValidationCtx } from './helpers';

/**
 * Settings that live outside the life profile and app settings documents and apply live.
 * Keys whose UI state cannot be refreshed from outside (stealth audio) stay out.
 */

const onOff = (v: boolean) => (v ? 'مفعّل' : 'متوقف');
const MAX_AUTO_FOCUS_BLOCKS = 20;
const ROLLOVER_LABELS: Record<TaskRolloverMode, string> = { tray: 'إلى الصينية', keep_time: 'بنفس الوقت', unschedule: 'بدون وقت' };

export const isRolloverMode = (v: unknown): v is TaskRolloverMode => v === 'tray' || v === 'keep_time' || v === 'unschedule';

/** The live state lives in useDayTasks, so the caller applies this one through its setter. */
function rolloverMode(ctx: SettingsValidationCtx): void {
  const value = ctx.sanitizedRaw.taskRolloverMode;
  if (value === undefined) return;
  if (!isRolloverMode(value)) {
    ctx.errors.push('ترحيل المهام المتأخرة يكون tray أو keep_time أو unschedule.');
    return;
  }
  const before = loadRolloverMode();
  if (value === before) return;
  Object.assign(ctx.normalizedPatch, { taskRolloverMode: value });
  ctx.diffs.push({
    key: 'taskRolloverMode', labelAr: 'ترحيل المهام المتأخرة',
    beforeDisplay: ROLLOVER_LABELS[before], afterDisplay: ROLLOVER_LABELS[value],
  });
  ctx.timelinePatchOut ??= {};
}

/** Deferred categories on their own must not start a trip. */
function guardDeferredOnly(ctx: SettingsValidationCtx): void {
  const travel = ctx.travelStatePatchOut;
  if (!travel?.deferredCategories || travel.active !== undefined || travel.cityName || ctx.context?.travelState?.active) return;
  ctx.travelStatePatchOut = undefined;
  delete ctx.normalizedPatch.travelState;
  const at = ctx.diffs.findIndex((d) => d.key === 'travelState');
  if (at >= 0) ctx.diffs.splice(at, 1);
  ctx.errors.push('الأقسام المؤجلة تحتاج رحلة مفعّلة.');
}

function deviceFlag(ctx: SettingsValidationCtx, key: 'autoSunTheme' | 'alertSliderEnabled', label: string, before?: boolean): void {
  const value = ctx.sanitizedRaw[key];
  if (value === undefined) return;
  if (typeof value !== 'boolean') {
    ctx.errors.push(`${label} يجب أن يكون true أو false.`);
    return;
  }
  if (value === before) return;
  Object.assign(ctx.normalizedPatch, { [key]: value });
  ctx.diffs.push({ key, labelAr: label, beforeDisplay: before === undefined ? '—' : onOff(before), afterDisplay: onOff(value) });
  // The validator counts only known patch buckets as a change; an empty timeline patch marks this one.
  ctx.timelinePatchOut ??= {};
}

function autoStartBlocks(ctx: SettingsValidationCtx): void {
  const value = ctx.sanitizedRaw.autoStartFocusBlockIds;
  if (value === undefined) return;
  if (!Array.isArray(value) || !value.every((id) => typeof id === 'string')) {
    ctx.errors.push('قائمة التركيز التلقائي غير صالحة.');
    return;
  }
  const next = [...new Set(value.map((id: string) => id.trim()).filter(Boolean))].slice(0, MAX_AUTO_FOCUS_BLOCKS);
  const current = ctx.currentProfile.autoStartFocusBlockIds ?? [];
  if (next.join('\n') === current.join('\n')) return;
  ctx.profilePatch.autoStartFocusBlockIds = next;
  Object.assign(ctx.normalizedPatch, { autoStartFocusBlockIds: next });
  ctx.diffs.push({
    key: 'autoStartFocusBlockIds', labelAr: 'بدء التركيز تلقائياً',
    beforeDisplay: `${current.length} فترة`, afterDisplay: `${next.length} فترة`,
  });
}

export function applyDeviceExtrasSection(ctx: SettingsValidationCtx): void {
  const autoSun = readAutoSunThemeEnabled();
  deviceFlag(ctx, 'autoSunTheme', 'مظهر الشمس التلقائي', autoSun);
  deviceFlag(ctx, 'alertSliderEnabled', 'ربط زر التنبيهات الجانبي (أندرويد)');
  autoStartBlocks(ctx);
  rolloverMode(ctx);
  guardDeferredOnly(ctx);
  const nextAutoSun = ctx.sanitizedRaw.autoSunTheme ?? autoSun;
  if (ctx.sanitizedRaw.sunMode !== undefined && nextAutoSun === true) {
    ctx.warnings.push('مظهر الشمس التلقائي مفعّل وقد يلغي اختيار sunMode. أوقف autoSunTheme لتثبيت المظهر.');
  }
}

/** `patch` is the validator's `normalizedPatch`. */
export function applyDeviceExtras(
  patch: object,
  deps: { handleUpdateDeviceSettings: (patch: Partial<OnePlusDeviceSettings>) => void }
): void {
  const { autoSunTheme, alertSliderEnabled } = patch as Record<string, unknown>;
  if (typeof autoSunTheme === 'boolean') setAutoSunThemeEnabled(autoSunTheme);
  if (typeof alertSliderEnabled === 'boolean') deps.handleUpdateDeviceSettings({ alertSliderEnabled });
}
