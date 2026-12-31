import { useEffect, useRef } from 'react';
import { FormSection } from './FormSection';
import { estimateCourseEnd } from '../../../engines/rhythm/medCardSelectors';
import { parseStock } from './medDraft';
import { RefillAlertPicker } from './RefillAlertPicker';
import { StockStepper } from './StockStepper';
import type { MedDraftForm } from './useMedDraft';

export function MedFormSmart({ form, focusStock }: { form: MedDraftForm; focusStock?: boolean }) {
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusStock) return;
    const frame = requestAnimationFrame(() => {
      // Land on the count, not the switch: a stray Enter there would stop tracking.
      const target = region.current?.querySelector<HTMLButtonElement>('button[aria-label^="الرصيد المتبقي"]')
        ?? region.current?.querySelector<HTMLButtonElement>('[role="switch"]');
      target?.focus({ preventScroll: true });
      region.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusStock]);
  const { draft } = form;
  const stock = parseStock(draft.remainingDoses);
  const courseEnd = draft.courseEndSource ? draft.courseEndDate
    : estimateCourseEnd(draft.remainingDoses, draft.times24.length, draft.daysOfWeek, form.todayIso);
  return (
    <div ref={region} className="min-w-0 rounded-xl border border-hairline bg-well px-3 py-1 has-[[aria-checked=true]]:pb-3">
      <StockStepper value={stock} packSize={draft.packSize} stripSize={draft.stripSize}
        onChangePackSize={size => form.changeField('packSize', size)}
        onChangeStripSize={size => form.changeField('stripSize', size)}
        onChange={doses => form.changeField('remainingDoses', doses < 0 ? '' : String(doses))} />
      <FormSection show={stock >= 0}>
        <div className="pt-2">
        <RefillAlertPicker value={draft.refillAlertDays} onChange={days => form.changeField('refillAlertDays', days)} />
        </div>
      </FormSection>
      <FormSection show={!!courseEnd}><p className="pt-2 dr-phone-meta text-xs text-[var(--text-muted)]">
        {draft.courseEndSource ? 'نهاية العلاج' : 'يكفي المخزون حتى'} <bdi dir="ltr"><time dateTime={courseEnd}>{courseEnd}</time></bdi>
      </p></FormSection>
    </div>
  );
}
