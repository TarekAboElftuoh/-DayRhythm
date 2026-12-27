export const LEAD_DAY_OPTIONS = [1, 2, 3, 5, 7];
export const DEFAULT_LEAD_DAYS = 2;

export function habitLeadDays(days?: number): number {
  return days !== undefined && LEAD_DAY_OPTIONS.includes(days) ? days : DEFAULT_LEAD_DAYS;
}
