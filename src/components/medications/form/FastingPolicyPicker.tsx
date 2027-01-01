import { FormSection } from './FormSection';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { resolveMedicationDosesForDay } from '../../../engines/rhythm/medicationSchedule';
import type { MedicationFastingPolicy } from '../../../types/dayrhythm';
import { GlassButton } from '../../ui/GlassButton';
import { draftDoseTime24 } from './medDraft';
import type { MedDraftForm } from './useMedDraft';
import { TimeText } from '../../ui/TimeText';

const options: ReadonlyArray<[MedicationFastingPolicy, string]> = [
  ['auto-nearest', 'تلقائي'], ['before-fajr', 'قبل الفجر'], ['after-maghrib', 'بعد المغرب'],
  ['skip', 'تخطّي الجرعة'], ['unchanged', 'نفس الموعد'],
];

export const FASTING_LABEL = Object.fromEntries(options) as Record<MedicationFastingPolicy, string>;

export function FastingPolicyPicker({ form }: { form: MedDraftForm }) {
  const { draft, fastingContext } = form;
  const schedule = resolveMedicationDosesForDay({
    id: '', name: draft.name, doseNote: draft.doseNote, takenDateKey: '', calendarEventId: '',
    time24: draft.times24[0] ?? '', times24: draft.times24,
    doseAnchors: draft.doseAnchors, fastingPolicy: draft.fastingPolicy,
  }, { ...fastingContext, isFastingToday: true });

  return (
    <section aria-label="أيام الصيام" className="grid gap-3 rounded-xl border border-hairline bg-well p-3">
      <h3 className="text-[13px] font-bold text-ink">أيام الصيام</h3>
      <div className="min-w-0">
      <div role="group" aria-label="سياسة الصيام" className="flex flex-wrap gap-2">
        {options.map(([policy, label]) => (
          <GlassButton key={policy} size="sm" variant={draft.fastingPolicy === policy ? 'pill-active' : 'pill'}
            aria-pressed={draft.fastingPolicy === policy} onClick={() => form.changeField('fastingPolicy', policy)}>
            {label}
          </GlassButton>
        ))}
      </div>
      <FormSection show={draft.times24.length > 0} view={draft.fastingPolicy} size={draft.times24.length}>
        <div aria-live="polite" className="mt-3 grid gap-2 border-t border-hairline pt-3 dr-phone-meta text-xs">
          <h4 className="font-medium text-[var(--text-muted)]">معاينة يوم صيام بمواقيت اليوم</h4>
          {draft.times24.map(key => {
            const dose = schedule.doses.find(d => d.originalTime24 === key);
            const time = draftDoseTime24(key, draft.doseAnchors, form.anchorCtx);
            return (
              <div key={key} className="flex flex-wrap items-center justify-between gap-2">
                <TimeText className="font-mono-tabular" value={formatTime24To12h(time, 'ar')} />
                <span>{dose?.wasShifted ? <>
                  {dose.shiftTarget === 'before-fajr' ? 'السحور' : 'الإفطار'} · <TimeText value={formatTime24To12h(dose.effectiveTime24, 'ar')} />
                </> : dose ? 'نفس الموعد' : 'متخطاة'}</span>
              </div>
            );
          })}
        </div>
      </FormSection>
      </div>
    </section>
  );
}
