import { useId, type Dispatch, type SetStateAction } from 'react';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { estimateCourseEnd } from '../../../engines/rhythm/medCardSelectors';
import { resolveMedicationDosesForDay } from '../../../engines/rhythm/medicationSchedule';
import { DayPaintRow } from '../../dashboard/medForm/WeekdayFastingControls';
import { draftDoseTime24, MAX_DOSES, parseStock } from './medDraft';
import { FastingPolicyPicker, type FastingPreview } from './FastingPolicyPicker';
import { FormSection } from './FormSection';
import { RefillAlertPicker } from './RefillAlertPicker';
import { StockStepper } from './StockStepper';
import type { MedDraftForm } from './useMedDraft';

interface MedFormSmartProps {
  form: MedDraftForm;
}

function getFastingPreview(form: MedDraftForm, times24: string[]): FastingPreview | null {
  if (!form.fastingContext.isFastingToday || form.draft.fastingPolicy === 'unchanged') return null;
  const { draft, fastingContext } = form;
  const schedule = resolveMedicationDosesForDay({
    id: form.med?.id ?? '',
    name: draft.name,
    doseNote: draft.doseNote,
    time24: times24[0],
    times24,
    doseAnchors: draft.doseAnchors,
    fastingPolicy: draft.fastingPolicy,
    takenDateKey: '',
    calendarEventId: '',
  }, fastingContext);
  const shifted = schedule.doses.find((dose) => dose.wasShifted);
  if (shifted) {
    return {
      from: formatTime24To12h(draftDoseTime24(shifted.originalTime24, draft.doseAnchors, form.anchorCtx)),
      to: formatTime24To12h(shifted.effectiveTime24),
      reason: shifted.shiftTarget === 'before-fajr' ? 'السحور' : 'الإفطار',
    };
  }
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
    <div dir="rtl" className="min-w-0 space-y-3 px-3 [letter-spacing:0] lg:col-start-2 lg:px-0 lg:pb-4">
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
        />
      </FormSection>
      <FormSection title="المخزون" summary={stock < 0 ? 'غير متتبع' : <><bdi dir="ltr" className="tabular-nums">{stock}</bdi> جرعة</>}>
        <StockStepper
          value={stock}
          packSize={draft.packSize}
          stripSize={draft.stripSize}
          onChangePackSize={(size) => form.changeField('packSize', size)}
          onChangeStripSize={(size) => form.changeField('stripSize', size)}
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
          <p className="text-[13px] leading-relaxed text-[var(--text-muted)]" aria-live="polite">
            {hasSourcedEnd ? 'نهاية العلاج' : 'نهاية العلاج المتوقعة'} <bdi dir="ltr" className="tabular-nums"><time dateTime={courseEnd}>{courseEnd}</time></bdi>
          </p>
        )}
      </FormSection>
      <FormSection
        title="الفاصل الآمن"
        summary={draft.minimumDoseIntervalMinutes ? <><bdi dir="ltr" className="tabular-nums">{draft.minimumDoseIntervalMinutes}</bdi> د</> : 'غير محدد'}
      >
        <label className="flex flex-col gap-1.5 text-xs text-zinc-400 [html.theme-sun_&]:text-zinc-600">
          <span>أقل فاصل بين الجرعات حسب الوصفة (بالدقائق)</span>
          <input
            type="number"
            inputMode="numeric"
            min={5}
            max={2880}
            step={5}
            value={draft.minimumDoseIntervalMinutes ?? ''}
            onChange={(e) => form.changeField('minimumDoseIntervalMinutes', e.target.value)}
            placeholder="اختياري — يُترك فارغاً إذا لم يُحدد"
            className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-[#7FFFD4] focus:outline-none [html.theme-sun_&]:border-black/15 [html.theme-sun_&]:bg-[#FFFFFF] [html.theme-sun_&]:text-zinc-900 [html.theme-sun_&]:focus:border-[#0A7A61]"
          />
        </label>
      </FormSection>
    </div>
  );
}
