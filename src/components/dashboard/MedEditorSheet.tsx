import React, { useEffect, useState } from 'react';
import { AnimatePresence, useIsPresent } from 'framer-motion';
import { CalendarClock, Pill } from 'lucide-react';
import type { MedAnchorMode } from '../medications/form/MedAnchorPicker';
import { TITLE_ICON } from '../ui/choiceStyles';
import { SEGMENT_TRACK, SegmentButton } from '../ui/SegmentButton';
import { haptic } from '../../services/hapticBridge';
import type {
  DailyRhythmPlan, LifeProfile, MedicationActionProposal, MedicationItem, PrayerTimeItem, ScheduleBlock,
} from '../../types/dayrhythm';
import { MedFormCore, MedIdentity } from '../medications/form/MedFormCore';
import { MedFormFooter, type MedEditorStep } from '../medications/form/MedFormFooter';
import { MedFormSmart } from '../medications/form/MedFormSmart';
import { MedSheetShell } from '../medications/form/MedSheetShell';
import type { MedAddInput } from '../medications/form/medDraft';
import { useMedDraft } from '../medications/form/useMedDraft';
import type { MedEditorState } from './useMedicationFormState';

interface MedEditorContext {
  todayIso: string;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  activeBlocks: ScheduleBlock[];
  onAddMedication: (input: MedAddInput) => void;
  onUpdateMedication?: (proposal: MedicationActionProposal) => void;
  onOpenAssistantWithPrompt: (prompt: string) => void;
  showToast?: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  onClose: () => void;
}

const MedEditorBody: React.FC<MedEditorContext & { med?: MedicationItem; focusStock?: boolean }> = ({
  med, focusStock, todayIso, prayers, plan, profile, activeBlocks,
  onAddMedication, onUpdateMedication, onOpenAssistantWithPrompt, showToast, onClose,
}) => {
  const present = useIsPresent();
  const [step, selectStep] = useState<MedEditorStep>('medicine');
  const [mode, setMode] = useState<MedAnchorMode>('fixed');
  const base = { todayIso, prayers, plan, profile, activeBlocks };
  const form = useMedDraft(med ? { ...base, mode: 'edit', med } : { ...base, mode: 'add' });

  const save = () => {
    const payload = form.getSavePayload();
    if (!payload || (payload.mode === 'edit' && !onUpdateMedication)) return;
    if (payload.mode === 'add') {
      onAddMedication(payload.input); // handleAddMedication already toasts
    } else {
      onUpdateMedication?.(payload.proposal);
      showToast?.(`تم حفظ تعديلات «${payload.proposal.name ?? ''}»`, 'success');
    }
    haptic('tick');
    onClose();
  };

  return (
    <MedSheetShell
      open={present}
      icon={<Pill className={TITLE_ICON} strokeWidth={1.75} aria-hidden="true" />}
      title={med ? 'تعديل علاج' : 'إضافة علاج'}
      subtitle={med && <bdi>{med.name}</bdi>}
      pageKey={step}
      navigation={(
        <nav aria-label="خطوات إعداد العلاج" className={SEGMENT_TRACK}>
          {([
            ['medicine', 'الدواء والمخزون', Pill], ['schedule', 'الجدول', CalendarClock],
          ] as const).map(([key, label, Icon]) => (
            <SegmentButton key={key} active={step === key} layoutId="med-step-pill"
              aria-current={step === key ? 'step' : undefined} onClick={() => selectStep(key)}>
              <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />{label}
            </SegmentButton>
          ))}
        </nav>
      )}
      onClose={onClose}
      footer={(
        <MedFormFooter
          form={form}
          step={step}
          selectStep={selectStep}
          editable={!med || !!onUpdateMedication}
          onSave={save}
          onOpenAssistantWithPrompt={onOpenAssistantWithPrompt}
        />
      )}
    >
      {step === 'medicine' && (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <MedIdentity form={form} onSuggestAnchor={anchor => { setMode(anchor); selectStep('schedule'); }} />
          <MedFormSmart form={form} focusStock={focusStock} />
        </div>
      )}
      {step === 'schedule' && <MedFormCore form={form} mode={mode} setMode={setMode} onOpenAssistantWithPrompt={onOpenAssistantWithPrompt} />}
    </MedSheetShell>
  );
};

/** Unified add/edit sheet. Mounted only while `medEditor` is set, so the draft is fresh on every open. */
export const MedEditorSheet: React.FC<MedEditorContext & {
  medEditor: MedEditorState | null;
  medications: MedicationItem[];
}> = ({ medEditor, medications, ...ctx }) => {
  const med = medEditor?.mode === 'edit' ? medications.find((m) => m.id === medEditor.medId) : undefined;
  const missing = medEditor?.mode === 'edit' && !med;
  const { onClose } = ctx;

  useEffect(() => {
    if (missing) onClose();
  }, [missing, onClose]);

  return (
    <AnimatePresence>
      {medEditor && !missing && (
        <MedEditorBody key={`${medEditor.mode}:${medEditor.medId ?? ''}`} med={med}
          focusStock={medEditor.mode === 'edit' && medEditor.section === 'stock'} {...ctx} />
      )}
    </AnimatePresence>
  );
};
