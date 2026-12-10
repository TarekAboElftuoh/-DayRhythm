export const DOSE_LEAD_MIN = 15;
export const DOSE_OVERDUE_MIN = 120;

export function isDoseInDueWindow(doseMin: number, nowMin: number): boolean {
  const delta = doseMin - nowMin;
  return delta >= -DOSE_OVERDUE_MIN && delta <= DOSE_LEAD_MIN;
}
