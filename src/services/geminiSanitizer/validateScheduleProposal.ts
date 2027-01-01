import type {
  CalendarActionProposal,
  HabitActionProposal,
  PendingProposal,
  TaskActionProposal,
} from '../../types/dayrhythm';
import { classifyScientificTaskEnergy } from '../../engines/lifeRhythmEngine';
import { magnetGap, normalizeHabitOffset } from '../../engines/rhythm/habitPrayerOffset';
import { prayerSpans } from '../../engines/prayer/prayerSpans';
import { guardOnlyNoticeAr } from '../../engines/rhythm/prayerGuardNotice';
import { getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { createGuardDayContext } from './guardDayContext';
import { parseExplicitClockMinutes, wrapMinutes1440, type GeminiScheduleGuardContext, type GeminiScheduleGuardResult, type GeminiScheduleGuardViolation } from './guardTypes';
import { getAnchorBoundsForGuard } from './guardAnchorBounds';
import { checkProposedSlotConstraints } from './guardConstraints';
import { hasProposalPayload } from './proposalPayload';

export function validateGeminiScheduleProposal(
  proposal: PendingProposal,
  context: GeminiScheduleGuardContext
): GeminiScheduleGuardResult {
  const { timeZone, forDate } = createGuardDayContext(context);
  const nowMinutes = context.nowMinutes ?? getNowMinutesInTimeZone(timeZone);

  const violations: GeminiScheduleGuardViolation[] = [];
  const notices: string[] = [];
  const validActions: CalendarActionProposal[] = [];

  for (const act of proposal.actions) {
    if (act.operation === 'delete') {
      validActions.push(act);
      continue;
    }
    let startMin: number | null = null;
    if (typeof act.startTime24 === 'string') {
      const m = act.startTime24.match(/^(\d{1,2}):(\d{2})$/);
      if (m) {
        const hh = Number(m[1]);
        const mm = Number(m[2]);
        if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) startMin = hh * 60 + mm;
      }
    } else if (typeof act.startInMinutes === 'number' && Number.isFinite(act.startInMinutes)) {
      startMin = wrapMinutes1440(nowMinutes + act.startInMinutes);
    }

    if (startMin === null) {
      validActions.push(act);
      continue;
    }

    const day = forDate(act.dateIso || undefined);
    const dur = typeof act.durationMinutes === 'number' ? act.durationMinutes : 30;
    const violation = checkProposedSlotConstraints({
      title: act.title,
      calendarEvent: true,
      startMin,
      durationMin: dur,
      ...day,
    });
    if (violation) {
      violations.push(violation);
    } else {
      validActions.push(act);
      const notice = guardOnlyNoticeAr(prayerSpans(day.prayers, day.profile, day.plan.weekday), startMin, startMin + dur);
      if (notice) notices.push(`«${act.title}»: ${notice}`);
      if (classifyScientificTaskEnergy(act.title) === 'deep_focus') {
        day.deepWorkRanges.push([startMin, startMin + Math.max(10, dur)]);
      }
    }
  }

  const validTasks: TaskActionProposal[] = [];
  for (const tk of proposal.taskActions ?? []) {
    if (tk.operation === 'delete' || tk.operation === 'complete' || tk.operation === 'reopen') {
      validTasks.push(tk);
      continue;
    }
    const explicitMin = parseExplicitClockMinutes(tk.scheduledTime || `${tk.notes ?? ''} ${tk.title ?? ''}`);
    if (explicitMin === null) {
      validTasks.push(tk);
      continue;
    }
    const violation = checkProposedSlotConstraints({
      title: tk.title,
      startMin: explicitMin,
      durationMin: tk.durationMin ?? 30,
      ...forDate(tk.scheduledDate || undefined),
    });
    if (violation) {
      violations.push(violation);
    } else {
      validTasks.push(tk);
    }
  }

  const validHabits: HabitActionProposal[] = [];
  for (const raw of proposal.habitActions ?? []) {
    const hb = normalizeHabitOffset(raw);
    if (!hb) continue;
    if (
      hb.operation === 'remove' ||
      hb.operation === 'pause' ||
      hb.operation === 'toggle_today' ||
      !hb.anchor
    ) {
      validHabits.push(hb);
      continue;
    }
    const day = forDate();
    const bounds = getAnchorBoundsForGuard(hb.anchor, day.prayers, day.plan, day.profile);
    if (!bounds) {
      validHabits.push(hb);
      continue;
    }
    const dur = Math.max(1, hb.durationMin ?? 10);
    // Check if there is at least one freeWindow interval inside the anchor that passes constraints
    const candidateStart = day.remainingWindows.find((w) => {
      const ovS = Math.max(w.startMin, bounds.start);
      const ovE = Math.min(w.endMin, bounds.end);
      return ovE - ovS >= dur;
    });
    let probeStart = candidateStart ? Math.max(candidateStart.startMin, bounds.start) : bounds.start;
    if (hb.magnet && !hb.magnet.untilPeriod && (hb.magnet.edge === 'after'
      ? hb.anchor === `after-${hb.magnet.period}`
      : hb.anchor === 'pre-maghrib' && hb.magnet.period === 'maghrib')) {
      const adhan = day.prayers.find(p => p.id === hb.magnet?.period)?.adhanMinutes;
      probeStart = hb.magnet.edge === 'before'
        ? bounds.end - magnetGap(hb.magnet, bounds.end, adhan) - dur
        : bounds.start + (hb.magnet.offsetMin ?? 0);
    }
    const violation = checkProposedSlotConstraints({
      title: hb.title,
      startMin: probeStart,
      durationMin: dur,
      ...day,
    });
    if (violation) {
      violations.push(violation);
    } else {
      validHabits.push(hb);
    }
  }

  const filteredProposal: PendingProposal = {
    ...proposal,
    actions: validActions,
    taskActions: validTasks.length > 0 ? validTasks : undefined,
    habitActions: validHabits.length > 0 ? validHabits : undefined,
  };

  return {
    allowed: violations.length === 0,
    filteredProposal: hasProposalPayload(filteredProposal) ? filteredProposal : undefined,
    violations,
    refusalMessageAr: violations.length > 0 ? violations.map((v) => v.reasonAr).join(' · ') : null,
    noticeAr: notices.length > 0 ? `⚠️ ${notices.join(' · ')}` : null,
  };
}

