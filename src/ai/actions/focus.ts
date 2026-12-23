import { hasPrayerMutation } from './day';
import type { FocusActionProposal, FocusResetAction } from '../../types/rhythm/aiActions';
import type { ActiveSanctuaryState, PomodoroState } from '../../types/dayrhythm';
import type { FocusBlockOption } from '../../engines/focus/focusBlocks';
import { isBlockingFocusSanctuary } from '../../engines/focus/focusSanctuary';
import { actionTool, intIn, isRecord, parseAll } from './common';

export const FOCUS_TOOL = actionTool('propose_focus_actions', 'بدء أو إيقاف أو استئناف أو تمديد أو إنهاء جلسة تركيز. إجراء واحد في كل مرة.', 'focusActions', {
  operation: { type: 'STRING', enum: ['start', 'pause', 'resume', 'extend5', 'finish'] },
  minutes: { type: 'INTEGER', description: 'مع start: من 5 إلى 180.' },
  blockId: { type: 'STRING', description: 'مع start: معرف كتلة من get_live_status (اختياري).' },
});

export function sanitizeFocusAction(raw: unknown): FocusActionProposal | null {
  if (!isRecord(raw) || hasPrayerMutation(raw)) return null;
  const { operation, minutes, blockId } = raw;
  if (operation === 'pause' || operation === 'resume' || operation === 'extend5' || operation === 'finish') return { operation };
  if (operation !== 'start' || !intIn(minutes, 5, 180)) return null;
  return { operation, minutes, ...(typeof blockId === 'string' && blockId ? { blockId } : {}) };
}

// Keep the registered parser on its published union until the confirmation UI supports this operation.
export function sanitizeFocusProposal(raw: unknown): FocusActionProposal | FocusResetAction | null {
  if (isRecord(raw) && raw.operation === 'reset') {
    return Object.keys(raw).length === 1 ? { operation: 'reset' } : null;
  }
  return sanitizeFocusAction(raw);
}

export interface FocusDeps {
  controller: () => {
    blocks: FocusBlockOption[];
    startFocus: (block: FocusBlockOption | null, minutes: number) => void;
    toggleRun: (block: FocusBlockOption | null) => void;
    extend5: () => void;
    resetFocus?: () => void;
    completeFocus: () => void;
  } | undefined;
  pomodoro: () => PomodoroState;
  sanctuary: () => ActiveSanctuaryState;
}

export function executeFocusActions(items: readonly unknown[], deps: FocusDeps): void {
  const actions = parseAll(items, sanitizeFocusProposal, 'إجراء تركيز غير صالح');
  // State only updates on the next render, so a second action would read stale values.
  if (actions.length !== 1) throw new Error('إجراء تركيز واحد في كل مرة');
  const [action] = actions;
  const controller = deps.controller();
  if (!controller) throw new Error('التركيز غير متاح الآن');
  const pomodoro = deps.pomodoro();
  const paused = !pomodoro.isRunning && pomodoro.focusSession?.phase === 'paused';
  const assertNoSanctuary = () => {
    const sanctuary = deps.sanctuary();
    if (isBlockingFocusSanctuary(sanctuary.type)) throw new Error(`وقت ${sanctuary.labelAr} نشط الآن`);
  };
  if (action.operation === 'start') {
    assertNoSanctuary();
    if (pomodoro.isRunning) throw new Error('توجد جلسة تركيز تعمل الآن');
    const block = action.blockId ? controller.blocks.find((b) => b.blockId === action.blockId) : null;
    if (block === undefined) throw new Error('كتلة التركيز غير موجودة');
    controller.startFocus(block, action.minutes);
  } else if (action.operation === 'pause') {
    if (!pomodoro.isRunning) throw new Error('لا توجد جلسة تعمل لإيقافها');
    controller.toggleRun(null);
  } else if (action.operation === 'resume') {
    if (!paused) throw new Error('لا توجد جلسة متوقفة لاستئنافها');
    assertNoSanctuary();
    controller.toggleRun(null);
  } else {
    if (!pomodoro.isRunning && !paused) throw new Error('لا توجد جلسة تركيز نشطة');
    if (action.operation === 'extend5') controller.extend5();
    else if (action.operation === 'reset') {
      if (!controller.resetFocus) throw new Error('إعادة الضبط غير متاحة');
      controller.resetFocus();
    } else controller.completeFocus();
  }
}
