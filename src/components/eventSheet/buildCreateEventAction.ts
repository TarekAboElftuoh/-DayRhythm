import type { CalendarActionProposal } from '../../types/dayrhythm';
import { resolveCreatedEventDescription } from '../../utils/eventDefaultDescription';

export interface CreateEventActionInput {
  title: string;
  dateIso: string;
  startTime24: string;
  durationMinutes: number;
  description?: string;
  allowOverlap?: boolean;
  calendarId?: string;
}

/**
 * Builds a Google Calendar create action.
 * Preserves durationMinutes=0, script-matched default descriptions, and omits allowOverlap unless true.
 */
export function buildCreateEventAction(input: CreateEventActionInput): CalendarActionProposal | null {
  const title = input.title.trim();
  if (!title) return null;
  const durationMinutes = Math.max(0, Math.round(input.durationMinutes));
  return {
    operation: 'create',
    calendarId: input.calendarId ?? 'primary',
    title,
    dateIso: input.dateIso,
    startTime24: input.startTime24,
    durationMinutes,
    description: resolveCreatedEventDescription(title, input.description),
    ...(input.allowOverlap ? { allowOverlap: true } : {}),
  };
}
