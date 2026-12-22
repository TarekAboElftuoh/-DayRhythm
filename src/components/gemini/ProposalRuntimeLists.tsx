import React from 'react';
import { BellRing, Moon, Repeat, Timer } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { AiRuntimeActionLists } from '../../types/rhythm/aiActions';
import type { AppLanguage, PendingProposal, TaskActionProposal } from '../../types/dayrhythm';
import { FluentEmoji } from '../FluentEmoji';
import { TimeText } from '../ui/TimeText';

const num = (n: number | string) => <bdi dir="ltr">{n}</bdi>;
const RITUAL_NAMES = { room_weekly: 'تنظيف الغرفة', pc_biweekly: 'تنظيف الكمبيوتر', personal_monthly: 'العناية الشخصية' };

type Row<A> = (action: A) => { title: React.ReactNode; detail: React.ReactNode };
type Rows = { [K in keyof AiRuntimeActionLists]: { icon: React.ReactNode; row: Row<AiRuntimeActionLists[K][number]> } };

const icon = (Icon: typeof Timer) => <Icon strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />;

export const RUNTIME_ROWS: Rows = {
  hydrationActions: {
    icon: <FluentEmoji emoji="💧" size={14} className="shrink-0" />,
    row: (a) => ({
      title: 'الماء',
      detail: a.operation === 'add_cups' ? <>إضافة {num(a.cups)} كوب{a.dateIso ? <> · {num(a.dateIso)}</> : null}</>
        : a.operation === 'undo_last' ? 'تراجع عن آخر كوب'
          : <>{a.done ? 'تعليم' : 'إلغاء'} الكوب {num((a.slotIndex ?? 0) + 1)}</>,
    }),
  },
  focusActions: {
    icon: icon(Timer),
    row: (a) => ({
      title: 'التركيز',
      detail: a.operation === 'start' ? <>بدء {num(a.minutes)} د</>
        : a.operation === 'pause' ? 'إيقاف مؤقت' : a.operation === 'resume' ? 'استئناف'
          : a.operation === 'extend5' ? <>تمديد {num(5)} د</> : 'إنهاء الجلسة',
    }),
  },
  alarmActions: {
    icon: icon(BellRing),
    row: (a) => ({
      title: a.operation === 'dismiss_all' ? 'كل التنبيهات' : 'التنبيه الحالي',
      detail: a.operation === 'complete_active' ? 'تم'
        : a.operation === 'snooze_active' ? <>تأجيل {num(a.minutes)} د</> : 'إغلاق (الدواء يُسجَّل متخطى)',
    }),
  },
  shieldActions: {
    icon: icon(Moon),
    row: (a) => ({
      title: 'درع الشاشة',
      detail: a.operation === 'enable' ? 'تفعيل' : a.operation === 'disable' ? 'إيقاف'
        : a.operation === 'snooze' ? <>غفوة {num(a.minutes)} د</> : 'إلغاء الغفوة',
    }),
  },
  ritualActions: {
    icon: icon(Repeat),
    row: (a) => ({
      title: RITUAL_NAMES[a.ritualId] ?? 'مهمة دورية',
      detail: a.operation === 'mark_done' ? 'تم إنجازها' : <>تأجيل {num(a.days)} يوم</>,
    }),
  },
};

function runtimeList<K extends keyof AiRuntimeActionLists>(key: K, items: AiRuntimeActionLists[K]) {
  const { icon: rowIcon, row } = RUNTIME_ROWS[key];
  return (
    <ul key={key} className="divide-y divide-hairline text-xs">
      {(items as Array<AiRuntimeActionLists[K][number]>).map((action, idx) => {
        const { title, detail } = row(action);
        return (
          <li key={`${key}-${idx}`} className="py-1.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-ink font-medium min-w-0">
              {rowIcon}
              <span className="truncate">{title}</span>
            </span>
            <span className="text-[var(--dr-aqua)] shrink-0 text-xs">{detail}</span>
          </li>
        );
      })}
    </ul>
  );
}

export const ProposalRuntimeLists: React.FC<{ proposal: Partial<PendingProposal> }> = ({ proposal }) => (
  <>
    {(Object.keys(RUNTIME_ROWS) as Array<keyof AiRuntimeActionLists>).map((key) => {
      const items = proposal[key];
      return items?.length ? runtimeList(key, items) : null;
    })}
  </>
);

const PRIORITY = { high: 'أولوية عالية', medium: 'أولوية متوسطة', low: 'أولوية منخفضة' };
const PRAYER = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const FREQ = { daily: 'يومياً', weekly: 'أسبوعياً', monthly: 'شهرياً' };
const CLEAR = {
  scheduledDate: 'اليوم', scheduledTime: 'الوقت', prayerAnchor: 'ربط الصلاة', durationMin: 'المدة',
  subtasks: 'المهام الفرعية', recurrence: 'التكرار', allowOverlap: 'التداخل',
};

/** Second line of a task row: every rich field the confirm will write or clear. */
export const TaskDetails: React.FC<{ task: TaskActionProposal; language: AppLanguage }> = ({ task, language }) => {
  const { priority, scheduledDate, scheduledTime, prayerAnchor, durationMin, subtasks, recurrence, allowOverlap, clear } = task;
  const parts: React.ReactNode[] = [
    priority && PRIORITY[priority],
    scheduledDate && num(scheduledDate),
    scheduledTime && <TimeText value={formatTime24To12h(scheduledTime, language)} />,
    prayerAnchor && <>{prayerAnchor.edge === 'before' ? 'قبل' : 'بعد'} {PRAYER[prayerAnchor.ref]} بـ {num(prayerAnchor.offsetMin)} د</>,
    durationMin && <>{num(durationMin)} د</>,
    subtasks?.length && <>{num(subtasks.length)} مهام فرعية</>,
    recurrence && FREQ[recurrence.freq],
    allowOverlap && 'يسمح بالتداخل',
    clear?.length && `مسح: ${clear.map((f) => CLEAR[f] ?? f).join('، ')}`,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <div className="text-[var(--text-muted)] flex flex-wrap gap-x-2 gap-y-1 ps-5">
      {parts.map((part, i) => <span key={i}>{part}</span>)}
    </div>
  );
};
