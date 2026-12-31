/** Sun height above the horizon at noon, in degrees; negative in the polar night. */
export function noonSunElevation(dateIso: string, lat: number): number {
  const day = (Date.parse(`${dateIso}T12:00:00Z`) - Date.UTC(Number(dateIso.slice(0, 4)), 0, 1)) / 86_400_000;
  const declination = 23.44 * Math.sin((2 * Math.PI * (day - 80)) / 365.25);
  return 90 - Math.abs(lat - declination);
}

/** Clear-sky UV index for a sun height (Madronich 2007, 300 DU ozone). */
const clearSkyUv = (elevation: number): number =>
  elevation <= 0 ? 0 : 12.5 * Math.sin((elevation * Math.PI) / 180) ** 2.42;

/**
 * Noon UV when the forecast has none. Month of the planned day (YYYY-MM-DD), else the system month;
 * south of the equator the seasons are six months apart. Never below the clear-sky value for the latitude:
 * a guess that is too low makes the session too long.
 */
export function estimateSeasonalNoonUv(dateIso?: string, lat?: number): number {
  const calendarMonth = dateIso ? Number(dateIso.slice(5, 7)) - 1 : new Date().getMonth(); // 0..11
  const month = lat !== undefined && lat < 0 ? (calendarMonth + 6) % 12 : calendarMonth;
  const seasonal = month >= 4 && month <= 8 ? 8 : month === 2 || month === 3 || month === 9 ? 6 : 4;
  if (!dateIso || lat === undefined) return seasonal;
  return Math.max(seasonal, Math.round(clearSkyUv(noonSunElevation(dateIso, lat))));
}
