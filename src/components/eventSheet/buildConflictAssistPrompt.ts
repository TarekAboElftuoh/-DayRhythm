import { formatTime24To12h } from '../../engines/prayerEngine';

export interface ConflictAssistPromptInput {
  title: string;
  dateIso: string;
  startTime24: string;
  durationMinutes: number;
  warnings: string[];
}

/** Builds the Arabic Gemini reschedule prompt when an event creation hits a conflict. */
export function buildConflictAssistPrompt(input: ConflictAssistPromptInput): string {
  const titleLabel = input.title.trim() || 'حدث جديد';
  const pickedLabel = formatTime24To12h(input.startTime24, 'ar');
  const durationPart = input.durationMinutes === 0 ? ' بدون مدة' : ` لمدة ${input.durationMinutes} دقيقة`;
  const conflictList = input.warnings.join('، ');
  return `عاوز أضيف حدث «${titleLabel}» يوم ${input.dateIso} الساعة ${pickedLabel}${durationPart}، بس النظام نبّهني إن فيه تعارض: ${conflictList}. اقترح عليّ أنسب وقت فاضي بدون تضارب مع الصلاة والنوم وأحداثي.`;
}
