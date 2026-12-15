import { FormSection } from './FormSection';
import { useId } from 'react';
import { NumberScrub } from '../../ui/scrub/NumberScrub';
import { GlassButton } from '../../ui/GlassButton';
import { DayPaintRow } from '../../dashboard/medForm/WeekdayFastingControls';
import { FastingPolicyPicker } from './FastingPolicyPicker';
import { ConflictPill } from './ConflictPill';
import { DoseChipList } from './DoseChipList';
import { DoseDayTrack } from './DoseDayTrack';
import { DoseInstructionPicker } from './DoseInstructionPicker';
import { MedAnchorPicker, type MedAnchorMode } from './MedAnchorPicker';
import { getMedGeminiPrompt } from './MedFormFooter';
import { MAX_DOSES } from './medDraft';
import type { MedDraftForm } from './useMedDraft';

export function MedIdentity({ form, onSuggestAnchor }: {
  form: MedDraftForm;
  onSuggestAnchor: (mode: 'sleep' | 'wake') => void;
}) {
  const id = useId();
  const { name, doseNote } = form.draft;
  return (
    <div className="grid gap-3">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">اسم الدواء</label>
        <input
          id={`${id}-name`}
          type="text"
          dir="auto"
          required
          maxLength={80}
          placeholder="اسم الدواء على العبوة"
          value={name}
          onChange={(event) => form.changeField('name', event.currentTarget.value)}
          className="min-h-[44px] rounded-xl border border-hairline sun:border-[var(--dr-control-boundary)] bg-[var(--bg-surface)] px-3 text-start text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--dr-aqua)]"
        />
      </div>
      <DoseInstructionPicker
        id={`${id}-note`}
        value={doseNote}
        onChange={(note) => form.changeField('doseNote', note)}
        onSuggestAnchor={onSuggestAnchor}
      />
    </div>
  );
}

export function MedFormCore({ form, mode, setMode, onOpenAssistantWithPrompt }: {
  form: MedDraftForm;
  mode: MedAnchorMode;
  setMode: (mode: MedAnchorMode) => void;
  onOpenAssistantWithPrompt: (prompt: string) => void;
}) {
  const { times24, doseAnchors, daysOfWeek } = form.draft;
  const track = (
    <DoseDayTrack
      valueMin={form.pickerMin}
      onChangeMin={form.changePickerMin}
      existingTimes24={times24}
      locked={form.locked}
      onAddDose={form.addDose}
      maxDoses={MAX_DOSES}
      wakeMin={form.wakeMin}
      bedtimeMin={form.bedtimeMin}
    />
  );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <div className="min-w-0">
        <div role="group" aria-label="مواعيد الجرعات" className="space-y-3">
          <div className="min-w-0">
            {form.anchorCtx ? (
              <MedAnchorPicker
                anchorCtx={form.anchorCtx}
                prayerPreBuffer={form.prayerPreBuffer}
                mode={mode}
                onModeChange={setMode}
                existingTimes24={times24}
                onAddAnchoredDose={form.addDose}
                maxDoses={MAX_DOSES}
                fixedContent={track}
              />
            ) : track}
          </div>
          <FormSection view={times24.length ? 'doses' : 'empty'} size={times24.length}>
          <DoseChipList
            times24={times24}
            doseAnchors={doseAnchors}
            anchorCtx={form.anchorCtx}
            onRemove={form.removeDose}
            maxDoses={MAX_DOSES}
            emptyText={form.allowUntimed ? 'بلا موعد محدد' : 'اختر وقت الجرعة ثم اضغط على أضف'}
          />
          </FormSection>
        </div>
        <ConflictPill
          className="pt-3"
          conflicts={form.conflicts}
          onApply={form.applySuggestion}
          onAskGemini={() => onOpenAssistantWithPrompt(getMedGeminiPrompt(form, true))}
        />
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium">أقل فاصل حسب الوصفة</span>
          <div className="min-w-0">
          <NumberScrub min={0} max={2880} step={5} value={Number(form.draft.minimumDoseIntervalMinutes) || 0}
            label="الفاصل بين الجرعات" unit="دقيقة" onChange={n => form.changeField('minimumDoseIntervalMinutes', n ? String(n) : '')} />
          <FormSection show={!form.draft.minimumDoseIntervalMinutes}><span className="block pt-2 text-xs text-[var(--text-muted)]">بلا فاصل محدد</span></FormSection>
          </div>
        </div>
      </div>
      <div className="grid min-w-0 gap-4">
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">أيام التكرار</h3>
            <GlassButton size="sm" aria-pressed={!daysOfWeek.length} variant={!daysOfWeek.length ? 'pill-active' : 'pill'}
              onClick={() => form.changeField('daysOfWeek', [])}>كل يوم</GlassButton>
          </div>
          <DayPaintRow days={daysOfWeek} setDays={next => form.updateDraft(previous => ({
            ...previous, daysOfWeek: typeof next === 'function' ? next(previous.daysOfWeek) : next,
          }))} />
        </div>
        <FastingPolicyPicker form={form} />
      </div>
    </div>
  );
}
