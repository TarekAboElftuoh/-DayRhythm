/** Today's heat bonus from the forecast max (Open-Meteo `temperature_2m_max`). */
export interface HeatHydration {
  heatBonusMl: number;
  heatNoteAr: string;
}

const HEAT_TIERS: ReadonlyArray<readonly [minC: number, bonusMl: number, noteAr: string]> = [
  [38, 500, 'حر شديد اليوم — إضافة +500 مل تلقائياً'],
  [35, 450, 'طقس حار اليوم — إضافة +450 مل تلقائياً'],
  [32, 300, 'حرارة مرتفعة — إضافة +300 مل تلقائياً'],
];

/** Cold blunts thirst (~40%) and adds cold diuresis: the target is never lowered. */
const COLD_MAX_C = 12;

/** Missing weather (offline, no cache for today) means no bonus: the mild baseline. */
export function heatHydrationFor(maxTempC: number | null | undefined): HeatHydration {
  if (typeof maxTempC !== 'number' || !Number.isFinite(maxTempC)) {
    return { heatBonusMl: 0, heatNoteAr: 'لا توجد بيانات طقس لليوم — الهدف الأساسي' };
  }
  const tier = HEAT_TIERS.find(([minC]) => maxTempC >= minC);
  if (tier) return { heatBonusMl: tier[1], heatNoteAr: tier[2] };
  if (maxTempC < COLD_MAX_C) return { heatBonusMl: 0, heatNoteAr: 'طقس بارد — العطش أقل، والهدف ثابت' };
  return { heatBonusMl: 0, heatNoteAr: 'طقس معتدل — لا حاجة لزيادة إضافية' };
}
