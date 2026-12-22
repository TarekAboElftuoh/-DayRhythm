import type { PendingProposal, TaskActionProposal } from '../../types/dayrhythm';
import { addDaysIso } from '../../engines/hydration/hydrationDays';
import type { GeminiDayState } from '../localReadState';
import { retrieveRelevantMemories } from '../memoryStore';
import { restoreProposal, hasProposalPayload } from '../../services/geminiSanitizer/proposalPayload';
import type { LearnedCommand } from '../memory/aliasStore';

export interface LocalReply {
  text: string;
  pendingProposal?: PendingProposal;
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
    const text = `أضيف مهمة «${task.title}»؟`;
    return { text, pendingProposal: { actions: [], taskActions: [task], summaryAr: text, status: 'pending' } };
  }
  if (tool === 'confirmed_proposal') {
    const text = 'تنفيذ الاختصار المحفوظ';
    const pendingProposal = restoreProposal({ ...args, summaryAr: text, status: 'pending' });
    if (pendingProposal && hasProposalPayload(pendingProposal)) return { text, pendingProposal };
  }
  if (tool === 'get_day' && typeof args.dateIso === 'string' && day?.dateIso === args.dateIso) {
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
