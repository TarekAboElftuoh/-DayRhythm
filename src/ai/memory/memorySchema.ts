/**
 * Memory v2 row schema and defensive sanitizer.
 * All v2 fields (pinned, settingKey, expiresAt, updatedAtMs) are optional so legacy rows load cleanly.
 */
import type { MemoryItem } from '../../types/dayrhythm';

export type AiMemoryKind = 'fact' | 'preference' | 'rule' | 'correction';
export type AiMemorySource = 'user' | 'advisor' | 'correction';
export type AiMemoryStatus = 'active' | 'suggested' | 'dismissed';
export type AiMemorySettingKey = 'weightKg' | 'sleepTargetMinutes' | 'dailyWaterTargetMl' | 'fastingDays';

export interface AiMemory {
  id: string;
  kind: AiMemoryKind;
  text: string;
  trigger?: string;
  source: AiMemorySource;
  confidence: number;
  createdAt: number;
  lastUsedAt: number;
  status?: AiMemoryStatus;
  pinned?: boolean;
  settingKey?: AiMemorySettingKey;
  expiresAt?: number;
  updatedAtMs?: number;
}

export const AI_MEMORY_KINDS: readonly AiMemoryKind[] = ['fact', 'preference', 'rule', 'correction'];
export const AI_MEMORY_SOURCES: readonly AiMemorySource[] = ['user', 'advisor', 'correction'];
export const AI_MEMORY_SETTING_KEYS: readonly AiMemorySettingKey[] = [
  'weightKg',
  'sleepTargetMinutes',
  'dailyWaterTargetMl',
  'fastingDays',
];
export const LEGACY_PREFIX = 'legacy_';

const HEALTH_FACT_RE =
  /(?:دواء|دوا|علاج|جرع(?:ة|ه)|حساسي(?:ة|ه)|ضغط الدم|السكر|السكري|مرض|مكمل|فيتامين|كبسول|حبوب|تشخيص|عملي(?:ة|ه)\s*جراحي|طبيب|دكتور|medication|dose|allergy|diabetes|diagnosis|blood\s*pressure)/iu;

export function toTimestampMs(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const ms = (value as { toMillis?: () => number } | null)?.toMillis?.();
  return typeof ms === 'number' && Number.isFinite(ms) ? ms : fallback;
}

export function isMemoryExpired(memory: Pick<AiMemory, 'expiresAt'>, now = Date.now()): boolean {
  return typeof memory.expiresAt === 'number' && Number.isFinite(memory.expiresAt) && memory.expiresAt > 0 && memory.expiresAt <= now;
}

/** Health facts require an explicit user tap and are never saved automatically from patterns. */
export function isHealthFactText(text: string): boolean {
  return HEALTH_FACT_RE.test(text);
}

/** Defensive parse: tolerates partial or foreign docs while preserving optional v2 fields. */
export function sanitizeAiMemory(id: string, raw: Record<string, unknown>): AiMemory | null {
  const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 600) : '';
  if (!text) return null;
  const now = Date.now();
  const confidence = typeof raw.confidence === 'number' ? Math.min(1, Math.max(0, raw.confidence)) : 0.7;
  const createdAt = toTimestampMs(raw.createdAt, now);
  const lastUsedAt = toTimestampMs(raw.lastUsedAt, createdAt);
  const expiresRaw = toTimestampMs(raw.expiresAt, 0);
  const updatedRaw = toTimestampMs(raw.updatedAtMs, 0);
  const settingKey = AI_MEMORY_SETTING_KEYS.includes(raw.settingKey as AiMemorySettingKey)
    ? (raw.settingKey as AiMemorySettingKey)
    : undefined;

  return {
    id,
    kind: AI_MEMORY_KINDS.includes(raw.kind as AiMemoryKind) ? (raw.kind as AiMemoryKind) : 'fact',
    text,
    trigger: typeof raw.trigger === 'string' && raw.trigger.trim() ? raw.trigger.trim().slice(0, 120) : undefined,
    source: AI_MEMORY_SOURCES.includes(raw.source as AiMemorySource) ? (raw.source as AiMemorySource) : 'user',
    confidence,
    createdAt,
    lastUsedAt,
    ...(raw.status === 'suggested' || raw.status === 'dismissed' ? { status: raw.status } : {}),
    ...(raw.pinned === true ? { pinned: true } : {}),
    ...(settingKey ? { settingKey } : {}),
    ...(expiresRaw > 0 ? { expiresAt: expiresRaw } : {}),
    ...(updatedRaw > 0 ? { updatedAtMs: updatedRaw } : {}),
  };
}

/** Flat legacy rule -> structured shape (lossless: text kept verbatim). */
export function legacyToStructured(m: Pick<MemoryItem, 'id' | 'ruleText' | 'source'>): AiMemory {
  return {
    id: `${LEGACY_PREFIX}${m.id}`,
    kind: 'rule',
    text: m.ruleText,
    source: m.source === 'gemini' ? 'advisor' : 'user',
    confidence: 0.8,
    createdAt: 0,
    lastUsedAt: 0,
  };
}
