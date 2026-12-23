import type { DayActionProposal } from '../../types/rhythm/aiActions';
import { clampCascadeShift } from '../../engines/rhythm/cascadeShift';
import { actionTool, intIn, isRecord } from './common';

export const DAY_TOOL = actionTool('propose_day_actions', 'اقترح تعديلًا واحدًا لليوم بعد الموافقة.', 'dayActions', {
  operation: { type: 'STRING', enum: ['shift_day', 'auto_place', 'move_item', 'complete_block', 'delete_block', 'restore_block', 'undo_last'] },
  minutes: { type: 'INTEGER', description: 'من 5 إلى 120 دقيقة بخطوات 5' },
  overflow: { type: 'STRING', enum: ['tray', 'tomorrow'] },
  itemIds: { type: 'ARRAY', items: { type: 'STRING' } },
  itemId: { type: 'STRING' }, blockId: { type: 'STRING' },
  time24: { type: 'STRING' }, durationMin: { type: 'INTEGER' },
});

const locked = new Set(['adhanMinutes', 'prayerDurations', 'prayerSilenceMinutes', 'fajrSilenceMinutes', 'oneTimeSilenceMinutes']);
export function hasPrayerMutation(value: unknown): boolean {
  return value !== null && typeof value === 'object' &&
    Object.entries(value).some(([key, child]) => locked.has(key) || hasPrayerMutation(child));
}

const validId = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && !/^(locked_|prayer[_:-]|adhan[_:-])/i.test(v);

export function sanitizeDayAction(raw: unknown): DayActionProposal | null {
  if (!isRecord(raw)) return null;
  const { operation, minutes, overflow, itemIds, itemId, time24, durationMin, blockId } = raw;
  const only = (...keys: string[]) => Object.keys(raw).every(k => k === 'operation' || keys.includes(k));
  switch (operation) {
    case 'shift_day':
      return only('minutes', 'overflow') && intIn(minutes, 1, Number.MAX_SAFE_INTEGER) && (overflow === 'tray' || overflow === 'tomorrow')
        ? { operation, minutes: clampCascadeShift(minutes), overflow } : null;
    case 'auto_place':
      if (!only('itemIds')) return null;
      if (itemIds === undefined) return { operation };
      return Array.isArray(itemIds) && itemIds.length && itemIds.every(validId) && new Set(itemIds).size === itemIds.length
        ? { operation, itemIds } : null;
    case 'move_item':
      if (!only('itemId', 'time24', 'durationMin') || !validId(itemId) || typeof time24 !== 'string'
        || !/^([01]\d|2[0-3]):[0-5][05]$/.test(time24)) return null;
      if (durationMin === undefined) return { operation, itemId, time24 };
      return intIn(durationMin, 5, 1440) && durationMin % 5 === 0 ? { operation, itemId, time24, durationMin } : null;
    case 'complete_block': case 'delete_block': case 'restore_block':
      return only('blockId') && validId(blockId) ? { operation, blockId } : null;
    case 'undo_last': return only() ? { operation } : null;
    default: return null;
  }
}
