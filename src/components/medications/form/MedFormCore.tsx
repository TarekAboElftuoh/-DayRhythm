import { GlassInput } from '../../ui/GlassInput';
import { ConflictPill } from './ConflictPill';
import { FoodField } from './DoseNoteFields';
import { DoseStrip } from './DoseStrip';
import { DoseEditor, DoseTimeButtons, PrayerChoices } from './DoseTimes';
import { FormSection } from './FormSection';
import { MedDetails } from './MedDetails';
import { getMedGeminiPrompt } from './MedFormFooter';
import { PresetPicker } from './PresetPicker';
import type { DoseSchedule } from './useDoseSchedule';
import type { MedDraftForm } from './useMedDraft';

/** Name, then a schedule preset, then the day it makes. Everything optional stays folded. */
export function MedFormCore({ form, schedule, focusStock, onOpenAssistantWithPrompt }: {
  form: MedDraftForm;
  schedule: DoseSchedule;
  focusStock?: boolean;
  onOpenAssistantWithPrompt: (prompt: string) => void;
}) {
  const { name, doseNote, times24, doseAnchors } = form.draft;
  const { preset, picking, selected } = schedule;
  const ready = preset !== null && !picking;
  const editing = selected !== null && selected < times24.length ? selected : null;
  return (
    <div className="grid gap-4">
      <GlassInput dir={name ? 'auto' : 'rtl'} aria-label="اسم الدواء" required maxLength={80} placeholder="اسم الدواء"
        value={name} onValueChange={(next) => form.changeField('name', next)} />
      <PresetPicker schedule={schedule} />
      {/* Editing stock must work for a medicine that has no time yet. */}
      <FormSection show={ready || form.mode === 'edit'}>
        <div className="grid gap-4">
          <FormSection show={ready}>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13px] font-bold text-ink">يومك مع الدواء</h3>
                  {times24.length > 0 && (
                    <span className="text-[13px] leading-5 text-[var(--text-muted)]">
                      {editing !== null && !schedule.isLinked(editing) ? 'اسحب النقطة أو اضبطها' : 'اضغط موعداً لتعديله'}
                    </span>
                  )}
                </div>
                {preset === 'prayers' && (
                  <PrayerChoices id="med-preset" edge={schedule.prayerEdge} onToggle={schedule.togglePrayer} onEdge={schedule.changePrayerEdge}
                    chosen={times24.flatMap((key) => doseAnchors[key]?.ref ?? [])} />
                )}
                <DoseStrip form={form} schedule={schedule} />
                <div className="min-w-0">
                  <FormSection size={times24.length}><DoseTimeButtons form={form} schedule={schedule} /></FormSection>
                  <FormSection show={editing !== null} size={`${editing !== null && doseAnchors[times24[editing]]?.ref}`}>
                    {editing !== null && <div className="pt-2"><DoseEditor form={form} schedule={schedule} index={editing} /></div>}
                  </FormSection>
                  <ConflictPill className="pt-2" conflicts={schedule.conflicts} onApply={schedule.applyFix}
                    onAskGemini={() => onOpenAssistantWithPrompt(getMedGeminiPrompt(form, true))} />
                </div>
              </div>
              <FoodField value={doseNote} onChange={(next) => form.changeField('doseNote', next)} />
            </div>
          </FormSection>
          <MedDetails form={form} focusStock={focusStock} onAskGemini={() => onOpenAssistantWithPrompt(getMedGeminiPrompt(form))} />
        </div>
      </FormSection>
    </div>
  );
}
