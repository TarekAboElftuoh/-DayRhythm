import type {
  DailyRhythmPlan,
  MedicationItem,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import { formatMinutes12h } from '../prayerEngine';
import { resolveMedicationDosesForDay } from './medicationSchedule';
import type { DayTimelineLockedBlock } from './timelineTypes';

export function buildSystemBackgroundBlocks(
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  blocks: ScheduleBlock[],
  medications: MedicationItem[],
  weekday: number | null,
  anchors: DayTimelineLockedBlock[] = []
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
  for (const blk of blocks) {
    if (blk.deleted || !blk.id.startsWith('sunlight_')) continue;
    const dur = Math.max(10, Math.round(blk.durationMin || 15));
    items.push({
      id: blk.id,
      kind: 'system',
      titleAr: blk.categoryAr,
      emoji: blk.emojiPair || '☀️',
      startMin: blk.startMin,
      endMin: blk.startMin + dur,
      durationMin: dur,
      isLocked: true,
      subtitleAr: blk.description,
    });
  }
  for (const slot of plan.hydrationSlots ?? []) {
    items.push({
      id: `water_cup_${slot.cupIndex}`,
      kind: 'system',
      titleAr: `كوب ماء ${slot.cupIndex}`,
      emoji: '💧',
      startMin: slot.timeMinutes,
      endMin: slot.timeMinutes,
      durationMin: 0,
      isLocked: true,
      subtitleAr: slot.windowAr || slot.noteAr,
    });
  }
  const fajrMin = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const maghribMin = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? 17 * 60 + 30;
  for (const med of medications) {
    if (weekday !== null && med.daysOfWeek && med.daysOfWeek.length > 0 && !med.daysOfWeek.includes(weekday)) continue;
    const resolved = resolveMedicationDosesForDay(med, {
      isFastingToday: Boolean(plan.isFastingToday),
      fajrMin,
      maghribMin,
    });
    for (const dose of resolved.doses) {
      items.push({
        id: `med_${med.id}_${dose.effectiveMin}`,
        kind: 'system',
        titleAr: med.name,
        emoji: '💊',
        startMin: dose.effectiveMin,
        endMin: dose.effectiveMin,
        durationMin: 0,
        isLocked: true,
        subtitleAr: med.doseNote || undefined,
      });
    }
  }
  return items;
}
