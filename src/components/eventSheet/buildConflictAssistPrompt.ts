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
  const durationPart = input.durationMinutes === 0 ? ' بلا مدة' : ` لمدة ${input.durationMinutes} دقيقة`;
  const conflictList = input.warnings.join('، ') || 'تعارض في الوقت';
  return `أريد إضافة حدث «${titleLabel}» يوم ${input.dateIso} الساعة ${pickedLabel}${durationPart}، وظهر التعارض التالي: ${conflictList}. اقترح وقتًا متاحًا يراعي الصلاة والنوم وأحداثي`;
}
