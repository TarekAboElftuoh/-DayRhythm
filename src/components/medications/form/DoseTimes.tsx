import { Link2, Plus, Trash2 } from 'lucide-react';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { PRAYER_DURATION_LABELS_AR } from '../../../engines/prayer/prayerWindows';
import type { MedDoseAnchor } from '../../../types/dayrhythm';
import { CHOICE, CHOICE_OFF, CHOICE_ON } from '../../ui/choiceStyles';
import { GlassButton } from '../../ui/GlassButton';
import { SEGMENT_TRACK, SegmentButton } from '../../ui/SegmentButton';
import { TimeText } from '../../ui/TimeText';
import { isMovedOffPrayer, LINK_OFFSET } from './doseEdits';
import { MAX_DOSES } from './medDraft';
import { isPrayerRef, PRAYER_REFS, type PrayerDoseRef } from './medPresets';
import { byMinute, type DoseSchedule } from './useDoseSchedule';
import type { MedDraftForm } from './useMedDraft';

const REF_LABEL = { ...PRAYER_DURATION_LABELS_AR, sleep: 'النوم', wake: 'الاستيقاظ' };
const LINK_BTN = 'dr-press inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 px-1 text-[13px] font-semibold text-[var(--dr-ink-on-wash)]';
const EDGES = [['before', 'قبل الصلاة'], ['after', 'بعد الصلاة']] as const;

export function PrayerChoices({ chosen, edge, onToggle, onEdge, id }: {
  chosen: readonly string[]; edge: MedDoseAnchor['edge']; id: string;
  onToggle: (ref: PrayerDoseRef) => void; onEdge: (edge: MedDoseAnchor['edge']) => void;
}) {
  return (
    <div className="grid gap-2">
      <div role="group" aria-label="الصلوات" className="grid grid-cols-5 gap-1.5">
        {PRAYER_REFS.map((ref) => (
          <button key={ref} type="button" aria-pressed={chosen.includes(ref)} onClick={() => onToggle(ref)}
            className={`${CHOICE} focus-visible:-outline-offset-2 px-0.5 ${chosen.includes(ref) ? CHOICE_ON : CHOICE_OFF}`}>{REF_LABEL[ref]}</button>
        ))}
      </div>
      <div role="group" aria-label="قبل الصلاة أو بعدها" className={SEGMENT_TRACK}>
        {EDGES.map(([value, label]) => (
          <SegmentButton key={value} active={edge === value} layoutId={`${id}-edge`} aria-pressed={edge === value}
            onClick={() => onEdge(value)}>{label}</SegmentButton>
        ))}
      </div>
    </div>
  );
}

/** One button per dose, in the left-to-right order of the strip above. */
export function DoseTimeButtons({ form, schedule }: { form: MedDraftForm; schedule: DoseSchedule }) {
  const { times24 } = form.draft;
  return (
    <div dir="ltr" role="group" aria-label="مواعيد الجرعات" className="flex flex-wrap justify-center gap-2">
      {byMinute(schedule, times24).map((i) => {
        const active = schedule.selected === i;
        return (
          <button key={i} type="button" aria-expanded={active} onClick={() => schedule.select(active ? null : i)}
            className={`${CHOICE} focus-visible:-outline-offset-2 inline-flex min-w-[104px] items-center justify-center gap-1.5 px-3 text-[15px] ${active ? CHOICE_ON : CHOICE_OFF}`}>
            <TimeText className="font-semibold" value={formatMinutes12h(schedule.minuteAt(i))} />
            {schedule.isLinked(i) && <Link2 role="img" aria-label="جرعة مرتبطة" strokeWidth={1.75} className="size-3.5" />}
          </button>
        );
      })}
      {schedule.preset === 'custom' && times24.length < MAX_DOSES && (
        <button type="button" dir="rtl" onClick={schedule.add} className={LINK_BTN}>
          <Plus aria-hidden="true" strokeWidth={1.75} className="size-4" />جرعة
        </button>
      )}
    </div>
  );
}

