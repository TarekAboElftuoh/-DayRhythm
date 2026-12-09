import { useId } from 'react';
import { AnchorChips } from './AnchorChips';
import { ConflictPill } from './ConflictPill';
import { DoseChipList } from './DoseChipList';
import { DoseDayTrack } from './DoseDayTrack';
import { getMedGeminiPrompt } from './MedFormFooter';
import { NoteChips } from './NoteChips';
import { MAX_DOSES } from './medDraft';
import type { MedDraftForm } from './useMedDraft';

interface MedFormCoreProps {
  form: MedDraftForm;
  onOpenAssistantWithPrompt: (prompt: string) => void;
}

export function MedFormCore({ form, onOpenAssistantWithPrompt }: MedFormCoreProps) {
  const id = useId();
  const { name, doseNote, times24 } = form.draft;

  return (
    <div dir="rtl" className="min-w-0 space-y-4 px-3 [letter-spacing:0] lg:px-0">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-name`} className="text-base font-medium">اسم الدواء</label>
        <input
          id={`${id}-name`}
          type="text"
          dir="auto"
          required
          value={name}
          onChange={(event) => form.changeField('name', event.currentTarget.value)}
          className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-start text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7FFFD4] [html.theme-sun_&]:focus-visible:outline-[#0a7a61]"
        />
      </div>
      <NoteChips
        id={`${id}-note`}
        value={doseNote}
        onChange={(note) => form.changeField('doseNote', note)}
        className="[html.theme-sun_&]:[&_label]:text-zinc-700 [html.theme-sun_&]:[&_button]:border-black/15 [html.theme-sun_&]:[&_button]:text-zinc-800"
      />
      <div role="group" aria-label="مواعيد الجرعات" className="space-y-3">
        <AnchorChips
          prayers={form.prayers}
          selectedTimes24={times24}
          locked={form.locked}
          onSelectAnchor={(time) => times24.includes(time) ? form.removeDose(time) : form.addDose(time)}
        />
        <DoseDayTrack
          valueMin={form.pickerMin}
          onChangeMin={form.changePickerMin}
          existingTimes24={times24}
          locked={form.locked}
          onAddDose={form.addDose}
          maxDoses={MAX_DOSES}
        />
        <DoseChipList
          times24={times24}
          onRemove={form.removeDose}
          maxDoses={MAX_DOSES}
          emptyText="سيُحفظ الوقت المحدد عند عدم إضافة جرعات"
        />
      </div>
      <ConflictPill
        conflicts={form.conflicts}
        onApply={form.applySuggestion}
        onAskGemini={() => onOpenAssistantWithPrompt(getMedGeminiPrompt(form, true))}
      />
    </div>
  );
}
