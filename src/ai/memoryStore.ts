/**
 * Structured AI memory, cloud-synced at users/{uid}/ai_memory/{id}.
 * Reads go through the shared persistent Firestore cache (offline + multi-device).
 * Legacy flat MemoryItem rules are read as-is (never deleted) and merged at retrieval time.
 */
import { collection, doc, onSnapshot, setDoc, serverTimestamp, type Unsubscribe } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../firebase/core';
import type { MemoryItem } from '../types/dayrhythm';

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
let unsubSnap: Unsubscribe | null = null;
let unsubAuth: Unsubscribe | null = null;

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

const col = (uid: string) => collection(db, 'users', uid, 'ai_memory');

/** Start (idempotent) the realtime subscription for the signed-in user. */
export function startAiMemorySync(): void {
  if (unsubAuth) return;
  unsubAuth = onAuthStateChanged(auth, (user) => {
    unsubSnap?.();
    unsubSnap = null;
    cloudCache = [];
    if (!user) return;
    unsubSnap = onSnapshot(
      col(user.uid),
      (snap) => {
        cloudCache = snap.docs
          .map((d) => sanitizeAiMemory(d.id, d.data() as Record<string, unknown>))
          .filter((x): x is AiMemory => x !== null);
      },
      () => undefined // permission/network errors: keep last cache, never break chat
    );
  });
}

export function getCloudMemories(): AiMemory[] {
  return cloudCache;
}

/** Write (merge) one memory. Not awaited by UI callers: the offline cache queues it. */
export function saveAiMemory(
  input: Pick<AiMemory, 'kind' | 'text' | 'source'> & Partial<Pick<AiMemory, 'id' | 'trigger' | 'confidence'>>
): AiMemory | null {
  const uid = auth.currentUser?.uid;
  const text = input.text.trim().slice(0, 600);
  if (!uid || !text) return null;
  const now = Date.now();
  const id = input.id ?? `m_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const mem: AiMemory = {
    id, kind: input.kind, text, source: input.source,
    trigger: input.trigger?.trim() || undefined,
    confidence: input.confidence ?? 0.8, createdAt: now, lastUsedAt: now,
  };
  cloudCache = [...cloudCache.filter((m) => m.id !== id), mem];
  const { trigger, ...rest } = mem;
  void setDoc(doc(col(uid), id), { ...rest, ...(trigger ? { trigger } : {}), updatedAt: serverTimestamp() }, { merge: true }).catch(() => undefined);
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
export function migrateLegacyMemories(legacy: MemoryItem[]): void {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const have = new Set(cloudCache.map((m) => m.id));
  for (const m of legacy) {
    const s = legacyToStructured(m);
    if (m.source === 'system_seed' || have.has(s.id)) continue;
    saveAiMemory({ id: s.id, kind: s.kind, text: s.text, source: s.source, confidence: s.confidence });
  }
}

// ---- relevance retrieval ---------------------------------------------------

const STOP = new Set(['في', 'من', 'على', 'الى', 'إلى', 'عن', 'مع', 'هل', 'ما', 'the', 'a', 'to', 'of', 'and', 'is']);

const tokens = (s: string): string[] =>
  s.toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !STOP.has(w));

/** Words implied by the live state (fasting today → fasting-related memories matter). */
function snapshotTokens(snapshot?: Record<string, unknown>): string[] {
  if (!snapshot) return [];
  const out: string[] = [];
  const fasting = snapshot.fasting as { today?: boolean; tomorrow?: boolean } | undefined;
  if (fasting?.today || fasting?.tomorrow) out.push('صيام', 'سحور', 'افطار', 'مغرب');
  for (const m of (snapshot.meds as Array<{ name?: string }> | undefined) ?? []) if (m.name) out.push(...tokens(m.name));
  for (const s of (snapshot.sun as unknown[] | undefined) ?? []) if (s) out.push('شمس');
  return out;
}

const KIND_W: Record<AiMemoryKind, number> = { correction: 1.4, rule: 1.2, preference: 1, fact: 0.8 };

/**
 * Rank memories by overlap with the query (+ live state), kind, confidence and recency.
 * Legacy rules are merged in; entries duplicating a migrated legacy rule collapse by text.
 * Zero-overlap rules/corrections still score a small base so core rules never vanish fully.
 */
export function retrieveRelevantMemories(
  query: string,
  snapshot?: Record<string, unknown>,
  limit = 12,
  legacy: Array<Pick<MemoryItem, 'id' | 'ruleText' | 'source'>> = []
): AiMemory[] {
  const seen = new Set<string>();
  const pool: AiMemory[] = [];
  for (const m of [...cloudCache, ...legacy.map(legacyToStructured)]) {
    const key = m.text.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push(m);
  }
  const q = new Set([...tokens(query), ...snapshotTokens(snapshot)]);
  const now = Date.now();
  const scored = pool.map((m) => {
    const mt = new Set([...tokens(m.text), ...(m.trigger ? tokens(m.trigger) : [])]);
    let overlap = 0;
    for (const t of mt) if (q.has(t)) overlap++;
    const triggerHit = m.trigger && tokens(m.trigger).some((t) => q.has(t)) ? 2 : 0;
    const ageDays = m.lastUsedAt ? (now - m.lastUsedAt) / 86_400_000 : 365;
    const recency = 1 / (1 + ageDays / 30);
    const base = m.kind === 'rule' || m.kind === 'correction' ? 0.3 : 0;
    return { m, s: (overlap + triggerHit + base) * KIND_W[m.kind] * (0.5 + m.confidence / 2) + recency * 0.2 };
  });
  return scored
    .filter((x) => x.s > 0.25)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.m);
}
