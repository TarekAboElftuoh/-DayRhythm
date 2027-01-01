import { Fragment } from 'react';
import { formatMinutes12h, formatTime24To12h } from '../../../engines/prayerEngine';
import { GlassButton } from '../../ui/GlassButton';
import { TimeText } from '../../ui/TimeText';
import { FormSection } from './FormSection';
import { draftDoseTime24 } from './medDraft';
import { byMinute, type DoseSchedule } from './useDoseSchedule';
import type { MedDraftForm } from './useMedDraft';

export function getMedGeminiPrompt(form: MedDraftForm, discussConflict = false): string {
  const { times24, doseAnchors } = form.draft;
  const name = form.draft.name.trim();
  const note = form.draft.doseNote.trim();
  const noted = note ? ` (${note})` : '';
  if (form.mode === 'edit') {
    return `أريد تحديد أنسب وقت لتناول «${name || form.med?.name}» — راجع تقويمي والذاكرة، وابحث في المصادر العلمية إذا لم تجد التوقيت مسجلاً، ثم اقترح الوقت الأنسب قبل تثبيته`;
  }
  const times = times24.map((key) => formatTime24To12h(draftDoseTime24(key, doseAnchors, form.anchorCtx), 'ar')).join(' و');
  if (discussConflict && form.warnings.length) {
    return `أريد إضافة «${name || 'علاج جديد'}»${noted} الساعة ${times}، لكن النظام أبلغني بوجود تعارض: ${form.warnings.join('، ')}. اقترح وقتاً يناسب الصلاة والنوم والصيام وجدول التقويم بناءً على مصادر علمية وسجّل الموعد بعد موافقتي`;
  }
  const subject = `«${name || 'علاج أو مكمل جديد'}»${noted}`;
  return `${times ? `هل الساعة ${times} مناسبة لتناول ${subject}؟` : `ما أنسب وقت لتناول ${subject}؟`} راجع توافقه مع الصلوات والنوم والصيام وجدولي في التقويم وأخبرني علمياً قبل تثبيته`;
}

function footerIssue(form: MedDraftForm, schedule: DoseSchedule): string {
  const { name, times24 } = form.draft;
  if (!name.trim() || times24.length || form.allowUntimed) return form.issue;
  return schedule.preset === 'prayers' ? 'اختر صلاة واحدة على الأقل' : 'اختر كيف تأخذه';
}

/** What is missing, or the times about to be saved. Asks before unsaved edits are dropped. */
export function MedFormFooter({ form, schedule, onSave, editable, confirmDiscard, onKeep, onDiscard }: {
  form: MedDraftForm;
  schedule: DoseSchedule;
  editable: boolean;
  onSave: () => void;
  confirmDiscard: boolean;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  const issue = footerIssue(form, schedule);
  const order = byMinute(schedule, form.draft.times24);
  const shown = order.slice(0, order.length > 3 ? 1 : 3);
  if (confirmDiscard) {
    return (
      <div role="alertdialog" aria-label="تجاهل التغييرات غير المحفوظة؟" className="flex flex-wrap items-center justify-end gap-2">
        <p className="me-auto text-[13px] font-bold text-ink">تجاهل ما أدخلته؟</p>
        <GlassButton size="sm" autoFocus onClick={onKeep}>متابعة</GlassButton>
        <GlassButton size="sm" variant="danger" onClick={onDiscard}>تجاهل</GlassButton>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <FormSection view={!editable ? 'locked' : issue || 'times'}>
          <p role="status" className={`py-1 text-[13px] leading-5 ${(form.draft.name.trim() && issue) || !editable ? 'text-[var(--dr-warning-ink)]' : 'text-[var(--text-muted)]'}`}>
            {!editable ? 'التعديل غير متاح'
              : issue ? issue.split(/(\d+)/).map((part, i) => (i % 2 ? <bdi key={i} dir="ltr">{part}</bdi> : part))
                : !order.length ? 'بلا موعد محدد'
                  : <>{order.length > 3 && <><bdi dir="ltr">{order.length}</bdi> جرعات · أولها </>}
                    {shown.map((i, n) => <Fragment key={i}>{n > 0 && ' · '}<TimeText value={formatMinutes12h(schedule.minuteAt(i))} /></Fragment>)}</>}
          </p>
        </FormSection>
      </div>
      <GlassButton variant="primary" disabled={!!issue || !editable} onClick={onSave}>حفظ</GlassButton>
    </div>
  );
}
