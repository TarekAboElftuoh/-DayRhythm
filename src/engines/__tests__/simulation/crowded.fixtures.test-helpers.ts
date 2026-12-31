import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import type { MedicationItem, ScheduleBlock } from '../../../types/dayrhythm';

export const HABITS = Array.from({ length: 10 }, (_, i) => sanitizeDynamicHabit({
  id: `h${i}`, title: `عادة ${i}`, status: i === 9 ? 'planned' : 'active', durationMin: 10 + i * 5, completedDates: [],
  anchor: (['after-fajr', 'duha', 'after-dhuhr', 'after-asr', 'after-maghrib', 'after-isha'] as const)[i % 6],
}));

export const MEDS = Array.from({ length: 6 }, (_, i) => ({
  id: `med${i}`, name: `med ${i}`, time24: `${String(7 + i * 3).padStart(2, '0')}:00`,
  times24: [`${String(7 + i * 3).padStart(2, '0')}:00`], daysOfWeek: [], remainingDoses: 10, takenDates: [],
})) as unknown as MedicationItem[];

export const EVENTS = [600, 630, 960].map((startMin, i) => ({
  id: `gcal_${i}`, categoryAr: `موعد ${i}`, emojiPair: '📅', startMin, durationMin: 45, source: 'google_calendar',
})) as ScheduleBlock[];
