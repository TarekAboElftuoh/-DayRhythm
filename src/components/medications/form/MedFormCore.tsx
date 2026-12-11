import { useId, useRef, useState } from 'react';
import { ConflictPill } from './ConflictPill';
import { DoseChipList } from './DoseChipList';
import { DoseDayTrack } from './DoseDayTrack';
import { DoseInstructionPicker } from './DoseInstructionPicker';
import { MedAnchorPicker, type MedAnchorMode } from './MedAnchorPicker';
import { getMedGeminiPrompt } from './MedFormFooter';
import { MAX_DOSES } from './medDraft';
import type { MedDraftForm } from './useMedDraft';

interface MedFormCoreProps {
  form: MedDraftForm;
  onOpenAssistantWithPrompt: (prompt: string) => void;
}

export function MedFormCore({ form, onOpenAssistantWithPrompt }: MedFormCoreProps) {
  const id = useId();
  const picker = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<MedAnchorMode>('fixed');
  const { name, doseNote, times24, doseAnchors } = form.draft;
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
    <div dir="rtl" className="min-w-0 space-y-4 px-3 [letter-spacing:0] lg:px-0 lg:pb-4">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-name`} className="text-base font-medium">اسم الدواء</label>
        <input
          id={`${id}-name`}
          type="text"
          dir="auto"
          required
          value={name}
          onChange={(event) => form.changeField('name', event.currentTarget.value)}
          className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-start text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--dr-aqua)] [html.theme-sun_&]:focus-visible:outline-[#0a7a61]"
        />
      </div>
      <DoseInstructionPicker
        id={`${id}-note`}
        value={doseNote}
        onChange={(note) => form.changeField('doseNote', note)}
        onSuggestAnchor={(anchor) => {
          setMode(anchor);
          picker.current?.querySelector<HTMLButtonElement>(`[data-anchor-mode="${anchor}"]`)?.focus();
        }}
      />
      <div role="group" aria-label="مواعيد الجرعات" className="space-y-3">
        <div ref={picker}>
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
        <DoseChipList
          times24={times24}
          doseAnchors={doseAnchors}
          anchorCtx={form.anchorCtx}
          onRemove={form.removeDose}
          maxDoses={MAX_DOSES}
          emptyText="سيُحفظ الوقت المحدد عند عدم إضافة جرعات"
        />
      </div>
      <ConflictPill
        conflicts={form.conflicts}
        onApply={form.applySuggestion}
        onAskGemini={() => onOpenAssistantWithPrompt(getMedGeminiPrompt(form, true))}
        className={`transition-opacity duration-150 ${form.isScrubbing ? 'opacity-55' : 'opacity-100'}`}
      />
    </div>
  );
}
