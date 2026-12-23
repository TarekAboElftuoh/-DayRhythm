/** Finds the real item an edit is about: by the alias the model picked, checked against the user's own words. */
import { coverage, keywords } from './localText';
import type { ItemKind, LiveItem } from './liveState';

const NOUN: Record<ItemKind, string> = {
  event: 'المواعيد', task: 'المهام', habit: 'العادات', med: 'الأدوية', activity: 'الأنشطة', memory: 'الذاكرة',
};

export type Target = { item: LiveItem } | { ask: string };

export function findTarget(
  kind: ItemKind, request: { ref?: unknown; title?: unknown; text: string; dateIso?: string }, items: readonly LiveItem[],
): Target {
  const all = items.filter((item) => item.kind === kind);
  const title = typeof request.title === 'string' ? request.title : '';
  const score = (item: LiveItem) => Math.max(coverage(item.title, request.text), title ? coverage(item.title, title) * 0.9 : 0);
  const picked = all.find((item) => item.alias === request.ref || item.id === request.ref);
  const best = Math.max(0, ...all.map(score));
  // The model may point at the wrong row; a row whose name the user actually said wins.
  if (picked && score(picked) >= best) {
    const twins = all.filter((item) => item !== picked && item.title === picked.title && item.dateIso === request.dateIso);
    if (!request.dateIso || picked.dateIso === request.dateIso || !twins.length) return { item: picked };
    return { item: twins[0] };
  }
  let matches = best >= 0.34 ? all.filter((item) => score(item) === best) : [];
  const sameDay = matches.filter((item) => request.dateIso && item.dateIso === request.dateIso);
  if (sameDay.length) matches = sameDay;
  if (matches.length === 1) return { item: matches[0] };
  // Repeats of one event or a finished copy of a task: the list is sorted, so the first is the nearest open one.
  if (matches.length && matches.every((item) => item.title === matches[0].title)) return { item: matches[0] };
  if (matches.length) {
    const names = matches.slice(0, 3).map((item) => `«${item.title}»`).join(' ولا ');
    return { ask: `تقصد ${names}؟` };
  }
  const said = keywords(title).length ? ` «${title.trim()}»` : ' اللي تقصده';
  return { ask: `مش لاقي${said} في ${NOUN[kind]} عندك. اكتب الاسم زي ما هو في التطبيق.` };
}
