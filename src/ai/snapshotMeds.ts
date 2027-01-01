import { doseAxisMin } from '../engines/rhythm/lateDose';
import { buildMedDayContext, type MedDayContext } from '../engines/rhythm/medDayContext';
import { resolveMedicationDosesForDay } from '../engines/rhythm/medicationSchedule';
import type { SnapshotContext } from './liveSnapshot';

export interface SnapshotMedDue {
  id: string;
  name: string;
  due: string[];
  late: boolean;
}

const hmToMin = (hm: string): number => {
  const [h, m] = hm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Today's med context from the local read state; null when no day context (nominal times apply). */
function dayContextOf(c: SnapshotContext): MedDayContext | null {
  const day = c.payload.localReadState?.day;
  if (!day || day.dateIso !== c.todayIso) return null;
  return buildMedDayContext({
    dateIso: day.dateIso, prayers: day.prayers, plan: day.plan,
    profile: c.payload.settingsSnapshot?.lifeProfile,
  });
}

/** Untaken doses per medication. Anchored/fasting-shifted times when day context exists, else nominal times24. */
export function pendingMedDoses(c: SnapshotContext, weekday: number, nowMin: number): SnapshotMedDue[] {
  const dayCtx = dayContextOf(c);
  const localMeds = c.payload.localReadState?.medications ?? [];
  return (c.payload.medications ?? [])
    .filter((m) => !m.takenToday && (!m.daysOfWeek?.length || m.daysOfWeek.includes(weekday)))
    .map((m) => {
      const taken = new Set(m.takenDosesToday ?? []);
      const local = dayCtx ? localMeds.find((x) => x.id === m.id) : undefined;
      if (dayCtx && local) {
        const doses = resolveMedicationDosesForDay(local, dayCtx).doses.filter((d) => !taken.has(d.originalTime24));
        return { id: m.id, name: m.name, due: doses.map((d) => d.effectiveTime24), late: doses.some((d) => doseAxisMin(d) < nowMin) };
      }
      const times = m.times24?.length ? m.times24 : m.time24 ? [m.time24] : [];
      const pending = times.filter((t) => !taken.has(t));
      return { id: m.id, name: m.name, due: pending, late: pending.some((t) => hmToMin(t) < nowMin) };
    })
    .filter((m) => m.due.length > 0)
    .slice(0, 12);
}
