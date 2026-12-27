/**
 * Noon UV when the forecast has none. Month of the planned day (YYYY-MM-DD), else the system month;
 * south of the equator the seasons are six months apart.
 */
export function estimateSeasonalNoonUv(dateIso?: string, lat?: number): number {
  const calendarMonth = dateIso ? Number(dateIso.slice(5, 7)) - 1 : new Date().getMonth(); // 0..11
  const month = lat !== undefined && lat < 0 ? (calendarMonth + 6) % 12 : calendarMonth;
  if (month >= 4 && month <= 8) return 8;
  if (month === 2 || month === 3 || month === 9) return 6;
  return 4;
}
