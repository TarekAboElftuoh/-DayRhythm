import { estimateCourseEnd } from '../../../engines/rhythm/medCardSelectors';
import { parseStock } from './medDraft';
import { RefillAlertPicker } from './RefillAlertPicker';
import { StockStepper } from './StockStepper';
import type { MedDraftForm } from './useMedDraft';

export function MedFormSmart({ form }: { form: MedDraftForm }) {
  const { draft } = form;
  const stock = parseStock(draft.remainingDoses);
  const courseEnd = draft.courseEndSource ? draft.courseEndDate
    : estimateCourseEnd(draft.remainingDoses, draft.times24.length, draft.daysOfWeek, form.todayIso);
  return (
    <div className="grid gap-4 rounded-2xl border border-hairline bg-well p-4">
      <StockStepper value={stock} packSize={draft.packSize} stripSize={draft.stripSize}
        onChangePackSize={size => form.changeField('packSize', size)}
        onChangeStripSize={size => form.changeField('stripSize', size)}
        onChange={doses => form.changeField('remainingDoses', doses < 0 ? '' : String(doses))} />
      {stock >= 0 && (
        <RefillAlertPicker value={draft.refillAlertDays} onChange={days => form.changeField('refillAlertDays', days)} />
      )}
      {courseEnd && <p className="text-xs text-[var(--text-muted)]">
        {draft.courseEndSource ? 'نهاية العلاج' : 'يكفي المخزون حتى'} <bdi dir="ltr"><time dateTime={courseEnd}>{courseEnd}</time></bdi>
      </p>}
    </div>
  );
}
