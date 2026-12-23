import { cleanCustomLists } from '../../utils/dayTaskLists';

export { cleanCustomLists };

export const SEED_LISTS = ['شغل', 'بيت', 'مشتريات'];

export function seedTaskLists(custom: readonly unknown[], seeded: boolean): string[] {
  return cleanCustomLists(seeded ? custom : [...SEED_LISTS, ...custom]);
}
