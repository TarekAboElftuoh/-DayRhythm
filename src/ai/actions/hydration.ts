import type { HydrationActionProposal } from '../../types/rhythm/aiActions';
import type { HydrationDayLog } from '../../types/dayrhythm';
import { actionTool, intIn, isRecord, parseAll } from './common';

export const HYDRATION_TOOL = actionTool('propose_hydration_actions', 'تسجيل أكواب ماء أو التراجع عن آخر كوب أو تعليم خانة كوب.', 'hydrationActions', {
  operation: { type: 'STRING', enum: ['add_cups', 'undo_last', 'set_slot'] },
  cups: { type: 'INTEGER', description: 'مع add_cups: من 1 إلى 6.' },
  dateIso: { type: 'STRING', description: 'مع add_cups فقط: YYYY-MM-DD ليوم موجود في السجل. اتركه لليوم.' },
  slotIndex: { type: 'INTEGER', description: 'مع set_slot: رقم الخانة بدءاً من 0.' },
  done: { type: 'BOOLEAN', description: 'مع set_slot.' },
});

export function sanitizeHydrationAction(raw: unknown): HydrationActionProposal | null {
  if (!isRecord(raw)) return null;
  const { operation, cups, dateIso, slotIndex, done } = raw;
  if (operation === 'undo_last') return { operation };
  if (operation === 'add_cups' && intIn(cups, 1, 6)) {
    if (dateIso === undefined || dateIso === '') return { operation, cups };
    return typeof dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? { operation, cups, dateIso } : null;
  }
  if (operation === 'set_slot' && intIn(slotIndex, 0, 49) && typeof done === 'boolean') return { operation, slotIndex, done };
  return null;
}

/** The cup logged last. Tap ids carry their time (`w_<base36 ms>_..`); without one on every cup, the last position. */
export function newestCupIndex(day: HydrationDayLog | undefined): number {
  if (!day) return -1;
  const at = day.slots.map((filled, i) => {
    if (!filled) return -Infinity;
    const ms = parseInt(/^w_(?:ai_)?([0-9a-z]{8,9})_/.exec(day.slotOpIds?.[i] ?? '')?.[1] ?? '', 36);
    return ms > 1.5e12 && ms < 4e12 ? ms : NaN;
  });
  if (at.some(Number.isNaN)) return day.slots.lastIndexOf(true);
  const newest = Math.max(...at);
  return newest === -Infinity ? -1 : at.lastIndexOf(newest);
}

export interface HydrationDeps {
  /** Must read the live ref: each write is visible to the next item. */
  history: () => HydrationDayLog[];
  todayIso: () => string;
  logCup: (options: { waterOpId: string; dateKey?: string }) => boolean | void;
  toggleSlot: (index: number) => void;
  newOpId: () => string;
}

export function executeHydrationActions(items: readonly unknown[], deps: HydrationDeps): void {
  const actions = parseAll(items, sanitizeHydrationAction, 'إجراء ماء غير صالح');
  // The newest entry is "today" unless the clock day has not rolled over yet.
  const today = () => {
    const last = deps.history().at(-1);
    return last && last.dateKey >= deps.todayIso() ? last : undefined;
  };
  if (deps.history().length === 0) throw new Error('سجل الماء غير جاهز بعد');
  let filled = today()?.slots.filter(Boolean).length ?? 0;
  const slotCount = deps.history().at(-1)?.slots.length ?? 0;
  for (const action of actions) {
    if (action.operation === 'add_cups') {
      if (action.dateIso && !deps.history().some((d) => d.dateKey === action.dateIso)) throw new Error('هذا اليوم غير موجود في سجل الماء');
      if (!action.dateIso || action.dateIso === today()?.dateKey) filled += action.cups;
    } else if (action.operation === 'undo_last') {
      if (filled < 1) throw new Error('لا يوجد كوب مسجل للتراجع عنه');
      filled -= 1;
    } else if (action.slotIndex >= slotCount) throw new Error('خانة الكوب غير موجودة');
  }
  for (const action of actions) {
    if (action.operation === 'add_cups') {
      for (let i = 0; i < action.cups; i += 1) {
        const ok = deps.logCup({ waterOpId: deps.newOpId(), ...(action.dateIso ? { dateKey: action.dateIso } : {}) });
        if (ok === false) throw new Error('تعذر حفظ كوب الماء');
      }
    } else if (action.operation === 'undo_last') {
      const index = newestCupIndex(today());
      if (index < 0) throw new Error('لا يوجد كوب مسجل للتراجع عنه');
      deps.toggleSlot(index);
    } else if (Boolean(today()?.slots[action.slotIndex]) !== action.done) {
      deps.toggleSlot(action.slotIndex);
    }
  }
}
