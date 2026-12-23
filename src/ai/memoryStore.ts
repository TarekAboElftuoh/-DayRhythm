/**
 * Structured AI memory, cloud-synced at users/{uid}/ai_memory/{id}.
 * One store for Gemini: legacy rules mirror into `legacy_<id>`, and live text always wins.
 */
import { deleteDoc, doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import type { MemoryItem } from '../types/dayrhythm';
import { sanitizeMemoryItem } from '../firebase/memoriesRepo';
import { normalizePhrase } from './egyptian/normalize';
import { getAiAccount, isAiAccount, type AiAccountScope } from './memory/accountScope';
import { memoryCollection, userDoc } from './memory/scopedFirestore';
import { rankMemories } from './memory/retrieval';
import { getEntityTombstoneTs } from '../utils/entityTombstones';
import { detectSettingConflict, inferSettingKey, type LiveSettingValues } from './memory/memoryConflicts';
import { clearDismissedSuggestions, receiveDismissedRows } from './memory/dismissedSuggestions';
import { findGhostRowIds } from './memory/ghostCleanup';
import {
  isMemoryExpired, LEGACY_PREFIX, legacyToStructured, sanitizeAiMemory,
  type AiMemory, type AiMemoryKind, type AiMemorySettingKey, type AiMemorySource, type AiMemoryStatus,
} from './memory/memorySchema';
import './memory/promptSlices';

export {
  isMemoryExpired, LEGACY_PREFIX, legacyToStructured, sanitizeAiMemory,
  type AiMemory, type AiMemoryKind, type AiMemorySettingKey, type AiMemorySource, type AiMemoryStatus,
};

let cloudCache: AiMemory[] = [];
let snapshotReady = false;
let legacyRows: MemoryItem[] = [];
const migrated = new Set<string>();
let liveRules: ReadonlyMap<string, string> | null = null;
const usedByQuery = new Map<string, AiMemory[]>();
const cloudSubscribers = new Set<() => void>();
let cachedSnapshot: readonly AiMemory[] | null = null;

const emitCloud = () => {
  cachedSnapshot = null;
  cloudSubscribers.forEach((fn) => fn());
};

export function subscribeCloudMemories(subscriber: () => void): () => void {
  cloudSubscribers.add(subscriber);
  return () => { cloudSubscribers.delete(subscriber); };
}

/** Referentially stable snapshot for React useSyncExternalStore consumers. */
export function getCloudMemoriesSnapshot(): readonly AiMemory[] {
  if (!cachedSnapshot) cachedSnapshot = getCloudMemories();
  return cachedSnapshot;
}

export function getUsedMemoriesForQuery(query?: string): readonly AiMemory[] {
  const key = query ? normalizePhrase(query) : '';
  return key ? (usedByQuery.get(key) ?? []) : [];
}

const rememberLive = (rows: ReadonlyArray<Pick<MemoryItem, 'id' | 'ruleText'>>) => {
  liveRules = new Map(rows.map((row) => [row.id, row.ruleText]));
  cachedSnapshot = null;
};

const col = (account: AiAccountScope) => memoryCollection(account, 'ai_memory');

export function subscribeAiMemories(account: AiAccountScope, cachedLegacy: MemoryItem[]): () => void {
  legacyRows = cachedLegacy;
  const sessionStartMs = Date.now();
  let serverLegacy: ReadonlySet<string> | null = null;
  let cleaned = false;
  const cleanGhosts = () => {
    if (cleaned || !snapshotReady || !serverLegacy) return;
    cleaned = true;
    for (const id of findGhostRowIds(cloudCache, serverLegacy, sessionStartMs)) {
      cloudCache = cloudCache.map((m) => (m.id === id ? { ...m, status: 'dismissed' } : m));
      void setDoc(doc(col(account), id), { status: 'dismissed', updatedAtMs: Date.now() }, { merge: true }).catch(() => undefined);
    }
    emitCloud();
  };
  const stopStructured = onSnapshot(col(account), { includeMetadataChanges: true }, (snap) => {
    if (!isAiAccount(account)) return;
    cloudCache = snap.docs.flatMap((row) => {
      const memory = sanitizeAiMemory(row.id, row.data());
      return memory ? [memory] : [];
    });
    receiveDismissedRows(snap.docs.map((row) => row.data()));
    if (!snap.metadata.fromCache) snapshotReady = true;
    migrateLegacyMemories();
    cleanGhosts();
    emitCloud();
  }, () => undefined);
  const stopLegacy = onSnapshot(userDoc(account), { includeMetadataChanges: true }, (snap) => {
    if (!isAiAccount(account)) return;
    const raw: unknown = snap.data()?.memories;
    if (Array.isArray(raw)) {
      legacyRows = raw.filter((row) => row && typeof row === 'object').map(sanitizeMemoryItem);
      if (!snap.metadata?.fromCache) serverLegacy = new Set(legacyRows.map((row) => row.id));
    }
    migrateLegacyMemories();
    cleanGhosts();
    emitCloud();
  }, () => undefined);
  return () => {
    stopStructured();
    stopLegacy();
    legacyRows = [];
    cloudCache = [];
    snapshotReady = false;
    liveRules = null;
    migrated.clear();
    usedByQuery.clear();
    clearDismissedSuggestions();
    emitCloud();
  };
}

/** Usable rows only: active, unexpired, and synced with live rule text. */
export function getCloudMemories(now = Date.now()): AiMemory[] {
  return cloudCache.flatMap((memory) => {
    if ((memory.status && memory.status !== 'active') || isMemoryExpired(memory, now)) return [];
    if (!liveRules || !memory.id.startsWith(LEGACY_PREFIX)) return [memory];
    const text = liveRules.get(memory.id.slice(LEGACY_PREFIX.length));
    return text === undefined ? [] : [{ ...memory, text }];
  });
}

export function removeAiMemory(id: string): void {
  const account = getAiAccount();
  const sourceId = id.startsWith(LEGACY_PREFIX) ? id.slice(LEGACY_PREFIX.length) : null;
  if (sourceId !== null) {
    legacyRows = legacyRows.filter((row) => row.id !== sourceId);
    liveRules = liveRules && new Map([...liveRules].filter(([key]) => key !== sourceId));
  }
  cloudCache = cloudCache.filter((m) => m.id !== id);
  emitCloud();
  if (account.uid) void deleteDoc(doc(col(account), id)).catch(() => undefined);
}

/** Write (merge) one memory. Not awaited by UI callers: the offline cache queues it. */
export function saveAiMemory(
  input: Pick<AiMemory, 'kind' | 'text' | 'source'> &
    Partial<Pick<AiMemory, 'id' | 'trigger' | 'confidence' | 'pinned' | 'settingKey' | 'expiresAt'>>,
): AiMemory | null {
  const account = getAiAccount();
  const text = input.text.trim().slice(0, 600);
  if (!account.uid || !text) return null;
  const now = Date.now();
  const id = input.id ?? `m_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const previous = cloudCache.find((m) => m.id === id);
  if (id.startsWith(LEGACY_PREFIX) && liveRules) liveRules = new Map(liveRules).set(id.slice(LEGACY_PREFIX.length), text);
  const settingKey = input.settingKey ?? inferSettingKey(text);
  const pinned = input.pinned ?? previous?.pinned;
  const expiresAt = input.expiresAt ?? previous?.expiresAt;
  const mem: AiMemory = {
    id, kind: input.kind, text, source: input.source,
    trigger: input.trigger?.trim() || undefined,
    confidence: input.confidence ?? 0.8,
    createdAt: previous?.createdAt ?? now, lastUsedAt: now, updatedAtMs: now,
    ...(pinned ? { pinned: true } : {}),
    ...(settingKey ? { settingKey } : {}),
    ...(expiresAt && expiresAt > 0 ? { expiresAt } : {}),
  };
  cloudCache = [...cloudCache.filter((m) => m.id !== id), mem];
  emitCloud();
  const { trigger, ...rest } = mem;
  void setDoc(
    doc(col(account), id),
    { ...rest, ...(trigger ? { trigger } : {}), status: 'active', updatedAt: serverTimestamp() },
    { merge: true },
  ).catch(() => undefined);
  return mem;
}

/** Toggle pinned state on an existing memory row so it is prioritized in prompt injection. */
export function togglePinAiMemory(id: string): boolean {
  const account = getAiAccount();
  const existing = cloudCache.find((m) => m.id === id);
  if (!existing) return false;
  const nextPinned = !existing.pinned;
  const now = Date.now();
  cloudCache = cloudCache.map((m) => (m.id === id ? { ...m, pinned: nextPinned, updatedAtMs: now } : m));
  emitCloud();
  if (account.uid) void setDoc(doc(col(account), id), { pinned: nextPinned, updatedAtMs: now }, { merge: true }).catch(() => undefined);
  return nextPinned;
}

/** Replace an existing memory row's text in place (for near-duplicate replacement). */
export function replaceAiMemory(existingId: string, newText: string): AiMemory | null {
  const existing = cloudCache.find((m) => m.id === existingId);
  if (!existing) return null;
  return saveAiMemory({
    id: existing.id, kind: existing.kind, text: newText, source: existing.source,
    trigger: existing.trigger, confidence: existing.confidence, pinned: existing.pinned, expiresAt: existing.expiresAt,
  });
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

function migrateLegacyMemories(): void {
  if (!snapshotReady) return;
  for (const legacy of legacyRows) {
    const row = legacyToStructured(legacy);
    if (legacy.source === 'system_seed' || migrated.has(row.id) || getEntityTombstoneTs('memory', legacy.id) !== undefined || cloudCache.some((memory) => memory.id === row.id)) continue;
    migrated.add(row.id);
    saveAiMemory({ id: row.id, kind: row.kind, text: row.text, source: row.source, confidence: row.confidence });
  }
}

export function retrieveRelevantMemories(
  query: string,
  snapshot?: Record<string, unknown>,
  limit = 12,
  legacy?: Array<Pick<MemoryItem, 'id' | 'ruleText' | 'source'>>,
): AiMemory[] {
  if (legacy) rememberLive(legacy);
  const cloud = getCloudMemories().filter((m) => !legacy || !m.id.startsWith(LEGACY_PREFIX));
  const settings = snapshot?.liveSettings as LiveSettingValues | undefined;
  const pool = [...cloud, ...(legacy ?? []).map(legacyToStructured)].filter(
    (m) => !isMemoryExpired(m) && !detectSettingConflict(m, settings),
  );
  const ranked = rankMemories(query, snapshot, limit, pool);
  const normQuery = normalizePhrase(query);
  if (normQuery) {
    if (usedByQuery.size > 30) {
      const oldest = usedByQuery.keys().next().value;
      if (oldest) usedByQuery.delete(oldest);
    }
    usedByQuery.set(normQuery, ranked);
  }
  return ranked;
}
