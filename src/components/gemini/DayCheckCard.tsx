import { useId, useState, type ReactNode } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import type { DayCheck, DayInsightInput } from '../../ai/insights/dayCheck';
import { reviewEvening, type EveningReview } from '../../ai/insights/eveningReview';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { TimeRange } from '../ui/TimeText';
import { arCount, type ArForms } from '../../utils/arCount';

const buttonClass = 'dr-press glass-btn min-h-11 min-w-11 rounded-xl px-3 text-sm font-medium text-ink';
const listClass = 'grid gap-2 text-sm [overflow-wrap:anywhere]';

const CONFLICTS: ArForms = { one: 'تعارض واحد', two: 'تعارضان', few: 'تعارضات', many: 'تعارضًا' };
const OVERDUE: ArForms = { one: 'مهمة متأخرة', two: 'مهمتان متأخرتان', few: 'مهام متأخرة', many: 'مهمة متأخرة' };
const LOW_STOCK: ArForms = { one: 'علاج مخزونه قليل', two: 'علاجان مخزونهما قليل', few: 'علاجات مخزونها قليل', many: 'علاجًا مخزونه قليل' };
const FREE_GAPS: ArForms = { one: 'وقت فاضي', two: 'وقتان فاضيان', few: 'أوقات فاضية', many: 'وقتًا فاضيًا' };

function Count({ value }: { value: number }) {
  return <bdi dir="ltr" className="font-mono-tabular">{value}</bdi>;
}

function ClockRange({ startMin, endMin }: { startMin: number; endMin: number }) {
  return (
    <TimeRange
      from={formatMinutes12h(startMin, 'ar')}
      to={formatMinutes12h(endMin, 'ar')}
      className="text-xs text-[var(--text-muted)]"
    />
  );
}

function Disclosure({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  return (
    <div id={id} aria-hidden={!open}>
      <AnimatePresence initial={false}>
        {open && (
          <m.div
            className="overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeInOut' }}
          >
            <div className="grid gap-3 border-t border-hairline pt-3">{children}</div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ScheduleDetails({ check }: { check: DayCheck }) {
  return (
    <>
      {check.conflicts.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium">التعارضات</h3>
          <ul className={listClass}>
            {check.conflicts.map((conflict) => (
              <li key={conflict.id}>
                <span>«{conflict.title}» مع «{conflict.otherTitle}»</span>{' '}
                <ClockRange {...conflict} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <h3 className="mb-1 text-sm font-medium">أوقات فاضية</h3>
        {check.freeGaps.length > 0 ? (
          <ul className="flex flex-wrap gap-x-3 gap-y-2">
            {check.freeGaps.map((gap) => <li key={gap.startMin}><ClockRange {...gap} /></li>)}
          </ul>
        ) : <p className="text-sm text-[var(--text-muted)]">مفيش وقت فاضي لباقي اليوم.</p>}
      </div>
      {check.overdue.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium">مهام متأخرة</h3>
          <ul className={listClass}>
            {check.overdue.map((task) => <li key={task.id}>{task.title}</li>)}
          </ul>
        </div>
      )}
      {check.lowStock.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium">مخزون الدواء قليل</h3>
          <ul className={listClass}>
            {check.lowStock.map((med) => <li key={med.id}>{med.name}</li>)}
          </ul>
        </div>
      )}
    </>
  );
}

function ReviewDetails({ review }: { review: EveningReview }) {
  const { water, doses, habits, focus, suggestions } = review;
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
        <div><dt>💧 الميه</dt><dd><Count value={water.logged} /> من <Count value={water.target} /> كوب</dd></div>
        <div><dt>💊 الجرعات</dt><dd><Count value={doses.taken} /> من <Count value={doses.scheduled} /></dd></div>
        <div><dt>العادات</dt><dd><Count value={habits.completed} /> من <Count value={habits.due} /></dd></div>
        <div><dt>التركيز</dt><dd><Count value={focus.minutes} /> دقيقة في <Count value={focus.sessions} /> جلسة</dd></div>
      </dl>
      {suggestions.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium">اقتراحات لبكرة</h3>
          <ul className={listClass}>{suggestions.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        </div>
      )}
    </>
  );
}

export function DayCheckCard({ check, input }: { check: DayCheck; input: DayInsightInput }) {
  const id = useId();
  const [panel, setPanel] = useState<'schedule' | 'review' | null>(null);
  const [review, setReview] = useState<EveningReview | null>(null);
  const scheduleOpen = panel === 'schedule';
  const reviewOpen = panel === 'review' && review?.dateIso === input.day.dateIso;
  const flags = [
    { count: check.conflicts.length, forms: CONFLICTS },
    { count: check.overdue.length, forms: OVERDUE },
    { count: check.lowStock.length, forms: LOW_STOCK },
  ].filter(({ count }) => count > 0);

  function toggleReview() {
    if (reviewOpen) {
      setPanel(null);
      return;
    }
    if (review?.dateIso !== input.day.dateIso) setReview(reviewEvening(input));
    setPanel('review');
  }

  return (
    <section
      dir="rtl"
      aria-labelledby={`${id}-heading`}
      className="w-full max-w-lg rounded-2xl border border-hairline bg-[var(--dr-modal-surface)] p-3 text-ink"
    >
      <h2 id={`${id}-heading`} className="text-sm font-semibold">يومك النهارده</h2>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
        {flags.map(({ count, forms }) => <span key={forms.one}>{arCount(count, forms)}</span>)}
        {check.freeGaps.length ? <span>{arCount(check.freeGaps.length, FREE_GAPS)}</span>
          : <span>مفيش وقت فاضي</span>}
      </div>
      <div className="my-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass}
          aria-expanded={scheduleOpen}
          aria-controls={`${id}-schedule`}
          onClick={() => setPanel(scheduleOpen ? null : 'schedule')}
        >
          التفاصيل
        </button>
        <button
          type="button"
          className={buttonClass}
          aria-expanded={reviewOpen}
          aria-controls={`${id}-review`}
          onClick={toggleReview}
        >
          مراجعة المساء
        </button>
      </div>
      <Disclosure id={`${id}-schedule`} open={scheduleOpen}><ScheduleDetails check={check} /></Disclosure>
      <Disclosure id={`${id}-review`} open={reviewOpen}>{review && <ReviewDetails review={review} />}</Disclosure>
    </section>
  );
}
