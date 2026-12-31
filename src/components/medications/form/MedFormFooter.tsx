import { formatTime24To12h } from '../../../engines/prayerEngine';
import { FormSection } from './FormSection';
import { medicationIdentityIssue } from './medDraftSession';
import { GlassButton } from '../../ui/GlassButton';
import type { MedDraftForm } from './useMedDraft';

export type MedEditorStep = 'medicine' | 'schedule';

export function getMedGeminiPrompt(form: MedDraftForm, discussConflict = false): string {
  const name = form.draft.name.trim();
  const note = form.draft.doseNote.trim();
  const pickedLabel = formatTime24To12h(form.fallbackTime24, 'ar');
  if (form.mode === 'edit') {
    return `أريد تحديد أنسب وقت لتناول «${name || form.med?.name}» — راجع تقويمي والذاكرة، وابحث في المصادر العلمية إذا لم تجد التوقيت مسجلاً، ثم اقترح الوقت الأنسب قبل تثبيته`;
  }
  if (discussConflict && form.warnings.length) {
    return `أريد إضافة «${name || 'علاج جديد'}»${note ? ` (${note})` : ''} الساعة ${pickedLabel}، لكن النظام أبلغني بوجود تعارض: ${form.warnings.join('، ')}. اقترح وقتاً يناسب الصلاة والنوم والصيام وجدول التقويم بناءً على مصادر علمية وسجّل الموعد بعد موافقتي`;
  }
  return `هل الساعة ${pickedLabel} مناسبة لتناول «${name || 'علاج أو مكمل جديد'}»${note ? ` (${note})` : ''}؟ راجع توافقه مع الصلوات والنوم والصيام وجدولي في التقويم وأخبرني علمياً قبل تثبيته`;
}

export function MedFormFooter({ form, step, selectStep, onSave, editable, onOpenAssistantWithPrompt }: {
  form: MedDraftForm;
  step: MedEditorStep;
  selectStep: (step: MedEditorStep) => void;
  editable: boolean;
  onSave: () => void;
  onOpenAssistantWithPrompt: (prompt: string) => void;
}) {
  const isFinal = step === 'schedule' || form.mode === 'edit';
  const issue = step === 'medicine' && !isFinal ? medicationIdentityIssue(form.draft) : form.issue;
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <div className="min-w-0 flex-1 basis-28">
      <FormSection show={!!issue || !editable} view={issue}><p role="status" className={`py-1 dr-phone-meta text-xs ${form.draft.name.trim() || !editable ? 'text-[var(--dr-warning-ink)]' : 'text-[var(--text-muted)]'}`}>
        {editable ? issue.split(/(\d+)/).map((part, i) => i % 2 ? <bdi key={i} dir="ltr">{part}</bdi> : part) : 'التعديل غير متاح'}
      </p></FormSection>
      </div>
      <div className="ms-auto flex items-center gap-2">
        <GlassButton size="sm" onClick={() => onOpenAssistantWithPrompt(getMedGeminiPrompt(form))}>
          اسأل <bdi dir="ltr">Gemini</bdi>
        </GlassButton>
        {step !== 'medicine' && <GlassButton size="sm" onClick={() => selectStep('medicine')}>السابق</GlassButton>}
        <GlassButton variant="primary" disabled={!!issue || !editable}
          onClick={isFinal ? onSave : () => selectStep('schedule')}>
          {isFinal ? 'حفظ' : 'التالي'}
        </GlassButton>
      </div>
    </div>
  );
}
