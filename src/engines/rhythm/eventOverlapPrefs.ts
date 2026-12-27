export const EVENT_OVERLAP_STORAGE_KEY = 'dayrhythm_event_overlap';
export const TIMELINE_PREFS_EVENT = 'dayrhythm:timeline-prefs';
export const TIMELINE_PREFS_REMOTE_EVENT = 'dayrhythm:timeline-prefs-remote';

type EventOverlap = Record<string, true>;
const listeners = new Set<() => void>();
let prefs: EventOverlap | undefined;

export function sanitizeEventOverlap(raw: unknown): EventOverlap | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  return Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, true] =>
    entry[0].length > 0 && entry[1] === true
  ));
}

export function eventOverlapSnapshot(): EventOverlap {
  if (!prefs) {
    try {
      prefs = sanitizeEventOverlap(JSON.parse(localStorage.getItem(EVENT_OVERLAP_STORAGE_KEY) ?? '{}'));
    } catch { /* storage unavailable */ }
    prefs ??= {};
  }
  return prefs;
}

export function getEventOverlap(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(eventOverlapSnapshot(), key);
}

export function applyEventOverlap(next: EventOverlap, persist = false): void {
  const current = eventOverlapSnapshot();
  const keys = Object.keys(next);
  if (persist) {
    try { localStorage.setItem(EVENT_OVERLAP_STORAGE_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  }
  if (keys.length === Object.keys(current).length && keys.every(getEventOverlap)) return;
  prefs = next;
  for (const listener of listeners) listener();
}

export function setEventOverlap(key: string, enabled: boolean): boolean {
  if (!key) return false;
  if (enabled === getEventOverlap(key)) return enabled;
  const next = { ...eventOverlapSnapshot(), ...(enabled && { [key]: true as const }) };
  if (!enabled) delete next[key];
  applyEventOverlap(next, true);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TIMELINE_PREFS_EVENT, { detail: { eventOverlap: next } }));
  }
  return enabled;
}

export function toggleEventOverlap(key: string): boolean {
  return key ? setEventOverlap(key, !getEventOverlap(key)) : false;
}

export function subscribeEventOverlap(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
