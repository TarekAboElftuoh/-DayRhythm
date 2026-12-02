import type { HabitSunSessions } from '../types/dayrhythm';
import { useEffect, useRef } from 'react';
import type React from 'react';
import type {
  ActiveSanctuaryState,
  DailyRhythmPlan,
  DynamicHabit,
  GoogleTaskItem,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  QuietModeType,
  ResolvedHabitPlacement,
  ScheduleBlock,
  TaskSoundCategory,
  TravelState,
} from '../types/dayrhythm';
import type { PrayerTimeEntry } from './buildExactAlarms';
import { classifyTaskSound } from '../engines/audioEngine';
import { computeMedicationDaysLeft, resolveMedicationDosesForDay } from '../engines/lifeRhythmEngine';
import { formatMinutes12h, getDateIsoInTimeZone, getWeekdayInTimeZone } from '../engines/prayerEngine';
import { cleanCalendarText } from '../services/apiClient';
import { splitLeadingEmoji } from '../services/api/blockDisplay';
import { extractTaskTimeMinutesForToday } from '../utils/appHelpers';
import { isHabitCadenceDue, resolveHabitAlarmMin } from '../engines/rhythm/habitSchedule';
import { resolveHabitFallbackStartMin } from './habitUpcoming';
import {
  buildOccurrenceKey,
  hasFiredInSession,
  isLiveTransition,
  isOccurrenceDismissed,
  markFiredInSession,
} from './alarmOccurrenceGuard';
import { resolveSunHabitFusions, toFusionPayload } from '../engines/rhythm/sunHabitFusion';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import type { TimedDayTask } from '../engines/rhythm/dayTaskTimeline';

export interface UseRemindersEffectParams {
  activeTimeZone: string;
  nowTickMin: number;
  waterRemindersEnabled: boolean;
  dailyRhythmPlan: DailyRhythmPlan;
  hydrationToday: HydrationDayLog | undefined;
  travelState: TravelState;
  lowEnergyActive: boolean;
  prayers: PrayerTimeEntry[];
  medications: MedicationItem[];
  liveBlocks: ScheduleBlock[];
  googleTasks: GoogleTaskItem[];
  dayTasks?: TimedDayTask[];
  habits?: DynamicHabit[];
  resolvedHabits?: ResolvedHabitPlacement[];
  lifeProfile?: LifeProfile;
  sunlightSessions?: HabitSunSessions;
  /** Sun-habit fusion inputs (full computed sessions + master switch). */
  fusionSunSessions?: ComputedSunlightSession[];
  sunlightEnabled?: boolean;
  includePrayerAnchors: boolean;
  adhanOverrideSilent?: boolean;
  adhanLeadMinutes?: number;
  activeSanctuary: ActiveSanctuaryState;
  quietMode: QuietModeType;
  firedReminderKeysRef: React.MutableRefObject<Set<string>>;
  acknowledgedBlockIdsRef: React.MutableRefObject<Set<string>>;
  triggerTaskAlert: (title: string, category: TaskSoundCategory, opts?: Record<string, unknown>) => boolean | void;
  handleLogWaterCup: (opts?: { fromRemote?: boolean; waterOpId?: string; dateKey?: string }) => void;
  handleAcknowledgeAudioAlert: () => void;
}

