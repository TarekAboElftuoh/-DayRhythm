import { resetModelPreferences } from './modelRouter';

export interface GeminiFailure {
  code?: number;
  status?: string;
  message?: string;
  details?: unknown[];
}

export class GeminiBusyError extends Error {
  constructor(readonly status: 429 | 503, readonly retryAt: number) {
    const seconds = Math.max(1, Math.ceil((retryAt - Date.now()) / 1000));
    const delay = seconds < 60 ? seconds + ' ثانية' : Math.ceil(seconds / 60) + ' دقيقة';
    super((status === 429 ? 'وصلت لحد طلبات Gemini.' : 'Gemini مشغول حالياً.') + ' جرّب بعد ' + delay + '.');
  }
}

/** Our own round timer fired: not a Gemini busy signal, so it never starts a cooldown. */
export class GeminiTimeoutError extends Error {
  constructor() {
    super('تأخر رد Gemini هذه المرة — اضغط «إعادة المحاولة».');
  }
}

export function transientStatus(error: unknown): 429 | 503 | undefined {
  if (error instanceof GeminiBusyError) return error.status;
  const message = error instanceof Error ? error.message : String(error);
  if (/\b429\b|RESOURCE_EXHAUSTED|quota|وصلت لحد طلبات Gemini/i.test(message)) return 429;
  if (/\b503\b|\bUNAVAILABLE\b|high demand|Gemini مشغول حالياً/i.test(message)) return 503;
}

function nextPacificMidnight(now: number) {
  const local = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  // Re-evaluate the offset at the estimated boundary for daylight-saving changes.
  const seconds = (ms: number) => local.format(ms).split(':').reduce((sum, n) => sum * 60 + Number(n), 0);
  const estimate = Math.floor(now / 1000) + 86400 - seconds(now);
  const offset = seconds(estimate * 1000);
  return (estimate - (offset > 43200 ? offset - 86400 : offset)) * 1000;
}

type Cooldown = { status: 429 | 503; until: number };
let currentKey: string | undefined;
let cooldowns = new Map<string, Cooldown>();

export function quotaForKey(key: string) {
  if (currentKey !== key) {
    currentKey = key;
    cooldowns = new Map();
    resetModelPreferences();
  }
  const state = cooldowns;
  return {
    ready(models: string[]) {
      return models.filter((model) => (state.get(model)?.until ?? 0) <= Date.now());
    },
    earliest(models: string[]) {
      const first = models.map((m) => state.get(m)).filter((x): x is Cooldown => !!x)
        .sort((a, b) => a.until - b.until)[0];
      return first && new GeminiBusyError(first.status, first.until);
    },
    pause(model: string, error: GeminiBusyError) {
      if ((state.get(model)?.until ?? 0) < error.retryAt) state.set(model, { status: error.status, until: error.retryAt });
    },
  };
}

export function roundError(http: number, failure?: GeminiFailure): Error {
  const raw = failure?.message || failure?.status || ('HTTP ' + http);
  const status = transientStatus(http) ?? transientStatus(failure?.code) ?? transientStatus(failure?.status) ?? transientStatus(raw);
  if (!status) return Object.assign(new Error(raw), { status: http });
  const details = Array.isArray(failure?.details) ? failure.details : [];
  const info = details.find((d): d is { retryDelay: string } =>
    !!d && typeof d === 'object' && 'retryDelay' in d && typeof d.retryDelay === 'string');
  const delay = Number(info?.retryDelay.match(/^(\d+(?:\.\d+)?)s$/)?.[1]);
  const daily = status === 429 && /per[ _-]?day|daily|\brpd\b/i.test(raw + JSON.stringify(details));
  const now = Date.now();
  return new GeminiBusyError(status, daily ? nextPacificMidnight(now) : now + (delay || 20) * 1000);
}

// Hold one unsent turn only while a model will recover within the turn deadline.
export function waitForQuota(ms: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}
