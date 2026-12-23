import { normalizePhrase } from '../egyptian/normalize';
import type { TaskActionProposal } from '../../types/dayrhythm';
import { listNames, type LocalState } from './liveState';

const MOVE = /^(?:(?:ممكن|عايزك|عاوزك|لو سمحت|من فضلك) )*(?:و?ت?(?:انقل|نقل|حول)(?:لي)?|(?:غير|بدل) (?:ال)?(?:قائمه|قايمه))(?= |$) */u;
const LIST = '(?:ال)?(?:قائمه|قايمه|لسته|ليسته)';
const DESTINATION = new RegExp(` (?:الي |في |علي |ل ?)${LIST}(?= |$) *`, 'u');
const SOURCE = new RegExp(` من ${LIST} `, 'u');
const TASK = /^(?:ال)?(?:مهمه|تاسك)(?: |$)/u;
const listKey = (name: string) => normalizePhrase(name).replace(/^ال/u, '');

export function resolveTaskListMove(
  text: string, state: LocalState, namedList?: unknown,
): { task: TaskActionProposal } | { ask: string } | undefined {
  const clean = normalizePhrase(text);
  if (!MOVE.test(clean)) return undefined;
  const request = ` ${clean.replace(MOVE, '')}`;
  const destination = DESTINATION.exec(request);
  const taskName = (index: number) => request.slice(0, index).trim().replace(TASK, '');
  // Without "to the list", require the tool to identify that this is a list edit.
  if (!destination && !(typeof namedList === 'string' && namedList.trim())) return undefined;
  const implicit = destination ? [] : [...request.matchAll(/ (?:الي |في |ل ?)(?=\S)/gu)].filter((part) =>
    state.tasks.some((task) => !task.deleted && normalizePhrase(task.title) === taskName(part.index)));
  const separator = destination ?? (implicit.length === 1 ? implicit[0] : undefined);
  if (!separator) return { ask: 'محتاج أعرف اسم المهمة واسم القائمة بالظبط؟' };
  const [title, source] = taskName(separator.index).split(SOURCE);
  const matches = state.tasks.filter((task) => !task.deleted && normalizePhrase(task.title) === title
    && (!source || listKey(task.listId ?? 'عام') === listKey(source)));
  if (matches.length !== 1) {
    return { ask: matches.length ? `تقصد مهمة «${matches[0].title}» في أنهي قائمة؟` : 'محتاج أعرف اسم المهمة بالظبط؟' };
  }
  const target = request.slice(separator.index + separator[0].length);
  const lists = listNames(state).filter((name) => listKey(name) === listKey(target));
  if (lists.length !== 1) return { ask: 'محتاج أعرف اسم القائمة اللي هننقل المهمة ليها بالظبط؟' };
  const task = matches[0];
  return { task: { operation: 'update', title: task.title, taskId: task.id, taskListId: lists[0] } };
}
