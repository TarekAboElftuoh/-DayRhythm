import type { QuietModeType } from '../types/dayrhythm';

/** Meeting durations in minutes; 0 = until turned off. */
export const MEETING_DURATIONS = [15, 30, 60, 120, 0] as const;

/** Off → open the duration picker. On (button, Gemini or another device) → end it in one tap. */
export const meetingTapAction = (quietMode: QuietModeType): 'open' | 'end' =>
  quietMode === 'normal' ? 'open' : 'end';

export const meetingDurationLabel = (mins: number): string =>
  mins === 0 ? 'مفتوح' : mins >= 60 ? `${mins / 60} س` : `${mins} د`;
