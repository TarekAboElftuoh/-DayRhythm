/** Live DayRhythm settings win: spots a memory that states a different value than a setting. */
export interface LiveSettingValues {
  weightKg?: number;
  sleepTargetMinutes?: number;
  dailyWaterTargetMl?: number;
  fastingDays?: number[];
}

const WEEKDAYS = [/[أا]حد/, /[اإ]ثنين|[اإ]تنين/, /ثلاثاء|تلات/, /[أا]ربعا|[أا]ربع/, /خميس/, /جمعه/, /سبت/];

const clean = (text: string) => text
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/ة/g, 'ه').replace(/٫/g, '.');

/** Narrow on purpose: only a clear statement of a current value counts, never a goal or a free-text habit. */
export function conflictsWithSettings(text: string, live?: LiveSettingValues): boolean {
  if (!live) return false;
  const value = clean(text);
  const weight = value.match(/وزني\s*(?:دلوقتي|حاليا)?\s*:?\s*(\d{2,3}(?:\.\d)?)/u);
  if (weight && live.weightKg && Math.abs(Number(weight[1]) - live.weightKg) >= 1) return true;
  const sleep = value.match(/(?:بنام|[أا]نام|ساعات نومي|نومي)\s*:?\s*(\d{1,2}(?:\.\d)?)\s*ساع/u);
  if (sleep && live.sleepTargetMinutes && Math.abs(Number(sleep[1]) * 60 - live.sleepTargetMinutes) >= 30) return true;
  const water = /ماء|ميه|مياه/u.test(value) ? value.match(/(\d+(?:\.\d+)?)\s*(لتر|مل)(?=.*(?:يوم))/u) : null;
  if (water && live.dailyWaterTargetMl) {
    const ml = Number(water[1]) * (water[2] === 'لتر' ? 1000 : 1);
    if (ml >= 1000 && Math.abs(ml - live.dailyWaterTargetMl) >= 250) return true;
  }
  const fasting = /(?:^|\s)(?:انا\s+)?(?:ب|[أا])صوم\s/u.test(value) && !/مش|لا |ما |بدون|بطلت|[إا]لا /u.test(value);
  if (fasting && live.fastingDays) {
    return WEEKDAYS.some((day, index) => day.test(value) && !live.fastingDays!.includes(index));
  }
  return false;
}
