/** Runs a read tool the model picked, on the same handlers Gemini uses, and words the result in Arabic. */
import { validateAndNormalizeSettingsPatch } from '../../utils/settingsPatchValidator';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { normalizePhrase } from '../egyptian/normalize';
import { retrieveRelevantMemories } from '../memoryStore';
import { runDirectAction } from '../registry';
import type { LocalReply } from '../router/localReply';
import { readContextOf, settingsNow, todayOf, type LocalState } from './liveState';
import { answerHistory, answerQuestion } from './readAnswer';
import { namedSettings, settingLabel, settingsFor } from './settingsKeys';
import { readWhen } from './localWhen';

const SHOWN: Record<string, string> = { true: 'مفعّل', false: 'مقفول', '': 'مش متحدد' };

/** The same wording the settings card uses, when the value has one. */
function shownValue(key: string, value: unknown): string {
  const probe = validateAndNormalizeSettingsPatch({ ...DEFAULT_LIFE_PROFILE, [key]: undefined } as typeof DEFAULT_LIFE_PROFILE, { [key]: value });
  const shown = probe.diffs.find((diff) => diff.key === key)?.afterDisplay;
  return shown ?? SHOWN[String(value)] ?? (Array.isArray(value) ? value.join('، ') : typeof value === 'object' ? '' : String(value));
}

export async function answerRead(
  tool: string, args: Record<string, unknown>, text: string, state: LocalState, nowMs: number,
): Promise<LocalReply | undefined> {
  const today = todayOf(state, nowMs);
  if (tool === 'get_day' || tool === 'get_live_status') {
    // The user's own day word wins over a date the model worked out.
    const said = readWhen(text, state, nowMs).dateIso;
    const dateIso = tool === 'get_day' ? said ?? (typeof args.dateIso === 'string' ? args.dateIso : today) : today;
    const topics = tool === 'get_day' ? ['day' as const] : ['alert' as const, 'focus' as const, 'shield' as const, 'water' as const];
    const answer = answerQuestion({ topics, dateIso, anyDate: false }, text, state, nowMs);
    return answer ? { text: answer } : undefined;
  }
  if (tool === 'search_memory') {
    const query = String(args.query ?? '');
    const legacy = (state.memories ?? []).map(({ id, ruleText, source }) => ({ id, ruleText, source: source ?? 'user' as const }));
    const rows = retrieveRelevantMemories(query, undefined, 5, legacy);
    return { text: rows.length ? rows.map((row) => `• ${row.text}`).join('\n') : 'ما لقيتش حاجة في الذاكرة عن ده.' };
  }
  const result = await runDirectAction({ name: tool, args }, readContextOf(state, nowMs));
  if (tool === 'get_history') {
    const answer = answerHistory(result, today);
    return answer ? { text: answer } : undefined;
  }
  const leaf = String((result as { path?: unknown } | undefined)?.path ?? '').split('.').at(-1) ?? '';
  return { text: answerSetting([leaf, ...namedSettings(text)], state) ?? 'الإعداد ده مش ظاهر عندي. بصّ عليه في شاشة الإعدادات.' };
}

/** «حد الشحن: 90%» for the first of these keys that has a value. */
export function answerSetting(keys: readonly string[], state: LocalState): string | undefined {
  const now = settingsNow(state);
  for (const key of keys) {
    const shown = now[key] === undefined || now[key] === null ? '' : shownValue(key, now[key]);
    if (shown && settingLabel(key) !== key) return `${settingLabel(key).split(/ (?:HH|YYYY|0=|50-)/u)[0]}: ${shown}.`;
  }
  return undefined;
}

const OWN = /(?:^| )(?:عندي|بتاعي|بتاعتي|الحالي|دلوقتي|التطبيق|اعدادات|متظبط|متظبطه|مفعل|مفعله|شغال|شغاله|وزني|طولي)(?= |$)/u;
/** "وزني كام؟" and "حد الشحن عندي كام؟": answered from the saved settings, without the model. */
export function answerSettingQuestion(text: string, state: LocalState): string | undefined {
  const clean = normalizePhrase(text);
  if (!OWN.test(clean) || !(/[?؟]/u.test(text) || /(?:^| )(?:ايه|كام|امتي|هل)(?= |$)/u.test(clean))) return undefined;
  return clean.split(' ').length <= 8 && !settingsFor(text, clean.replace(/(?:^| )(?:وزني|طولي|اعدادات)(?= |$)/gu, ' ')).length
    ? answerSetting(namedSettings(text), state) : undefined;
}
