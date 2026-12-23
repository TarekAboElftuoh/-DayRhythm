/** The exact Arabic text of a card, written by code from the final proposal and never by the model. */
import { ARABIC_WEEKDAYS, DYNAMIC_HABIT_ANCHOR_LABELS } from '../../engines/lifeRhythmEngine';
import type { PendingProposal } from '../../types/dayrhythm';
import { clock, dayLabel } from './localText';

const PRAYER: Record<string, string> = { fajr: 'الفجر', dhuhr: 'الضهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشا' };
const PRIORITY: Record<string, string> = { high: 'أولوية عالية', medium: 'أولوية متوسطة', low: 'أولوية قليلة' };
const FREQ: Record<string, string> = { daily: 'كل يوم', weekly: 'كل أسبوع', monthly: 'كل شهر' };
const CLEAR: Record<string, string> = {
  scheduledDate: 'اليوم', scheduledTime: 'الوقت', prayerAnchor: 'ربط الصلاة', durationMin: 'المدة',
  subtasks: 'المهام الفرعية', recurrence: 'التكرار', allowOverlap: 'التداخل',
};
const RITUAL: Record<string, string> = { room_weekly: 'تنضيف الأوضة', pc_biweekly: 'تنضيف الكمبيوتر', personal_monthly: 'العناية الشخصية' };
const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

const q = (name: unknown) => `«${String(name ?? '')}»`;
const join = (...parts: unknown[]) => parts.filter((part) => typeof part === 'string' && part).join(' · ');
const days = (ids?: readonly number[]) => ids?.length
  ? `أيام ${ids.map((id) => ARABIC_WEEKDAYS.find((day) => day.id === id)?.fullAr ?? id).join('، ')}` : '';
const minutes = (value?: number) => value ? `مدة ${value} دقيقة` : '';

/** What the card still needs to say that the raw action does not carry. */
export interface DescribeContext {
  todayIso: string;
  /** Stored name of an edited item, for "from → to". */
  oldTitle: (id: string | undefined) => string | undefined;
  knownLists?: readonly string[];
  /** The habit is already marked done today, so the toggle would unmark it. */
  isDone?: (id: string | undefined) => boolean;
}

