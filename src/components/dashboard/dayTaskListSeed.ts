import { DEFAULT_LISTS, normalizeListName } from './dayTaskModel';

export const SEED_LISTS = ['شغل', 'بيت', 'مشتريات'];

export function cleanCustomLists(names: readonly unknown[]): string[] {
  const custom = names.filter((name): name is string => typeof name === 'string')
    .map(normalizeListName)
    .filter((name) => name && !DEFAULT_LISTS.includes(name));
  return [...new Set(custom)];
}

export function seedTaskLists(custom: readonly unknown[], seeded: boolean): string[] {
  return cleanCustomLists(seeded ? custom : [...SEED_LISTS, ...custom]);
}
