import { useAutoEmoji } from '../../../hooks/useAutoEmoji';

/** Auto emoji for a new habit; '' while there is no title or the title already starts with one. */
export function useHabitEmoji(title: string, open: boolean, isEditing: boolean): string {
  return useAutoEmoji(title, { active: open && !isEditing }).emoji;
}
