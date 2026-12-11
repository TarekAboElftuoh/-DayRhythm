import { formatTime24To12h } from '../../../engines/prayerEngine';
import { GlassButton } from '../../ui/GlassButton';
import type { MedDraftForm } from './useMedDraft';

interface MedFormFooterProps {
  form: MedDraftForm;
  isSaving?: boolean;
  onCancel: () => void;
  onSave: () => void;
  onOpenAssistantWithPrompt: (prompt: string) => void;
}

export function getMedGeminiPrompt(form: MedDraftForm, discussConflict = false): string {
  const name = form.draft.name.trim();
  const note = form.draft.doseNote.trim();
  const pickedLabel = formatTime24To12h(form.fallbackTime24, 'ar');
  if (form.mode === 'edit') {
    return `عاوز أحدد أنسب ميعاد علمي لـ «${name || form.med?.name}» — راجع تقويمي والذاكرة ولو مش متسجل ابحث علمياً واقترح عليّ التوقيت الأفضل قبل التثبيت`;
  }
  if (discussConflict && form.warnings.length) {
    return `عاوز أضيف «${name || 'علاج جديد'}»${note ? ` (${note})` : ''} الساعة ${pickedLabel}، بس النظام نبّهني إن فيه تعارض: ${form.warnings.join('، ')}. ناقشني واقترح أنسب ميعاد علمي متوافق مع الصلاة والنوم والصيام والتقويم، ولما أوافق احجزه في التقويم.`;
  }
  return `هل ميعاد الساعة ${pickedLabel} مناسب لـ «${name || 'علاج أو مكمل جديد'}»${note ? ` (${note})` : ''}؟ راجع توافقه مع الصلوات والنوم والصيام وجدولي في التقويم وأخبرني علمياً قبل تثبيته.`;
}

export function MedFormFooter({
  form, isSaving = false, onCancel, onSave, onOpenAssistantWithPrompt,
}: MedFormFooterProps) {
  const { lockedConflict } = form;
  return (
    <div dir="rtl" className="grid grid-cols-[auto_auto_minmax(44px,1fr)] items-center gap-2 px-3 [letter-spacing:0] lg:px-0">
      <GlassButton
        variant="ghost"
        disabled={isSaving}
        onClick={() => onOpenAssistantWithPrompt(getMedGeminiPrompt(form))}
        className="min-w-[44px] whitespace-nowrap px-2!"
      >
        اسأل <bdi dir="ltr">Gemini</bdi>
      </GlassButton>
      <GlassButton disabled={isSaving} onClick={onCancel} className="min-w-[44px] px-3! [html.theme-sun_&]:text-[var(--text-primary)]">
        إلغاء
      </GlassButton>
      <div className="min-w-0">
        {lockedConflict ? (
          <div
            role="alert"
            className="flex min-h-[44px] flex-wrap items-center justify-center gap-x-2 rounded-xl border border-rose-400/40 px-2 py-1 text-[13px] leading-relaxed text-rose-200 [html.theme-sun_&]:text-rose-800"
          >
            <bdi dir="ltr" className="tabular-nums">{formatTime24To12h(lockedConflict.time24)}</bdi>
            <span className="min-w-0 break-words">محجوز: {lockedConflict.anchorLabel}</span>
          </div>
        ) : (
          <GlassButton
            variant="primary"
            disabled={!form.canSave || isSaving}
            onClick={onSave}
            className="w-full min-w-[44px] bg-none! bg-[var(--dr-aqua)]! shadow-none! before:content-none! [html.theme-sun_&]:bg-[#0a7a61]! [html.theme-sun_&]:text-white!"
          >
            {isSaving ? 'جارٍ الحفظ' : 'حفظ'}
          </GlassButton>
        )}
      </div>
    </div>
  );
}
