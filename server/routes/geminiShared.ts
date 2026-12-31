import type { payloadTimeZone } from '../config/time';
import crypto from 'crypto';
import type { Response } from 'express';
import { createRateLimiter } from '../security';

export const geminiHttpLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyPrefix: 'http_gemini',
});

export interface GeminiProbeCacheEntry {
  ok: boolean;
  connected: boolean;
  status: 'online' | 'degraded' | 'offline';
  model: string;
  latencyMs: number;
  checkedAtIso: string;
  error?: string;
  expiresAtMs: number;
}

let geminiProbeCache: GeminiProbeCacheEntry | null = null;

export function getGeminiProbeCache(): GeminiProbeCacheEntry | null {
  return geminiProbeCache;
}

export function setGeminiProbeCache(entry: GeminiProbeCacheEntry | null): void {
  geminiProbeCache = entry;
}

export function markGeminiProbeOnline(model: string, latencyMs: number): void {
  geminiProbeCache = {
    ok: true,
    connected: true,
    status: 'online',
    model,
    latencyMs: Math.max(1, latencyMs),
    checkedAtIso: new Date().toISOString(),
    expiresAtMs: Date.now() + 300_000,
  };
}

export interface ChatRequestPayload {
  timeZone?: string;
  settingsSnapshot?: NonNullable<Parameters<typeof payloadTimeZone>[0]>['settingsSnapshot'];
  message?: string;
  bypassCache?: boolean;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  contextSummary?: string;
  longTermChatContext?: string;
  memories?: Array<{
    id: string;
    category: string;
    ruleText: string;
    source?: string;
  }>;
  calendarEvents?: Array<{
    id: string;
    calendarId?: string;
    calendarTitle?: string;
    summary: string;
    description?: string;
    location?: string;
    start: string;
    end?: string;
  }>;
  tasks?: Array<{
    id: string;
    taskListId: string;
    taskListTitle?: string;
    title: string;
    status: string;
    due?: string;
  }>;
  medications?: Array<{
    id: string;
    name: string;
    time24?: string;
    times24?: string[];
    daysOfWeek?: number[];
    doseNote?: string;
    takenToday?: boolean;
    takenDosesToday?: string[];
    courseEndDate?: string;
    remainingDoses?: number;
    totalDoses?: number;
    refillAlertDays?: number;
    takenDates?: string[];
  }>;
  creativeActivities?: Array<{
    id: string;
    name: string;
    emoji?: string;
    cadence?: string;
    goalCount?: number;
    sessionsInPeriod?: number;
    weeklyGoalSessions: number;
    sessionsThisWeek: number;
    sessionMinutes: number;
    completedToday?: boolean;
    scheduledTime24?: string;
    expiresOnDate?: string;
  }>;
}

export interface GeminiChatBridge {
  executeGeminiChatStream: (
    payload: ChatRequestPayload,
    emit: (event: Record<string, unknown>) => void,
    isAborted: () => boolean,
    uid: string
  ) => Promise<void>;
  formatErrorAr: (err: unknown) => string;
}

export function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('quota') ||
    msg.includes('overloaded') ||
    msg.includes('NOT_FOUND')
  );
}

export function formatFriendlyGeminiErrorAr(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.includes('GEMINI_API_KEY')) {
    return 'مفتاح Gemini غير مهيأ على الخادم — تأكد من إعدادات Secrets في AI Studio.';
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('quota')) {
    return 'تم الوصول للحد المؤقت لطلبات Gemini المجانية — انتظر بضع ثوانٍ وحاول مرة أخرى أو أضف مفتاحاً بباقة أعلى في Settings > Secrets.';
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return 'تعذر التحقق من صلاحية مفتاح Gemini في الخادم — راجع Settings > Secrets.';
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return 'خوادم Gemini تشهد ضغطاً مؤقتاً الآن — اضغط «إعادة المحاولة» بعد لحظات.';
  }
  return raw.length > 260 ? 'حدث خطأ مؤقت أثناء الاتصال بـ Gemini — جرّب إعادة المحاولة.' : raw || 'حدث خطأ أثناء الاتصال بـ Gemini.';
}

// Bounded In-Memory TTL + LRU Cache for Repeated Gemini Requests (Chat Q&A, Maps, Web Search)
interface CachedGeminiEntry<T> {
  value: T;
  expiresAtMs: number;
  createdAtMs: number;
}

export class GeminiTtlLruCache<T> {
  private readonly store = new Map<string, CachedGeminiEntry<T>>();
  constructor(
    private readonly maxEntries: number,
    private readonly defaultTtlMs: number
  ) {}

  get(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAtMs) {
      this.store.delete(key);
      return null;
    }
    // Refresh LRU recency
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + ttlMs,
    });
  }
}

export function hashCacheKey(parts: unknown[]): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(parts))
    .digest('hex')
    .slice(0, 40);
}

export function normalizeQueryForCache(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function startSse(res: Response): (obj: Record<string, unknown>) => void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  return (obj) => {
    if (res.writableEnded) return;
    res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };
}