const KINDS = [['fixed', 'ثابت'], ['prayer', 'صلاة'], ['sleep', 'نوم'], ['wake', 'استيقاظ']] as const;
const NUDGES = [[-60, 'ساعة أبكر'], [-5, '5 دقائق أبكر'], [5, '5 دقائق أبعد'], [60, 'ساعة أبعد']] as const;

/** Edits the chosen dose in place. A custom dose can also follow a prayer, sleep or waking. */
export function DoseEditor({ form, schedule, index }: { form: MedDraftForm; schedule: DoseSchedule; index: number }) {
  const { times24, doseAnchors } = form.draft;
  const anchor = doseAnchors[times24[index]];
  const custom = schedule.preset === 'custom';
  const kind = !anchor ? 'fixed' : isPrayerRef(anchor.ref) ? 'prayer' : anchor.ref;
  const link = (ref: MedDoseAnchor['ref'], edge: MedDoseAnchor['edge']) => schedule.link(index, { ref, edge, offsetMin: LINK_OFFSET });
  const chooseKind = (next: (typeof KINDS)[number][0]) => {
    if (next === kind) return;
    if (next === 'fixed') schedule.unlink(index);
    else if (next === 'sleep') link('sleep', 'before');
    else if (next === 'wake') link('wake', 'after');
    else link('dhuhr', 'after');
  };
  const [hourBack, back, forth, hourForth] = NUDGES.map(([delta, label]) => (
    <GlassButton key={delta} size="sm" className="px-0!" aria-label={label} onClick={() => schedule.nudge(index, delta)}>
      <span dir="rtl" className="whitespace-nowrap"><bdi dir="ltr">{delta > 0 ? '+' : '-'}{Math.abs(delta) === 60 ? 1 : 5}</bdi> {Math.abs(delta) === 60 ? 'س' : 'د'}</span>
    </GlassButton>
  ));

  return (
    <div role="group" aria-label="تعديل الجرعة" className="grid gap-3 rounded-xl border border-hairline bg-well p-3">
      <div dir="ltr" className="grid grid-cols-[repeat(2,48px)_1fr_repeat(2,48px)] items-center gap-1">
        {hourBack}{back}
        <span aria-live="polite" className="text-center text-xl font-bold text-ink"><TimeText value={formatMinutes12h(schedule.minuteAt(index))} /></span>
        {forth}{hourForth}
      </div>
      {custom && (
        <div role="group" aria-label="الجرعة تتبع" className={SEGMENT_TRACK}>
          {KINDS.map(([id, label]) => (
            <SegmentButton key={id} active={kind === id} layoutId="med-dose-kind" aria-pressed={kind === id} onClick={() => chooseKind(id)}>{label}</SegmentButton>
          ))}
        </div>
      )}
      {custom && anchor && isPrayerRef(anchor.ref) && (
        <PrayerChoices id="med-dose" chosen={[anchor.ref]} edge={anchor.edge}
          onToggle={(ref) => link(ref, anchor.edge)} onEdge={(edge) => link(anchor.ref, edge)} />
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-[13px] leading-5 text-[var(--text-muted)]">
          {anchor ? <>{anchor.edge === 'before' ? 'قبل' : 'بعد'} {REF_LABEL[anchor.ref]}{isMovedOffPrayer(form.draft, index, form.anchorCtx) ? ' · أقرب وقت خارج الصلاة'
            : anchor.offsetMin > 0 ? <> بـ <bdi dir="ltr">{anchor.offsetMin}</bdi> د</> : ' مباشرة'}</>
            : schedule.preset === 'every8' ? 'تتحرك الجرعات معاً' : 'وقت ثابت كل يوم'}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {anchor && !custom && <button type="button" onClick={() => schedule.unlink(index)} className={LINK_BTN}>وقت ثابت</button>}
          {custom && (times24.length > 1 || form.allowUntimed) && (
            <button type="button" aria-label="حذف الجرعة" onClick={() => schedule.remove(index)} className={LINK_BTN}>
              <Trash2 aria-hidden="true" strokeWidth={1.75} className="size-4" />
            </button>
          )}
          <button type="button" onClick={() => schedule.select(null)} className={LINK_BTN}>تم</button>
        </span>
      </div>
    </div>
  );
}
