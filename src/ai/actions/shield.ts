import type { ShieldActionProposal } from '../../types/rhythm/aiActions';
import type { ScreenShieldPrefs } from '../../engines/screenShieldEngine';
import { actionTool, intIn, isRecord, parseAll } from './common';

export const SHIELD_TOOL = actionTool('propose_shield_actions', 'التحكم في درع الشاشة المسائي.', 'shieldActions', {
  operation: { type: 'STRING', enum: ['enable', 'disable', 'snooze', 'clear_snooze'] },
  minutes: { type: 'INTEGER', description: 'مع snooze: من 1 إلى 1440.' },
});

export function sanitizeShieldAction(raw: unknown): ShieldActionProposal | null {
  if (!isRecord(raw)) return null;
  const { operation, minutes } = raw;
  if (operation === 'enable' || operation === 'disable' || operation === 'clear_snooze') return { operation };
  return operation === 'snooze' && intIn(minutes, 1, 1440) ? { operation, minutes } : null;
}

export interface ShieldDeps {
  read: () => ScreenShieldPrefs;
  write: (next: ScreenShieldPrefs) => void;
  nowMs: () => number;
}

export function executeShieldActions(items: readonly unknown[], deps: ShieldDeps): void {
  const actions = parseAll(items, sanitizeShieldAction, 'إجراء درع الشاشة غير صالح');
  let next = deps.read();
  for (const action of actions) {
    if (action.operation === 'enable') next = { ...next, enabled: true };
    else if (action.operation === 'disable') next = { ...next, enabled: false };
    else if (action.operation === 'snooze') next = { ...next, snoozeUntilEpochMs: deps.nowMs() + action.minutes * 60_000 };
    else next = { ...next, snoozeUntilEpochMs: 0 };
  }
  deps.write(next);
  // The store swallows quota errors, so confirm the write landed.
  const saved = deps.read();
  if (saved.enabled !== next.enabled || saved.snoozeUntilEpochMs !== next.snoozeUntilEpochMs) {
    throw new Error('تعذر حفظ إعداد درع الشاشة');
  }
}
