import { useId, type Dispatch, type SetStateAction } from 'react';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { estimateCourseEnd } from '../../../engines/rhythm/medCardSelectors';
import { resolveMedicationDosesForDay } from '../../../engines/rhythm/medicationSchedule';
import { DayPaintRow } from '../../dashboard/medForm/WeekdayFastingControls';
import { MAX_DOSES, parseStock } from './medDraft';
import { FastingPolicyPicker } from './FastingPolicyPicker';
import { FormSection } from './FormSection';
import { RefillAlertPicker } from './RefillAlertPicker';
import { StockStepper } from './StockStepper';
import type { MedDraftForm } from './useMedDraft';

interface MedFormSmartProps {
  form: MedDraftForm;
}

function getFastingPreview(form: MedDraftForm, times24: string[]) {
  if (!form.fastingContext.isFastingToday || form.draft.fastingPolicy === 'unchanged') return null;
  const { draft, fastingContext } = form;
  const schedule = resolveMedicationDosesForDay({
    id: form.med?.id ?? '',
    name: draft.name,
    doseNote: draft.doseNote,
    time24: times24[0],
    times24,
    fastingPolicy: draft.fastingPolicy,
    takenDateKey: '',
    calendarEventId: '',
  }, fastingContext);
  const shifted = schedule.doses.find((dose) => dose.wasShifted);
  if (shifted) return { from: formatTime24To12h(shifted.originalTime24), to: formatTime24To12h(shifted.effectiveTime24) };
  if (!schedule.skippedCount) return null;
  const skipped = times24.find((time) => !schedule.doses.some((dose) => dose.originalTime24 === time));
  return skipped ? { from: formatTime24To12h(skipped), to: null } : null;
}

export function MedFormSmart({ form }: MedFormSmartProps) {
  const id = useId();
  const layoutId = `med-form-${form.mode}-${id}`;
  const { draft, todayIso } = form;
  const times = draft.times24.length ? draft.times24.slice(0, MAX_DOSES) : [form.fallbackTime24];
  const stock = parseStock(draft.remainingDoses);
  const hasSourcedEnd = Boolean(draft.courseEndSource && draft.courseEndDate);
  const courseEnd = hasSourcedEnd
    ? draft.courseEndDate
    : estimateCourseEnd(stock < 0 ? '' : String(stock), times.length, draft.daysOfWeek, todayIso);
  const setDays: Dispatch<SetStateAction<number[]>> = (next) => {
    form.updateDraft((previous) => ({
      ...previous,
      daysOfWeek: [...new Set(typeof next === 'function' ? next(previous.daysOfWeek) : next)],
    }));
  };

  return (
    <div dir="rtl" className="min-w-0 space-y-3 px-3 [letter-spacing:0] lg:col-start-2 lg:px-0">
      <FormSection
        title="التكرار"
        summary={draft.daysOfWeek.length ? <><bdi dir="ltr" className="tabular-nums">{draft.daysOfWeek.length}</bdi> أيام</> : 'يومياً'}
      >
        <div className="@container">
          <div className="[&_[role=group]]:grid-cols-4 @[332px]:[&_[role=group]]:grid-cols-7">
            <DayPaintRow days={draft.daysOfWeek} setDays={setDays} />
          </div>
        </div>
      </FormSection>
      <FormSection title="الصيام">
        <FastingPolicyPicker
          value={draft.fastingPolicy}
          onChange={(policy) => form.changeField('fastingPolicy', policy)}
          layoutId={`${layoutId}-fasting`}
          preview={getFastingPreview(form, times)}
          className="[html.theme-sun_&]:[&_p]:text-zinc-700 [html.theme-sun_&]:[&>span]:text-zinc-700"
        />
      </FormSection>
      <FormSection title="المخزون" summary={stock < 0 ? 'غير متتبع' : <><bdi dir="ltr" className="tabular-nums">{stock}</bdi> جرعة</>}>
        <StockStepper
          value={stock}
          packSize={form.med?.packSize}
          onChange={(doses) => form.changeField('remainingDoses', doses < 0 ? '' : String(doses))}
        />
        {stock >= 0 && (
          <RefillAlertPicker
            value={draft.refillAlertDays}
            onChange={(days) => form.changeField('refillAlertDays', days)}
            layoutId={`${layoutId}-refill`}
          />
        )}
        {courseEnd && (
          <p className="text-[13px] leading-relaxed text-zinc-300 [html.theme-sun_&]:text-zinc-700" aria-live="polite">
            {hasSourcedEnd ? 'نهاية العلاج' : 'نهاية العلاج المتوقعة'} <bdi dir="ltr" className="tabular-nums"><time dateTime={courseEnd}>{courseEnd}</time></bdi>
          </p>
        )}
      </FormSection>
    </div>
  );
}
