/**
 * Memory v2 conflict & near-duplicate detector.
 * Live DayRhythm settings always win; near-duplicates offer replace instead of creating a second row.
 */
import type { LifeProfile } from '../../types/dayrhythm';
import { normalizePhrase, trigramSimilarity } from '../egyptian/normalize';
import type { AiMemory, AiMemorySettingKey } from './memorySchema';
import { conflictsWithSettings, type LiveSettingValues } from './settingsConflicts';

export type { LiveSettingValues } from './settingsConflicts';

export const SETTING_CONFLICT_LABEL_AR = 'يتعارض مع إعداداتك';

const NOT_CURRENT_RE = /عايز|عاوز|هدف|نفسي|يبقى|يبقي|كان|[أا]وصل/u;
const NAP_RE = /ضهر|ظهر|عصر|قيلول/u;
const WEEKDAY_RE = /ال[أا]حد|ال[اإ](?:ثنين|تنين)|ال(?:ثلاثاء|تلاتاء?)(?!\s*[أا]يام)|ال[أا]ربع(?:اء?)?(?!\s*[أا]يام)|الخميس|الجمعه|السبت/u;

const cleanText = (text: string): string =>
  text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/ة/g, 'ه')
    .replace(/٫/g, '.');

/** Infers which live setting key a memory text asserts a current value for, if any. */
export function inferSettingKey(text: string): AiMemorySettingKey | undefined {
  const value = cleanText(text);
  if (/وزني\s*(?:دلوقتي|حاليا)?\s*:?\s*(\d{2,3}(?:\.\d)?)/u.test(value) && !NOT_CURRENT_RE.test(value)) {
    return 'weightKg';
  }
  if (/(?:بنام|[أا]نام|ساعات نومي|نومي)\s*:?\s*(\d{1,2}(?:\.\d)?)\s*ساع/u.test(value) && !NOT_CURRENT_RE.test(value) && !NAP_RE.test(value)) {
    return 'sleepTargetMinutes';
  }
  if (/^(?:[أا]نا\s+)?(?:ب|[أا])شرب\s+(\d+(?:\.\d+)?)\s*(لتر|مل)\s+(?:ميه|ماء|مياه)\s+(?:في اليوم|كل يوم|يوميا?ا?)$/u.test(value.trim())) {
    return 'dailyWaterTargetMl';
  }
  if (/(?:^|\s)(?:انا\s+)?(?:ب|[أا])صوم\s/u.test(value) && !/مش|لا |ما |بدون|بطلت|[إا]لا /u.test(value) && WEEKDAY_RE.test(value)) {
    return 'fastingDays';
  }
  return undefined;
}

/** True when a statement belongs in live settings (weight, sleep, water, fasting) rather than free-text memory. */
export function shouldRouteToSettings(text: string): AiMemorySettingKey | undefined {
  return inferSettingKey(text);
}

export interface MemorySettingConflict {
  settingKey: AiMemorySettingKey;
  labelAr: string;
}

/** Returns conflict metadata when a memory disagrees with live DayRhythm settings. */
export function detectSettingConflict(
  memory: Pick<AiMemory, 'text' | 'settingKey'>,
  live?: LiveSettingValues,
): MemorySettingConflict | null {
  if (!live) return null;
  if (!conflictsWithSettings(memory.text, live)) return null;
  const settingKey = memory.settingKey ?? inferSettingKey(memory.text) ?? 'weightKg';
  return { settingKey, labelAr: SETTING_CONFLICT_LABEL_AR };
}

export function liveSettingValuesFromProfile(
  profile?: Pick<LifeProfile, 'weightKg' | 'sleepTargetMinutes' | 'dailyWaterTargetMl' | 'fastingDays'>,
): LiveSettingValues | undefined {
  if (!profile) return undefined;
  return {
    weightKg: profile.weightKg,
    sleepTargetMinutes: profile.sleepTargetMinutes,
    dailyWaterTargetMl: profile.dailyWaterTargetMl,
    fastingDays: profile.fastingDays,
  };
}

export interface NearDuplicateMatch {
  existingId: string;
  existingText: string;
  similarity: number;
}

function tokenJaccard(a: string, b: string): number {
  const setA = new Set(a.split(' ').filter((t) => t.length > 1));
  const setB = new Set(b.split(' ').filter((t) => t.length > 1));
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const token of setA) if (setB.has(token)) shared += 1;
  return shared / (setA.size + setB.size - shared);
}

/** Finds the closest near-duplicate memory so UI can offer replace instead of duplicating. */
export function findNearDuplicate<T extends { id: string; text?: string; ruleText?: string }>(
  candidateText: string,
  existing: ReadonlyArray<T>,
  threshold = 0.62,
): NearDuplicateMatch | null {
  const normCandidate = normalizePhrase(candidateText);
  if (!normCandidate) return null;
  let best: NearDuplicateMatch | null = null;
  for (const row of existing) {
    const rawText = (row.text ?? row.ruleText ?? '').trim();
    if (!rawText) continue;
    const normExisting = normalizePhrase(rawText);
    if (!normExisting) continue;
    const similarity =
      normCandidate === normExisting
        ? 1
        : Math.max(trigramSimilarity(normCandidate, normExisting), tokenJaccard(normCandidate, normExisting));
    if (similarity >= threshold && (!best || similarity > best.similarity)) {
      best = { existingId: row.id, existingText: rawText, similarity };
    }
  }
  return best;
}
