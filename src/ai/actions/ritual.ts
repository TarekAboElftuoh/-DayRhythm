import type { RitualActionProposal } from '../../types/rhythm/aiActions';
import type { PeriodicRitualStatus } from '../../types/dayrhythm';
import { actionTool, intIn, isRecord, parseAll } from './common';

export const RITUAL_TOOL = actionTool('propose_ritual_actions', 'إتمام أو تأجيل مهمة دورية (تنظيف الغرفة، الكمبيوتر، العناية الشخصية).', 'ritualActions', {
  operation: { type: 'STRING', enum: ['mark_done', 'postpone'] },
  ritualId: { type: 'STRING', enum: ['room_weekly', 'pc_biweekly', 'personal_monthly'] },
  days: { type: 'INTEGER', description: 'مع postpone: من 1 إلى 30.' },
});

export function sanitizeRitualAction(raw: unknown): RitualActionProposal | null {
  if (!isRecord(raw)) return null;
  const { operation, ritualId, days } = raw;
  if (ritualId !== 'room_weekly' && ritualId !== 'pc_biweekly' && ritualId !== 'personal_monthly') return null;
  if (operation === 'mark_done') return { operation, ritualId };
  return operation === 'postpone' && intIn(days, 1, 30) ? { operation, ritualId, days } : null;
}

export interface RitualDeps {
  rituals: () => PeriodicRitualStatus[];
  complete: (id: PeriodicRitualStatus['id']) => void;
  postpone: (id: PeriodicRitualStatus['id'], days: number) => void;
}

export function executeRitualActions(items: readonly unknown[], deps: RitualDeps): void {
  const actions = parseAll(items, sanitizeRitualAction, 'إجراء مهمة دورية غير صالح');
  if (actions.some((a) => !deps.rituals().some((r) => r.id === a.ritualId))) throw new Error('المهمة الدورية غير موجودة');
  for (const action of actions) {
    if (action.operation === 'mark_done') deps.complete(action.ritualId);
    else deps.postpone(action.ritualId, action.days);
  }
}
