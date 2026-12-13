import React, { useEffect } from 'react';
import { haptic } from '../../services/hapticBridge';
import type {
  DailyRhythmPlan, LifeProfile, MedicationActionProposal, MedicationItem, PrayerTimeItem, ScheduleBlock,
} from '../../types/dayrhythm';
import { MedFormCore } from '../medications/form/MedFormCore';
import { MedFormFooter } from '../medications/form/MedFormFooter';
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
  const base = { todayIso, prayers, plan, profile, activeBlocks };
  const form = useMedDraft(med ? { ...base, mode: 'edit', med } : { ...base, mode: 'add' });

  const save = () => {
    const payload = form.getSavePayload();
    if (!payload) return;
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
      open
      title={med ? 'تعديل علاج' : 'إضافة علاج'}
      subtitle={med && <bdi>{med.name}</bdi>}
      onClose={onClose}
      footer={(
        <MedFormFooter
          form={form}
          onCancel={onClose}
          onSave={save}
          onOpenAssistantWithPrompt={onOpenAssistantWithPrompt}
        />
      )}
    >
      <MedFormCore form={form} onOpenAssistantWithPrompt={onOpenAssistantWithPrompt} />
      <MedFormSmart focusStock={focusStock} form={form} />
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

  if (!medEditor || missing) return null;
  return <MedEditorBody key={`${medEditor.mode}:${medEditor.medId ?? ''}`} med={med} focusStock={medEditor.mode === 'edit' && medEditor.section === 'stock'} {...ctx} />;
};
