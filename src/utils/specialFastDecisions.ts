import { emitAccountChange } from './accountChange';

/** Per-date user decision for optional special fasts (Arafah / Ashura): never auto-activated. */
export type SpecialFastDecision = 'fasting' | 'normal';
export type SpecialFastDecisions = Record<string, SpecialFastDecision>;

export const SPECIAL_FAST_DECISIONS_KEY = 'dayrhythm_special_fast_decisions_v1';
export const SPECIAL_FAST_DECISION_EVENT = 'dayrhythm:special-fast-decision';

export function sanitizeSpecialFastDecisions(raw: unknown): SpecialFastDecisions {
  const out: SpecialFastDecisions = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && (v === 'fasting' || v === 'normal')) out[k] = v;
    }
  }
  return out;
}

export function loadSpecialFastDecisions(): SpecialFastDecisions {
  try {
    return sanitizeSpecialFastDecisions(JSON.parse(localStorage.getItem(SPECIAL_FAST_DECISIONS_KEY) ?? '{}'));
  } catch {
    return {};
  }
}

function writeDecisions(next: SpecialFastDecisions): void {
  try { localStorage.setItem(SPECIAL_FAST_DECISIONS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(SPECIAL_FAST_DECISION_EVENT));
}

export function saveSpecialFastDecision(dateIso: string, value: SpecialFastDecision): void {
  const next = { ...loadSpecialFastDecisions(), [dateIso]: value };
  writeDecisions(next);
  emitAccountChange({ specialFastDecisions: next });
}

/** Account answers win per date; answers only this device has are kept. */
export function mergeRemoteSpecialFastDecisions(raw: unknown): void {
  const local = loadSpecialFastDecisions();
  const remote = sanitizeSpecialFastDecisions(raw);
  if (Object.entries(remote).some(([k, v]) => local[k] !== v)) writeDecisions({ ...local, ...remote });
}