export function describeProposal(proposal: PendingProposal, c: DescribeContext): string {
  const day = (iso?: string) => iso ? dayLabel(iso, c.todayIso) : '';
  const at = (time?: string) => time ? `الساعة ${clock(time)}` : '';
  const rename = (id: string | undefined, name: string) => {
    const old = c.oldTitle(id);
    return old && old !== name ? `${q(old)} ويبقى اسمه ${q(name)}` : q(name);
  };
  const lines: string[] = [];

  for (const a of proposal.actions) {
    const repeat = a.recurrenceRule === 'DAILY' ? 'كل يوم'
      : a.recurrenceRule ? join('كل أسبوع', days(a.byDays?.map((code) => CODES.indexOf(code)))) : '';
    const series = a.applyToAllDays ? 'لكل المرات الجاية' : '';
    const when = join(day(a.dateIso), at(a.startTime24));
    if (a.operation === 'delete') lines.push(join(`حذف ${q(a.title)} من التقويم`, when, series));
    else if (a.operation === 'create') {
      lines.push(join(`إضافة ${q(a.title)} في التقويم`, when, minutes(a.durationMinutes), repeat, a.description && `وصف: ${a.description}`));
    } else lines.push(join(`تعديل ميعاد ${rename(a.eventId, a.title)}`, when && `هيبقى ${when}`, minutes(a.durationMinutes), series, a.description && `وصف: ${a.description}`));
  }
  for (const t of proposal.taskActions ?? []) {
    if (t.operation === 'complete') lines.push(`تعليم مهمة ${q(t.title)} إنها خلصت`);
    else if (t.operation === 'reopen') lines.push(`رجوع مهمة ${q(t.title)} كإنها لسه ما خلصتش`);
    else if (t.operation === 'delete') lines.push(`حذف مهمة ${q(t.title)}`);
    else {
      const list = t.taskListId ?? (t.operation === 'create' ? 'عام' : undefined);
      const anchor = t.prayerAnchor;
      lines.push(join(
        t.operation === 'create' ? `إضافة مهمة ${q(t.title)}`
          : list ? `نقل مهمة ${rename(t.taskId, t.title)} إلى قائمة ${q(list)}`
          : `تعديل مهمة ${rename(t.taskId, t.title)}`,
        day(t.scheduledDate), at(t.scheduledTime),
        anchor && `${anchor.edge === 'before' ? 'قبل' : 'بعد'} ${PRAYER[anchor.ref] ?? anchor.ref}${anchor.offsetMin ? ` بـ ${anchor.offsetMin} دقيقة` : ''}`,
        minutes(t.durationMin), t.priority && PRIORITY[t.priority],
        t.recurrence && join(FREQ[t.recurrence.freq], days(t.recurrence.byWeekday)),
        t.operation === 'create' && list && `قائمة ${q(list)}${!c.knownLists || c.knownLists.includes(list) ? '' : ' (قائمة جديدة)'}`,
        t.subtasks?.length && `مهام فرعية: ${t.subtasks.map((sub) => sub.title).join('، ')}`,
        t.notes && `ملاحظة: ${t.notes}`,
        t.clear?.length && `مسح ${t.clear.map((field) => CLEAR[field] ?? field).join('، ')}`,
      ));
    }
  }
  for (const m of proposal.medicationActions ?? []) {
    const times = (m.times24?.length ? m.times24 : m.time24 ? [m.time24] : []).map(at).join(' و');
    const verb = { add: 'إضافة دوا', update: 'تعديل دوا', remove: 'حذف دوا', mark_taken: 'تسجيل إنك أخدت' }[m.operation];
    if (m.operation === 'remove') lines.push(`${verb} ${q(m.name)} نهائيًا`);
    else lines.push(join(`${verb} ${m.operation === 'update' ? rename(m.medicationId, m.name) : q(m.name)}`,
      times || (m.operation === 'add' ? 'من غير ميعاد ثابت' : m.operation === 'mark_taken' ? 'الجرعة اللي عليها الدور' : ''), days(m.daysOfWeek),
      m.doseNote && `ملاحظة: ${m.doseNote}`, m.remainingDoses !== undefined && `باقي ${m.remainingDoses} جرعة`,
      m.courseEndDate && `لحد ${day(m.courseEndDate)}`));
  }
  for (const a of proposal.creativeActions ?? []) {
    const verb = { add: 'إضافة نشاط', update: 'تعديل نشاط', remove: 'حذف نشاط', log_session: 'تسجيل جلسة في نشاط', log_today: 'تسجيل جلسة في نشاط' }[a.operation];
    lines.push(join(`${verb} ${a.operation === 'update' ? rename(a.activityId, a.name) : q(a.name)}`,
      ...(a.operation === 'add' || a.operation === 'update' ? [
        a.goalCount && `الهدف ${a.goalCount} جلسات`, a.cadence && FREQ[a.cadence], minutes(a.sessionMinutes), at(a.scheduledTime24),
      ] : [])));
  }
  for (const h of proposal.habitActions ?? []) {
    const verb = { add: 'إضافة عادة', update: 'تعديل عادة', pause: 'إيقاف مؤقت لعادة', activate: 'تفعيل عادة', remove: 'حذف عادة',
      toggle_today: c.isDone?.(h.habitId) ? 'شيل علامة الإنجاز النهارده من عادة' : 'تعليم إنجاز النهارده لعادة' }[h.operation];
    const details = h.operation === 'remove' || h.operation === 'toggle_today' ? [] : [
      h.anchor && DYNAMIC_HABIT_ANCHOR_LABELS[h.anchor]?.labelAr, minutes(h.durationMin), days(h.daysOfWeek)];
    lines.push(join(`${verb} ${h.operation === 'update' ? rename(h.habitId, h.title) : q(h.title)}`, ...details));
  }
  for (const m of proposal.memoryActions ?? []) {
    const old = m.operation === 'update' ? c.oldTitle(m.memoryId) : undefined;
    lines.push(`${{ add: 'حفظ في الذاكرة', update: 'تعديل في الذاكرة', remove: 'مسح من الذاكرة' }[m.operation]}: ${old ? `${q(old)} تبقى ` : ''}${q(m.ruleText)}`);
  }
  for (const w of proposal.hydrationActions ?? []) {
    lines.push(w.operation === 'undo_last' ? 'مسح آخر كوباية مية متسجلة'
      : w.operation === 'add_cups' ? join(w.cups === 1 ? 'تسجيل كوباية مية' : w.cups === 2 ? 'تسجيل كوبايتين مية' : `تسجيل ${w.cups} كوبايات مية`, day(w.dateIso ?? c.todayIso))
        : `${w.done ? 'تعليم' : 'إلغاء'} الكوباية رقم ${w.slotIndex + 1}`);
  }
  for (const f of proposal.focusActions ?? []) {
    lines.push(f.operation === 'start' ? `بدء جلسة تركيز ${f.minutes} دقيقة`
      : { pause: 'إيقاف جلسة التركيز مؤقتًا', resume: 'تكملة جلسة التركيز', extend5: 'زيادة 5 دقايق على جلسة التركيز', finish: 'إنهاء جلسة التركيز' }[f.operation]);
  }
  for (const a of proposal.alarmActions ?? []) {
    lines.push(a.operation === 'snooze_active' ? `تأجيل التنبيه الشغال ${a.minutes} دقيقة`
      : { complete_active: 'تعليم التنبيه الشغال إنه تم', dismiss_active: 'إغلاق التنبيه الشغال (لو دوا هيتسجل متخطى)', dismiss_all: 'إغلاق كل التنبيهات' }[a.operation]);
  }
  for (const s of proposal.shieldActions ?? []) {
    lines.push(s.operation === 'snooze' ? `إيقاف درع الشاشة ${s.minutes} دقيقة`
      : { enable: 'تشغيل درع الشاشة', disable: 'إيقاف درع الشاشة', clear_snooze: 'رجوع درع الشاشة للشغل' }[s.operation]);
  }
  for (const r of proposal.ritualActions ?? []) {
    lines.push(r.operation === 'mark_done' ? `تسجيل إن ${RITUAL[r.ritualId]} خلص` : `تأجيل ${RITUAL[r.ritualId]} ${r.days} يوم`);
  }
  for (const diff of proposal.settingsPatchProposal?.diffs ?? []) {
    const until = diff.key === 'travelState' ? proposal.settingsPatchProposal?.patch.travelState?.returnDate : undefined;
    lines.push(join(`تغيير ${diff.labelAr} من ${diff.beforeDisplay} إلى ${diff.afterDisplay}`, until && `لحد ${day(until)}`));
  }
  return lines.join(' + ');
}
