/** Prayer times moved (location / timezone): which habits just lost their place. */
import { useEffect, useRef } from 'react';
import type { PrayerTimeItem, ResolvedHabitPlacement } from '../types/dayrhythm';

export function newlyUnplacedHabitIds(before: ReadonlySet<string>, after: ReadonlyArray<string>): string[] {
  return after.filter((id) => !before.has(id));
}

export const unplacedHabitIds = (resolved: ReadonlyArray<ResolvedHabitPlacement>): string[] =>
  resolved.filter((r) => r.dueToday && !r.slot && !r.completedToday).map((r) => r.habit.id);

export const prayerShiftMessageAr = (count: number): string =>
  `⚠️ تغيّرت مواقيت الصلاة: ${count} ${count === 1 ? 'عادة لم تعد' : 'عادات لم تعد'} تتسع في مكانها وانتقلت إلى «تحتاج توظيف»`;

export function usePrayerShiftAlert(p: {
  prayers: PrayerTimeItem[];
  activeTimeZone: string;
  todayIso: string;
  resolvedHabits: ResolvedHabitPlacement[];
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}): void {
  const prev = useRef<{ key: string; day: string; ids: Set<string> } | null>(null);
  const alertedDay = useRef('');
  const key = `${p.activeTimeZone}|${p.prayers.map((x) => x.adhanMinutes).join(',')}`;
  useEffect(() => {
    const ids = unplacedHabitIds(p.resolvedHabits);
    const before = prev.current;
    if (before && before.day === p.todayIso && before.key !== key && alertedDay.current !== p.todayIso) {
      const added = newlyUnplacedHabitIds(before.ids, ids);
      if (added.length > 0) {
        alertedDay.current = p.todayIso;
        p.showToast(prayerShiftMessageAr(added.length), 'warning');
      }
    }
    prev.current = { key, day: p.todayIso, ids: new Set(ids) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, p.todayIso, p.resolvedHabits]);
}