export function useRemindersEffect(p: UseRemindersEffectParams): void {
  const prevNowTickMinRef = useRef<number | null>(null);

  useEffect(() => {
    const prevNowMin = prevNowTickMinRef.current;
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
    const todayW = getWeekdayInTimeZone(p.activeTimeZone);

    const canFireScheduled = (occurrenceKey: string, triggerMin: number, maxLagMin: number): boolean => {
      if (!isLiveTransition(prevNowMin, p.nowTickMin, triggerMin, maxLagMin)) return false;
      if (hasFiredInSession(occurrenceKey) || isOccurrenceDismissed(occurrenceKey)) return false;
      return true;
    };

    const nativeOwnsReminders = Boolean(
      (window as Window & { DayRhythmNative?: { scheduleExactAlarms?: unknown } }).DayRhythmNative?.scheduleExactAlarms
    );
    if (!nativeOwnsReminders) {
      if (p.includePrayerAnchors) {
        const isFullMute = p.quietMode === 'silent_all' || p.quietMode === 'mute_audio';
        const allowPrayerRing = !isFullMute || Boolean(p.adhanOverrideSilent);
        const leadMin = p.adhanLeadMinutes ?? 0;
        p.prayers.forEach((pr) => {
          if (!pr.isObligatory) return;
          const triggerMin = pr.alarmMinutes;
          const occurrenceKey = buildOccurrenceKey(`prayer_${pr.id}`, todayIso, triggerMin);
          const key = `${todayIso}:prayer:${pr.id}:${triggerMin}`;
          if (p.firedReminderKeysRef.current.has(key)) return;
          if (!canFireScheduled(occurrenceKey, triggerMin, 4)) return;
          if (!allowPrayerRing) return;
          const fired = p.triggerTaskAlert(pr.emojiPair, 'prayer', {
            bypassSanctuary: true,
            privacyEmoji: pr.emojiPair,
            displayTitle:
              leadMin > 0
                ? `متبقي ${leadMin} د على أذان ${pr.nameAr}`
                : `حان الآن موعد أذان ${pr.nameAr}`,
            sourceLabel: 'مواقيت الصلاة',
            description: `وقت أذان ${pr.nameAr} (${formatMinutes12h(pr.adhanMinutes, 'ar')})`,
            blockId: `prayer_${pr.id}`,
            occurrenceKey,
          });
          if (fired !== false) p.firedReminderKeysRef.current.add(key);
        });
      }

      const deferWater = p.travelState.active && (p.travelState.deferredCategories?.includes('water') ?? false);
      if (p.waterRemindersEnabled && p.hydrationToday && !deferWater) {
        p.dailyRhythmPlan.hydrationSlots.forEach((slot, idx) => {
          if (p.hydrationToday?.slots[idx]) return;
          if (p.lowEnergyActive && idx % 2 === 1) return;
          const occurrenceKey = buildOccurrenceKey(`water_${slot.cupIndex}`, todayIso, slot.timeMinutes);
          const key = `${todayIso}:water:${slot.cupIndex}`;
          if (p.firedReminderKeysRef.current.has(key)) return;
          if (!canFireScheduled(occurrenceKey, slot.timeMinutes, 4)) return;
          const fired = p.triggerTaskAlert('💧', 'water', {
            privacyEmoji: '💧',
            displayTitle: `موعد شرب كوب ماء (${p.dailyRhythmPlan.cupSizeMl} مل)`,
            sourceLabel: 'ترطيب يومي',
            occurrenceKey,
          });
          if (fired !== false) p.firedReminderKeysRef.current.add(key);
        });
      }

      const deferredMedsSet = p.travelState.active ? new Set(p.travelState.deferredMedIds ?? []) : null;
      const fajrMin = p.prayers.find((x) => x.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
      const maghribMin = p.prayers.find((x) => x.id === 'maghrib')?.adhanMinutes ?? 17 * 60 + 30;
      p.medications.forEach((med) => {
        if (deferredMedsSet?.has(med.id)) return;
        if (med.daysOfWeek && med.daysOfWeek.length > 0 && !med.daysOfWeek.includes(todayW)) return;
        const rawTimesCount = med.times24 && med.times24.length > 0 ? med.times24.length : med.time24 ? 1 : 0;
        const resolved = resolveMedicationDosesForDay(med, {
          isFastingToday: Boolean(p.dailyRhythmPlan.isFastingToday),
          fajrMin,
          maghribMin,
        });
        const takenDoses = med.takenDateKey === todayIso ? med.takenDosesToday ?? [] : [];
        resolved.doses.forEach((dose) => {
          const alreadyTaken =
            rawTimesCount > 1
              ? takenDoses.includes(dose.originalTime24) || takenDoses.includes(dose.effectiveTime24)
              : med.takenDateKey === todayIso;
          if (alreadyTaken) return;

          const occurrenceKey = buildOccurrenceKey(`med_${med.id}`, todayIso, dose.effectiveMin);
          const key = `${todayIso}:med:${med.id}:${dose.effectiveTime24}`;
          if (p.firedReminderKeysRef.current.has(key)) return;
          if (!canFireScheduled(occurrenceKey, dose.effectiveMin, 4)) return;
          const fired = p.triggerTaskAlert('💊', 'medication', {
            privacyEmoji: '💊',
            displayTitle: `موعد الجرعة: ${med.name}`,
            sourceLabel: dose.wasShifted ? 'العلاجات والأدوية · معدّل للصيام' : 'العلاجات والأدوية',
            medicationId: med.id,
            medicationDoseTime24: rawTimesCount > 1 ? dose.originalTime24 : undefined,
            occurrenceKey,
          });
          if (fired !== false) p.firedReminderKeysRef.current.add(key);
        });
      });

      const deferCalendar = p.travelState.active && (p.travelState.deferredCategories?.includes('calendar') ?? false);
      p.liveBlocks.forEach((block) => {
        if (
          block.deleted || block.completed || block.isAllDay || block.source === 'prayer' ||
          block.reflowStatus === 'postponed_travel' ||
          (deferCalendar && block.source === 'google_calendar') ||
          (p.lowEnergyActive && !block.isAnchor && block.source !== 'google_calendar') ||
          p.acknowledgedBlockIdsRef.current.has(block.id)
        ) return;
        const occurrenceKey = buildOccurrenceKey(block.id, todayIso, block.startMin);
        const key = `${todayIso}:event:${block.id}:${block.startMin}`;
        if (p.firedReminderKeysRef.current.has(key)) return;
        if (!canFireScheduled(occurrenceKey, block.startMin, 2)) return;
        const emojiOnly = (block.emojiPair || '📅').trim();
        const cleanTitle = cleanCalendarText(block.categoryAr) || 'موعد في التقويم';
        const soundCat = classifyTaskSound(block.categoryAr, block.emojiPair, block.isAnchor);
        const fired = p.triggerTaskAlert(emojiOnly, soundCat, {
          privacyEmoji: emojiOnly, displayTitle: cleanTitle, sourceLabel: 'تقويم Google',
          description: block.description, blockId: block.id, occurrenceKey,
        });
        if (fired !== false) p.firedReminderKeysRef.current.add(key);
      });

      const deferTasks = p.travelState.active && (p.travelState.deferredCategories?.includes('tasks') ?? false);
      if (!deferTasks && !p.lowEnergyActive) {
        p.googleTasks.forEach((tk) => {
          if (tk.status === 'completed') return;
          const info = extractTaskTimeMinutesForToday(tk, todayIso, p.activeTimeZone);
          if (!info || !info.hasExplicitTime) return;
          const occurrenceKey = buildOccurrenceKey(tk.id, todayIso, info.startMin);
          const key = `${todayIso}:gtask:${tk.id}:${info.startMin}`;
          if (p.firedReminderKeysRef.current.has(key)) return;
          if (!canFireScheduled(occurrenceKey, info.startMin, 2)) return;
          const cleanTitle = cleanCalendarText(tk.title) || 'مهمة مطلوبة الآن';
          const soundCat = classifyTaskSound(tk.title, '☑️', false);
          const fired = p.triggerTaskAlert('☑️', soundCat, {
            privacyEmoji: '☑️', displayTitle: cleanTitle,
            sourceLabel: tk.taskListTitle ? `مهام · ${tk.taskListTitle}` : 'مهام Google',
            taskId: tk.id, taskListId: tk.taskListId, description: tk.notes, occurrenceKey,
          });
          if (fired !== false) p.firedReminderKeysRef.current.add(key);
        });
        // Timed DayTasks (مهامي): 'general' category so the emoji resolves to its organic foley family.
        (p.dayTasks ?? []).forEach((dt) => {
          if (dt.completed) return;
          const occurrenceKey = buildOccurrenceKey(`daytask_${dt.id}`, todayIso, dt.startMin);
          const key = `${todayIso}:daytask:${dt.id}:${dt.startMin}`;
          if (p.firedReminderKeysRef.current.has(key)) return;
          if (!canFireScheduled(occurrenceKey, dt.startMin, 2)) return;
          const emoji = dt.emoji || '☑️';
          const fired = p.triggerTaskAlert(emoji, 'general', {
            privacyEmoji: emoji,
            displayTitle: cleanCalendarText(dt.title) || 'مهمة مطلوبة الآن',
            sourceLabel: 'مهامي',
            dayTaskId: dt.id,
            occurrenceKey,
          });
          if (fired !== false) p.firedReminderKeysRef.current.add(key);
        });
      }

      // Wake-up alarm (web/desktop): sound + alert card + notification at wake time.
      const isFullMuteWake = p.quietMode === 'silent_all' || p.quietMode === 'mute_audio';
      if (p.lifeProfile && p.lifeProfile.enableWakeAlarm !== false && !isFullMuteWake) {
        const wakeMin = p.dailyRhythmPlan.dayStartMin;
        const occurrenceKeyWake = buildOccurrenceKey('wake', todayIso, wakeMin);
        const keyWake = `${todayIso}:wake:${wakeMin}`;
        if (!p.firedReminderKeysRef.current.has(keyWake) && canFireScheduled(occurrenceKeyWake, wakeMin, 4)) {
          const suhoor = Boolean(p.dailyRhythmPlan.isFastingToday);
          const firedWake = p.triggerTaskAlert('⏰', 'general', {
            bypassSanctuary: true,
            privacyEmoji: '⏰',
            displayTitle: suhoor ? 'منبه الاستيقاظ والسحور' : 'منبه الاستيقاظ',
            sourceLabel: 'منبه الاستيقاظ',
            description: suhoor
              ? `حان وقت الاستيقاظ والسحور قبل الفجر (${formatMinutes12h(wakeMin, 'ar')})`
              : `حان وقت الاستيقاظ لبداية يومك (${formatMinutes12h(wakeMin, 'ar')})`,
            blockId: 'wake_alarm',
            occurrenceKey: occurrenceKeyWake,
          });
          if (firedWake !== false) p.firedReminderKeysRef.current.add(keyWake);
        }
      }

      // Habit alerts (web/desktop): card + sound at the habit's resolved time today.
      if (p.habits && p.lifeProfile && !p.lowEnergyActive) {
        const fusionByHabit = new Map(
          resolveSunHabitFusions({
            habits: p.habits,
            todayIso,
            todayWeekday: todayW,
            isFastingToday: Boolean(p.dailyRhythmPlan.isFastingToday),
            prayers: p.prayers,
            plan: p.dailyRhythmPlan,
            profile: p.lifeProfile,
            sunEnabled: Boolean(p.sunlightEnabled),
            sunSessions: p.fusionSunSessions ?? [],
            lowEnergyActive: p.lowEnergyActive,
            sunlightDeferredByTravel: p.travelState.active && (p.travelState.deferredCategories?.includes('sunlight') ?? false),
          }).map((f) => [f.habitId, f] as const)
        );
        for (const habit of p.habits) {
          if (habit.status !== 'active' || habit.completedDates.includes(todayIso)) continue;
          if (habit.skipOnFasting && p.dailyRhythmPlan.isFastingToday) continue;
          if (!isHabitCadenceDue(habit, todayIso, todayW)) continue;
          const startMin =
            resolveHabitAlarmMin(habit, todayIso, p.prayers, p.dailyRhythmPlan, p.lifeProfile, p.sunlightSessions) ??
            resolveHabitFallbackStartMin(p.resolvedHabits, habit.id);
          if (startMin === null) continue;
          const occurrenceKeyHabit = buildOccurrenceKey(`habit_${habit.id}`, todayIso, startMin);
          const keyHabit = `${todayIso}:habit:${habit.id}:${startMin}`;
          if (p.firedReminderKeysRef.current.has(keyHabit)) continue;
          if (!canFireScheduled(occurrenceKeyHabit, startMin, 2)) continue;
          const fusion = fusionByHabit.get(habit.id);
          if (fusion) {
            const firedFused = p.triggerTaskAlert(fusion.habitEmoji, 'general', {
              privacyEmoji: fusion.habitEmoji,
              displayTitle: `${fusion.habitTitle} · ${fusion.sessionLabelAr}`,
              sourceLabel: 'عادات اليوم · الأشعة المفيدة',
              description: fusion.fusedDescriptionAr,
              blockId: `habit_${habit.id}`,
              occurrenceKey: occurrenceKeyHabit,
              fusion: toFusionPayload(fusion),
            });
            if (firedFused !== false) {
              p.firedReminderKeysRef.current.add(keyHabit);
              // The fused alert replaces the sun "start" alert: mark it fired so it never rings again.
              p.firedReminderKeysRef.current.add(`${todayIso}:sunlight_start:${fusion.sessionId}:${fusion.sessionStartMinutes}`);
              markFiredInSession(buildOccurrenceKey(`sunlight_start_${fusion.sessionId}`, todayIso, fusion.sessionStartMinutes));
            }
            continue;
          }
          const { emoji: habitEmoji, cleanTitle: habitTitle } = splitLeadingEmoji(habit.title);
          const firedHabit = p.triggerTaskAlert(habitEmoji, 'walk_health', {
            privacyEmoji: habitEmoji,
            displayTitle: habitTitle || habit.title,
            sourceLabel: 'عادات اليوم',
            description: `حان وقت عادتك (${formatMinutes12h(startMin, 'ar')}) · ${habit.durationMin} د`,
            blockId: `habit_${habit.id}`,
            occurrenceKey: occurrenceKeyHabit,
          });
          if (firedHabit !== false) p.firedReminderKeysRef.current.add(keyHabit);
        }
      }

      if (p.includePrayerAnchors && !p.lowEnergyActive) {
        const maghribItem = p.prayers.find((x) => x.id === 'maghrib');
        if (maghribItem) {
          const redSunMin = (maghribItem as PrayerTimeEntry & { redSunMinutes?: number }).redSunMinutes;
          if (typeof redSunMin === 'number') {
            const occurrenceKeyRed = buildOccurrenceKey('redSun', todayIso, redSunMin);
            const keyRed = `${todayIso}:redSun:${redSunMin}`;
            if (!p.firedReminderKeysRef.current.has(keyRed) && canFireScheduled(occurrenceKeyRed, redSunMin, 4)) {
              const firedRed = p.triggerTaskAlert('🌇 ☀️', 'general', {
                privacyEmoji: '🌇', displayTitle: 'الشمس الحمراء · الساعة الذهبية', sourceLabel: 'مواقيت شمسية',
                description: `الشمس الحمراء · بداية الساعة الذهبية المسائية (${formatMinutes12h(redSunMin, 'ar')}) — الغروب بعد ~6 دقائق`,
                occurrenceKey: occurrenceKeyRed,
              });
              if (firedRed !== false) p.firedReminderKeysRef.current.add(keyRed);
            }
          }
          const occurrenceKeyMag = buildOccurrenceKey('maghrib_solar', todayIso, maghribItem.adhanMinutes);
          const keyMag = `${todayIso}:maghrib_solar:${maghribItem.adhanMinutes}`;
          if (!p.firedReminderKeysRef.current.has(keyMag) && canFireScheduled(occurrenceKeyMag, maghribItem.adhanMinutes, 4)) {
            const firedMag = p.triggerTaskAlert('🌆', 'general', {
              privacyEmoji: '🌆', displayTitle: 'غروب الشمس', sourceLabel: 'مواقيت شمسية',
              description: `غروب الشمس (${formatMinutes12h(maghribItem.adhanMinutes, 'ar')}) — وقت المغرب`,
              occurrenceKey: occurrenceKeyMag,
            });
            if (firedMag !== false) p.firedReminderKeysRef.current.add(keyMag);
          }
        }
      }
    }

    prevNowTickMinRef.current = p.nowTickMin;

    p.medications.forEach((med) => {
      if (typeof med.remainingDoses !== 'number' || med.remainingDoses < 0) return;
      const alertLeadDays = Math.max(1, Math.min(14, med.refillAlertDays ?? 3));
      const daysLeft = computeMedicationDaysLeft(
        med.remainingDoses,
        med.times24 && med.times24.length > 0 ? med.times24.length : 1,
        med.daysOfWeek
      );
      if (daysLeft <= alertLeadDays) {
        const refillKey = `${todayIso}:med_refill:${med.id}`;
        if (!p.firedReminderKeysRef.current.has(refillKey)) p.firedReminderKeysRef.current.add(refillKey);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    p.nowTickMin, p.waterRemindersEnabled, p.dailyRhythmPlan.hydrationSlots,
    p.dailyRhythmPlan.isFastingToday, p.dailyRhythmPlan.cupSizeMl, p.hydrationToday,
    p.medications, p.liveBlocks, p.googleTasks, p.dayTasks, p.activeTimeZone, p.activeSanctuary.type,
    p.quietMode, p.triggerTaskAlert, p.handleLogWaterCup, p.handleAcknowledgeAudioAlert,
    p.includePrayerAnchors, p.adhanOverrideSilent, p.adhanLeadMinutes, p.lowEnergyActive, p.prayers,
    p.habits, p.resolvedHabits, p.lifeProfile, p.dailyRhythmPlan.dayStartMin,
    p.fusionSunSessions, p.sunlightEnabled,
  ]);
}
