import { describe, expect, it, vi } from 'vitest';
import { confidentTool, createSemanticRouter, rankTools } from './semanticRouter';
import { buildSlots, type SlotContext } from './slotBuilders';
import type { Embed } from '../local/embedClient';

const context: SlotContext = {
  nowMs: Date.parse('2026-12-22T12:10:00Z'), timeZone: 'Africa/Cairo',
  runtime: { activeAlert: { occurrenceKey: 'k1', title: 'ميه' }, pomodoro: { isRunning: true } as never },
};
const item = (tool: string, text: string, ctx = context) => {
  const command = buildSlots(tool, text, ctx);
  return command && Object.values(command.args)[0];
};

describe('semantic ranking', () => {
  const seeds = [{ text: 'a', tool: 'one' }, { text: 'b', tool: 'two' }, { text: 'c', tool: 'one' }];
  const vectors = [[1, 0], [0, 1], [0.6, 0.8]];

  it('scores each tool by its best seed and needs both score and margin', () => {
    const ranked = rankTools([1, 0], seeds, vectors);
    expect(ranked).toEqual([{ tool: 'one', score: 1 }, { tool: 'two', score: 0 }]);
    expect(confidentTool(ranked, { score: 0.9, margin: 0.1, llmFloor: 0 })).toBe('one');
    expect(confidentTool(ranked, { score: 0.9, margin: 2, llmFloor: 0 })).toBeUndefined();
    expect(confidentTool(rankTools([0.5, 0.5], seeds, vectors), { score: 0.9, margin: 0, llmFloor: 0 })).toBeUndefined();
  });

  it('embeds seeds as passages once and the turn as a query', async () => {
    const embed = vi.fn<Embed>(async (texts) => texts.map((t) => (t === 'b' ? [0, 1] : [1, 0])));
    const router = createSemanticRouter(embed, `test-${Math.random()}`, async () => seeds);
    expect((await router.rank('b'))[0].tool).toBe('two');
    await router.rank('a');
    expect(embed.mock.calls.map((call) => call[1])).toEqual(['passage', 'query', 'query']);
  });

  it('returns nothing and retries later when the engine fails', async () => {
    const embed = vi.fn<Embed>(async () => undefined);
    const router = createSemanticRouter(embed, `test-${Math.random()}`, async () => seeds);
    expect(await router.rank('a')).toEqual([]);
    await router.rank('a');
    expect(embed).toHaveBeenCalledTimes(2);
  });
});

describe('Tier-1 slots come from the words said', () => {
  it.each([
    ['propose_alarm_actions', 'خلاص سكّت المنبه', { operation: 'dismiss_active', occurrenceKey: 'k1' }],
    ['propose_alarm_actions', 'أجّله عشر دقايق', { operation: 'snooze_active', occurrenceKey: 'k1', minutes: 10 }],
    ['propose_alarm_actions', 'snooze rob3 sa3a', { operation: 'snooze_active', occurrenceKey: 'k1', minutes: 15 }],
    ['propose_alarm_actions', 'اقفل كل التنبيهات اللي شغالة', { operation: 'dismiss_all' }],
    ['propose_focus_actions', 'وقف التايمر ثواني', { operation: 'pause' }],
    ['propose_focus_actions', 'kammel el focus', { operation: 'resume' }],
    ['propose_focus_actions', 'زودني خمس دقايق كمان', { operation: 'extend5' }],
    ['propose_focus_actions', 'ebda2 focus 50 de2ee2a', { operation: 'start', minutes: 50 }],
    ['propose_shield_actions', 'sha8al el screen shield', { operation: 'enable' }],
    ['propose_shield_actions', 'وقف الدرع ساعة', { operation: 'snooze', minutes: 60 }],
    ['propose_hydration_actions', 'sherebt 3 kobayat', { operation: 'add_cups', cups: 3 }],
    ['propose_hydration_actions', 'لا رجّع آخر كوباية، ضغطت غلط', { operation: 'undo_last' }],
  ])('%s: %s', (tool, text, expected) => expect(item(tool, text)).toEqual([expected]));

  it.each([
    ['propose_hydration_actions', 'مش عايز أشرب مية دلوقتي'],
    ['propose_hydration_actions', 'شربت إزازتين'],
    ['propose_shield_actions', 'el shield sha8al wala la2?'],
    ['propose_shield_actions', 'متشغلش الدرع'],
    ['propose_focus_actions', 'وقف تذكير المية'],
    ['propose_alarm_actions', 'امسح كل حاجة'],
    ['get_day', 'عندي مكالمة مع العميل كمان ساعة ونص'],
    ['propose_calendar_actions', 'الغي اجتماع بكرا'],
  ])('misses %s: %s', (tool, text) => expect(buildSlots(tool, text, context)).toBeUndefined());

  it('needs a live alert or session, and reads the asked day', () => {
    const idle = { ...context, runtime: undefined };
    expect(buildSlots('propose_alarm_actions', 'أجّله عشر دقايق', idle)).toBeUndefined();
    expect(buildSlots('propose_focus_actions', 'وقف التايمر', idle)).toBeUndefined();
    expect(buildSlots('get_day', 'عندي إيه بكرا؟', context)).toEqual({ tool: 'get_day', args: { dateIso: '2026-12-23' } });
  });
});
