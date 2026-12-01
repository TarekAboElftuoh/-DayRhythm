/** Per-date user decision for optional special fasts (Arafah / Ashura): never auto-activated. */
export type SpecialFastDecision = 'fasting' | 'normal';
export type SpecialFastDecisions = Record<string, SpecialFastDecision>;

export const SPECIAL_FAST_DECISIONS_KEY = 'dayrhythm_special_fast_decisions_v1';
export const SPECIAL_FAST_DECISION_EVENT = 'dayrhythm:special-fast-decision';

export function loadSpecialFastDecisions(): SpecialFastDecisions {
  try {
    const raw = JSON.parse(localStorage.getItem(SPECIAL_FAST_DECISIONS_KEY) ?? '{}');
    const out: SpecialFastDecisions = {};
    if (raw && typeof raw === 'object') {
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && (v === 'fasting' || v === 'normal')) out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveSpecialFastDecision(dateIso: string, value: SpecialFastDecision): void {
  const next = { ...loadSpecialFastDecisions(), [dateIso]: value };
  try { localStorage.setItem(SPECIAL_FAST_DECISIONS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(SPECIAL_FAST_DECISION_EVENT));
}
