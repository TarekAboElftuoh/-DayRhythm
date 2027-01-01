import type {
  DailyRhythmPlan,
  LifeProfile,
  MedicationItem,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import { formatMinutes12h } from '../prayerEngine';
import { addDaysIso } from '../schedule/travelPause';
import { sunlightLockedBlocks } from '../sunlight/sunlightTimelineBlocks';
import { buildMedDayContext, isDoseTakenOn, isMedActiveOn } from './medDayContext';
import { DOSE_COLLISION_NOTE_AR, resolveMedicationDosesForDay } from './medicationSchedule';
import type { DayTimelineLockedBlock, TimelineMedSlot } from './timelineTypes';

export function buildSystemBackgroundBlocks(
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  blocks: ScheduleBlock[],
  medications: MedicationItem[],
  weekday: number | null,
  anchors: DayTimelineLockedBlock[] = [],
  day: { dateIso?: string; profile?: LifeProfile } = {}
): DayTimelineLockedBlock[] {
  const items: DayTimelineLockedBlock[] = [];
  const hasWakeBlock = blocks.some(
    (b) => !b.deleted && b.startMin === plan.dayStartMin && /استيقاظ|wake/i.test(b.categoryAr ?? '')
  );
  // Suhoor (or an early prayer buffer) already on that minute: fold wake into its ribbon, never stack two.
  const host = anchors.find(
    (a) => (a.kind === 'suhoor' || a.kind === 'prayer') && a.startMin < plan.dayStartMin + 5 && a.endMin > plan.dayStartMin
  );
  const alignedSuhoor = host?.kind === 'suhoor' && host.startMin === plan.dayStartMin;
  if (host && alignedSuhoor) {
    host.titleAr = 'الاستيقاظ والسحور';
  } else if (!hasWakeBlock && host) {
    host.titleAr = host.startMin === plan.dayStartMin
      ? `${host.titleAr} والاستيقاظ`
      : `${host.titleAr} · استيقاظ ${formatMinutes12h(plan.dayStartMin, 'ar')}`;
  } else if (!hasWakeBlock) {
    items.push({
      id: 'wakeup_daily',
      kind: 'system',
      titleAr: 'الاستيقاظ',
      emoji: '☀️',
      startMin: plan.dayStartMin,
      endMin: plan.dayStartMin + 5,
      durationMin: 5,
      isLocked: true,
      subtitleAr: formatMinutes12h(plan.dayStartMin, 'ar'),
    });
  }
  const sunrise = prayers.find((p) => p.id === 'sunrise');
  if (sunrise) {
    const hasSunlightAtSunrise = blocks.some(
      (b) =>
        !b.deleted &&
        b.id.startsWith('sunlight_') &&
        (Math.abs(b.startMin - sunrise.adhanMinutes) <= 45 ||
          b.id.includes('sunrise') ||
          Boolean(b.categoryAr && b.categoryAr.includes('الشروق')))
    );
    if (!hasSunlightAtSunrise) {
      items.push({
        id: 'sunrise_daily',
        kind: 'system',
        titleAr: sunrise.nameAr || 'الشروق',
        emoji: sunrise.emojiPair || '🌅',
        startMin: sunrise.adhanMinutes,
        endMin: sunrise.adhanMinutes + 15,
        durationMin: 15,
        isLocked: true,
        subtitleAr: formatMinutes12h(sunrise.adhanMinutes, 'ar'),
      });
    }
  }
  items.push(...sunlightLockedBlocks(blocks));
  for (const slot of plan.hydrationSlots ?? []) {
    const isWakeElectrolyte = slot.kind === 'wake_electrolyte';
    items.push({
      id: `water_cup_${slot.cupIndex}`,
      kind: 'system',
      titleAr: isWakeElectrolyte ? (slot.silent ? 'كوب الإفطار' : 'كوب الاستيقاظ #1') : `كوب ماء ${slot.cupIndex}`,
      emoji: '💧',
      startMin: slot.timeMinutes,
      endMin: slot.timeMinutes,
      durationMin: 0,
      isLocked: true,
      subtitleAr: isWakeElectrolyte ? `${slot.windowAr} · ${slot.noteAr}` : slot.windowAr || slot.noteAr,
    });
  }
  const dateIso = day.dateIso ?? '';
  const yesterdayIso = dateIso ? addDaysIso(dateIso, -1) : '';
  const dayCtx = buildMedDayContext({ dateIso, prayers, plan, profile: day.profile });
  for (const med of medications) {
    const onWeekday = weekday === null || !med.daysOfWeek?.length || med.daysOfWeek.includes(weekday);
    const activeToday = dateIso ? isMedActiveOn(med, dateIso) : onWeekday;
    const activeYesterday = Boolean(yesterdayIso && isMedActiveOn(med, yesterdayIso));
    if (!activeToday && !activeYesterday) continue;
    const slots = new Map<number, DayTimelineLockedBlock & { med: TimelineMedSlot }>();
    const addSlot = (minute: number, entry: { key: string; taken: boolean }, note: string) => {
      const merged = slots.get(minute);
      if (merged) { merged.med.doses.push(entry); return; }
      slots.set(minute, {
        id: `med_${med.id}_${minute}`,
        kind: 'system',
        titleAr: med.name,
        emoji: '💊',
        startMin: minute,
        endMin: minute,
        durationMin: 0,
        isLocked: true,
        subtitleAr: note || undefined,
        med: { id: med.id, doses: [entry] },
      });
    };
    for (const dose of resolveMedicationDosesForDay(med, dayCtx).doses) {
      const note = [dose.collides ? DOSE_COLLISION_NOTE_AR : '', med.doseNote].filter(Boolean).join(' · ');
      // Post-midnight bedtime dose ringing on this civil date belongs to last night's state.
      if (dose.lastNightMin !== undefined && activeYesterday) {
        addSlot(dose.lastNightMin, { key: dose.originalTime24, taken: isDoseTakenOn(med, yesterdayIso, dose.originalTime24) }, note);
      }
      if (!activeToday || dose.nextDay) continue;
      addSlot(dose.effectiveMin, { key: dose.originalTime24, taken: isDoseTakenOn(med, dateIso, dose.originalTime24) }, note);
    }
    items.push(...slots.values());
  }
  return items;
}
