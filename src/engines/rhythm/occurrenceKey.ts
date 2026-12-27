/** Identity of one alert occurrence: `${id}_${date}_${minute}`. */
export function buildOccurrenceKey(
  id: string,
  yyyyMmDd: string,
  scheduledMinute: number
): string {
  return `${id}_${yyyyMmDd}_${Math.round(scheduledMinute)}`;
}
