/**
 * Structured AI memory, cloud-synced at users/{uid}/ai_memory/{id}.
 * Reads go through the shared persistent Firestore cache (offline + multi-device).
 * Legacy flat MemoryItem rules are read as-is (never deleted) and merged at retrieval time.
 */
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import type { MemoryItem } from '../types/dayrhythm';
import { sanitizeMemoryItem } from '../firebase/memoriesRepo';
import { getAiAccount, isAiAccount, type AiAccountScope } from './memory/accountScope';
import { memoryCollection, userDoc } from './memory/scopedFirestore';
import { rankMemories } from './memory/retrieval';

export type AiMemoryKind = 'fact' | 'preference' | 'rule' | 'correction';
export type AiMemorySource = 'user' | 'advisor' | 'correction';

export interface AiMemory {
  id: string;
  kind: AiMemoryKind;
  text: string;
  trigger?: string;
  source: AiMemorySource;
  confidence: number;
  createdAt: number;
  lastUsedAt: number;
}

const KINDS: AiMemoryKind[] = ['fact', 'preference', 'rule', 'correction'];
const SOURCES: AiMemorySource[] = ['user', 'advisor', 'correction'];
const LEGACY_PREFIX = 'legacy_';

let cloudCache: AiMemory[] = [];
let snapshotReady = false;
let legacyRows: MemoryItem[] = [];
const migrated = new Set<string>();

const toMs = (v: unknown, fallback: number): number => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const t = (v as { toMillis?: () => number } | null)?.toMillis?.();
  return typeof t === 'number' ? t : fallback;
};

/** Defensive parse: tolerates partial or foreign docs. */
export function sanitizeAiMemory(id: string, raw: Record<string, unknown>): AiMemory | null {
  const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 600) : '';
  if (!text) return null;
  const now = Date.now();
  const conf = typeof raw.confidence === 'number' ? Math.min(1, Math.max(0, raw.confidence)) : 0.7;
  return {
    id,
    kind: KINDS.includes(raw.kind as AiMemoryKind) ? (raw.kind as AiMemoryKind) : 'fact',
    text,
    trigger: typeof raw.trigger === 'string' && raw.trigger.trim() ? raw.trigger.trim().slice(0, 120) : undefined,
    source: SOURCES.includes(raw.source as AiMemorySource) ? (raw.source as AiMemorySource) : 'user',
    confidence: conf,
    createdAt: toMs(raw.createdAt, now),
    lastUsedAt: toMs(raw.lastUsedAt, toMs(raw.createdAt, now)),
  };
}

/** Flat legacy rule → structured shape (lossless: text kept verbatim). */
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

const col = (account: AiAccountScope) => memoryCollection(account, 'ai_memory');

export function subscribeAiMemories(account: AiAccountScope, cachedLegacy: MemoryItem[]): () => void {
  legacyRows = cachedLegacy;
  const stopStructured = onSnapshot(col(account), { includeMetadataChanges: true }, (snap) => {
    if (!isAiAccount(account)) return;
    cloudCache = snap.docs.flatMap((row) => {
      const memory = sanitizeAiMemory(row.id, row.data());
      return memory ? [memory] : [];
    });
    if (!snap.metadata.fromCache) snapshotReady = true;
    migrateLegacyMemories();
  }, () => undefined);
  const stopLegacy = onSnapshot(userDoc(account), (snap) => {
    if (!isAiAccount(account)) return;
    const raw: unknown = snap.data()?.memories;
    if (Array.isArray(raw)) legacyRows = raw.filter((row) => row && typeof row === 'object').map(sanitizeMemoryItem);
    migrateLegacyMemories();
  }, () => undefined);
  return () => {
    stopStructured();
    stopLegacy();
    legacyRows = [];
    cloudCache = [];
    snapshotReady = false;
    migrated.clear();
  };
}

export function getCloudMemories(): AiMemory[] {
  return cloudCache;
}

/** Write (merge) one memory. Not awaited by UI callers: the offline cache queues it. */
export function saveAiMemory(
  input: Pick<AiMemory, 'kind' | 'text' | 'source'> & Partial<Pick<AiMemory, 'id' | 'trigger' | 'confidence'>>
): AiMemory | null {
  const account = getAiAccount();
  const text = input.text.trim().slice(0, 600);
  if (!account.uid || !text) return null;
  const now = Date.now();
  const id = input.id ?? `m_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const mem: AiMemory = {
    id, kind: input.kind, text, source: input.source,
    trigger: input.trigger?.trim() || undefined,
    confidence: input.confidence ?? 0.8, createdAt: now, lastUsedAt: now,
  };
  cloudCache = [...cloudCache.filter((m) => m.id !== id), mem];
  const { trigger, ...rest } = mem;
  void setDoc(doc(col(account), id), { ...rest, ...(trigger ? { trigger } : {}), updatedAt: serverTimestamp() }, { merge: true }).catch(() => undefined);
  return mem;
}

/** User explicitly approved "remember this correction". */
export function saveCorrectionMemory(summaryAr: string, trigger?: string): AiMemory | null {
  const s = summaryAr.trim().slice(0, 300);
  if (!s) return null;
  return saveAiMemory({
    kind: 'correction',
    text: `رفض المستخدم هذا الاقتراح: «${s}» — لا تقترح مثله بنفس الشكل دون سؤاله أولاً.`,
    trigger, source: 'correction', confidence: 0.9,
  });
}

/** Copy legacy rules into ai_memory once (deterministic ids; originals stay untouched). */
function migrateLegacyMemories(): void {
  if (!snapshotReady) return;
  for (const legacy of legacyRows) {
    const row = legacyToStructured(legacy);
    if (legacy.source === 'system_seed' || migrated.has(row.id) || cloudCache.some((memory) => memory.id === row.id)) continue;
    migrated.add(row.id);
    saveAiMemory({ id: row.id, kind: row.kind, text: row.text, source: row.source, confidence: row.confidence });
  }
}

export function retrieveRelevantMemories(
  query: string,
  snapshot?: Record<string, unknown>,
  limit = 12,
  legacy: Array<Pick<MemoryItem, 'id' | 'ruleText' | 'source'>> = [],
): AiMemory[] {
  return rankMemories(query, snapshot, limit, [...cloudCache, ...legacy.map(legacyToStructured)]);
}
