import type { PendingProposal, TaskActionProposal } from '../../types/dayrhythm';
import { addDaysIso } from '../../engines/hydration/hydrationDays';
import type { GeminiDayState } from '../localReadState';
import { retrieveRelevantMemories } from '../memoryStore';
import { restoreProposal, hasProposalPayload } from '../../services/geminiSanitizer/proposalPayload';
import type { LearnedCommand } from '../memory/aliasStore';
import { sanitizeFocusAction } from '../actions/focus';
import { formatMinutes12h } from '../../engines/prayer/formatting';

export interface LocalReply {
  text: string;
  pendingProposal?: PendingProposal;
}

function agendaReply(day: GeminiDayState, afterMin: unknown): LocalReply {
  const remaining = typeof afterMin === 'number';
  const blocks = day.blocks.filter((block) =>
    !block.deleted && (!block.dateIso || block.dateIso === day.dateIso) &&
    (!remaining || (!block.completed && (block.isAllDay || block.startMin + block.durationMin > afterMin))));
  blocks.sort((a, b) => Number(Boolean(b.isAllDay)) - Number(Boolean(a.isAllDay)) || a.startMin - b.startMin);
  if (!blocks.length) return { text: remaining ? 'مافيش مواعيد باقية في جدول النهارده.' : 'مافيش مواعيد محفوظة للنهارده.' };
  const lines = blocks.slice(0, 8).map((block) => {
    const time = block.isAllDay ? 'طول اليوم' : formatMinutes12h(block.startMin).replace(/^\d{2}:\d{2}/u, '\u2066$&\u2069');
    return `• ${time} · ${block.categoryAr}`;
  });
  if (blocks.length > lines.length) lines.push(`وفيه ${blocks.length - lines.length} كمان في الجدول.`);
  return { text: lines.join('\n') };
}

export function replyToCommand(
  command: LearnedCommand, day: GeminiDayState | undefined, logCup: (() => boolean) | undefined,
): LocalReply | undefined {
  const { tool, args } = command;
  if (tool === 'propose_hydration_actions' && args.operation === 'add_cups' && args.cups === 1 && logCup) {
    return { text: logCup() ? 'سجّلت كوباية مية.' : 'ما قدرتش أسجّل الكوباية دلوقتي.' };
  }
  if (tool === 'propose_task_actions' && args.operation === 'create' && typeof args.title === 'string') {
    const task = args as unknown as TaskActionProposal;
    const text = task.title === 'منبه' && task.scheduledDate && task.scheduledTime
      ? 'أضيف مهمة بتنبيه في المعاد ده؟ التنبيه بيتبع قواعد النوم والصمت في التطبيق.'
      : `أضيف مهمة «${task.title}»؟`;
    return { text, pendingProposal: { actions: [], taskActions: [task], summaryAr: text, status: 'pending' } };
  }
  if (tool === 'propose_focus_actions' && Array.isArray(args.focusActions) && args.focusActions.length === 1) {
    const action = sanitizeFocusAction(args.focusActions[0]);
    if (action?.operation !== 'start') return undefined;
    const text = `أبدأ جلسة تركيز ${action.minutes} دقيقة؟`;
    return { text, pendingProposal: { actions: [], focusActions: [action], summaryAr: text, status: 'pending' } };
  }
  if (tool === 'confirmed_proposal') {
    const text = 'تنفيذ الاختصار المحفوظ';
    const pendingProposal = restoreProposal({ ...args, summaryAr: text, status: 'pending' });
    if (pendingProposal && hasProposalPayload(pendingProposal)) return { text, pendingProposal };
  }
  if (tool === 'get_day' && typeof args.dateIso === 'string' && day?.dateIso === args.dateIso) {
    if (args.view === 'agenda') return agendaReply(day, args.afterMin);
    const titles = day.blocks.filter((block) => !block.deleted).slice(0, 8).map((block) => `• ${block.categoryAr}`);
    return { text: titles.length ? titles.join('\n') : 'مافيش مواعيد محفوظة لليوم ده.' };
  }
  if (tool === 'get_history' && args.metric === 'water' && typeof args.rangeDays === 'number' && day) {
    const from = addDaysIso(day.dateIso, 1 - args.rangeDays);
    const rows = day.hydrationHistory.filter((row) => row.dateKey >= from && row.dateKey <= day.dateIso);
    const cups = rows.reduce((total, row) => total + row.cupsLogged, 0);
    return { text: rows.length ? `في السجل ${cups} كوباية في الفترة دي.` : 'مافيش سجل مية للفترة دي.' };
  }
  if (tool === 'search_memory' && typeof args.query === 'string') {
    const rows = retrieveRelevantMemories(args.query, undefined, 5);
    return { text: rows.length ? rows.map(({ text }) => `• ${text}`).join('\n') : 'ما لقيتش حاجة في الذاكرة عن ده.' };
  }
  return undefined;
}
