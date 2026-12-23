import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_HELP, asksForHelp } from '../router/appHelp';
import { matchCommandPatterns } from '../router/commandPatterns';
import { replyToCommand } from '../router/localReply';
import { getLocalBrain } from './localBrain';
import { guardChatReply, withoutRepeats } from './localChat';
import { completeRequest } from './localFollowUp';
import { MAX_PROMPT_CHARS } from './localPrompt';
import { refreshLocalPacks } from './localPacks';
import { chooseTools } from './localTools';
import { dropProtected, localSettingsProperties } from './settingsKeys';
import { buildLocalSchema } from './toolJsonSchema';
import { getAction } from '../registry';
import { fakeEngine, NOW, state, TODAY, TOMORROW, type Prompt } from './localTestState';
import type { PersistedChatMessage } from '../../types/dayrhythm';

let prompts: Prompt[];
let output: (prompt: Prompt) => string;
const ask = (text: string, live = state) =>
  getLocalBrain({ ...live, text, chat: [] })?.answer?.(new AbortController().signal);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  output = () => '{"tool":"none"}';
  const engine = fakeEngine((prompt) => ({ deltaText: output(prompt) }));
  prompts = engine.prompts;
  vi.stubGlobal('window', engine.window);
  await refreshLocalPacks();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('read-only questions', () => {
  it.each([
    ['ورايا إيه النهارده؟', ['دفع فاتورة النت', 'كونكور', '3 من 9'], ['مراجعة العقد']],
    ['عندي إيه بكرة؟', ['اجتماع الشغل', '11:00', 'مراجعة العقد'], ['دفع فاتورة النت']],
    ['عندي مهام إيه في قائمة الشغل؟', ['مراجعة العقد'], ['دفع فاتورة النت', 'مراجعة الميزانية']],
    ['شربت كام كوباية؟', ['3 من 9', 'فاضل 6'], []],
    ['إيه عاداتي النهارده؟', ['قراءة', 'مشي · موقوفة', 'أذكار'], []],
    ['أخدت الكونكور؟', ['كونكور', 'لسه', '12 جرعة'], []],
    ['المغرب الساعة كام؟', ['المغرب', '05:00'], ['الفجر']],
    ['في جلسة تركيز شغالة ولا إيه؟', ['مافيش جلسة تركيز'], []],
    ['حد الشحن عندي كام؟', ['80%'], []],
  ])('answers "%s" from live state without the model or a card', async (text, shown, hidden) => {
    const reply = await ask(text);
    for (const part of shown) expect(reply?.text).toContain(part);
    for (const part of hidden) expect(reply?.text).not.toContain(part);
    expect(reply?.pendingProposal).toBeUndefined();
    expect(prompts).toEqual([]);
  });

  it.each([['عندي شغل إيه النهارده؟', 'دفع فاتورة النت'], ['إيه المهام غير المكتملة؟', 'مراجعة العقد']])(
    'reads "%s", where a word only looks like a command', async (text, shown) => {
      const reply = await ask(text);
      expect(reply?.text).toContain(shown);
      expect(reply?.pendingProposal).toBeUndefined();
      expect(prompts).toEqual([]);
    });

  it.each(['عندي شغل كتير النهارده', 'أنا مرهق، نظّم باقي يومي وخفف المهام غير الضرورية', 'المواعيد كتير والشغل متعب', 'اتأخرت بسبب شغل البيت'])(
    'lets the model decline "%s"', async (text) => {
      expect(chooseTools(text).certain).toBe(false);
      expect(chooseTools(text).settings).toEqual([]);
      await ask(text);
      expect(JSON.stringify(prompts[0].jsonSchema)).toContain('"none"');
    });

  it('still takes the same words as commands where they are commands', () => {
    for (const text of ['شغل درع الشاشة', 'ممكن تشغل درع الشاشة', 'غير ميعاد الاجتماع', 'لو سمحت سجل كوباية مية', 'ممكن تغير اسم المهمة']) {
      expect(chooseTools(text).certain, text).toBe(true);
    }
    expect(chooseTools('غير وقت نومي').settings).toContain('bedtime24');
  });

  it('does not call a day free when its data is missing', async () => {
    const reply = await ask('ورايا إيه النهارده؟', { ...state, day: undefined, settingsSnapshot: undefined });
    expect(reply?.text).not.toContain('فاضي');
  });

  it('gives free chat the same live state', async () => {
    output = () => 'ابدأ بفاتورة النت.';
    expect(await ask('تنصحني أبدأ بإيه من مهامي؟')).toEqual({ text: 'ابدأ بفاتورة النت.' });
    const system = prompts[0].messages[0].content;
    for (const part of ['دفع فاتورة النت', 'اجتماع الشغل', 'كونكور', 'شرب 3 من 9', TOMORROW]) expect(system).toContain(part);
    expect(system).not.toContain('task-net');
  });

  it('keeps the prompt inside the 4096-token window with a very full app', async () => {
    const many = { ...state, tasks: [...state.tasks, ...Array.from({ length: 300 }, (_, i) => ({ id: `x${i}`, title: `مهمة طويلة الاسم جدًا للتجربة رقم ${i}`, scheduledDate: TODAY }))] };
    await ask('بص على موضوع مراجعة العقد وظبطه', many);
    expect(prompts.length).toBeGreaterThan(0);
    for (const { messages, jsonSchema } of prompts) {
      expect(messages.reduce((sum, { content }) => sum + content.length, 0)).toBeLessThanOrEqual(MAX_PROMPT_CHARS);
      expect(JSON.stringify(jsonSchema).length).toBeLessThanOrEqual(16_384);
      expect(messages.length).toBeLessThanOrEqual(32);
    }
    // The task the message names survives the trimming.
    expect(prompts[0].messages.at(-1)?.content).toContain('مراجعة العقد');
  });
});

describe('prayer times and medicine stay protected', () => {
  it('has no way to express a prayer change', () => {
    const everything = JSON.stringify(buildLocalSchema(['update_app_settings', 'propose_profile_updates']));
    expect(everything).not.toMatch(/adhanMinutes|prayerDurations|prayerSilenceMinutes|fajrSilenceMinutes|currentLat/u);
    expect(dropProtected({ prayerDurations: { fajr: 30 }, adhanMinutes: 1, weightKg: 80, travelState: { active: true, lat: 1 } }))
      .toEqual({ weightKg: 80, travelState: { active: true } });
  });

  it('still reaches every other setting Gemini can change', () => {
    const gemini = ['update_app_settings', 'propose_profile_updates'].flatMap((tool) => {
      const { properties } = getAction(tool)!.schema as { properties: Record<string, { properties?: object }> };
      return Object.keys(properties.patch?.properties ?? properties);
    });
    const local = new Set(Object.keys(localSettingsProperties()));
    expect(gemini.filter((key) => key !== 'summaryAr' && !local.has(key)).sort())
      .toEqual(['currentCityName', 'currentLat', 'currentLng', 'currentTimeZone', 'prayerDurations', 'prayerDurations']);
  });

  it.each(['خلي صلاة الفجر 45 دقيقة', 'غير ميعاد العصر', 'قدم أذان المغرب'])('refuses "%s" without the model', async (text) => {
    const reply = await ask(text);
    expect(reply?.text).toContain('ثابتة');
    expect(reply?.pendingProposal).toBeUndefined();
    expect(prompts).toEqual([]);
  });

  it.each(['أجل العشا مع أحمد ساعة', 'غير ميعاد العشا مع سارة'])('knows dinner from the prayer in "%s"', async (text) => {
    expect((await ask(text))?.text).not.toContain('ثابتة');
    expect(prompts.length).toBeGreaterThan(0);
  });

  it('spells out a saved shortcut before it is approved', () => {
    const args = { actions: [{ operation: 'create', title: 'اجتماع', dateIso: '2027-03-04', startTime24: '15:00', durationMinutes: 30 }] };
    const card = replyToCommand({ tool: 'confirmed_proposal', args }, undefined, undefined)?.pendingProposal;
    expect(card?.summaryAr).toMatch(/اجتماع.*4 مارس.*03:00/u);
  });

  it('ignores a prayer patch the model smuggles in', async () => {
    output = () => '{"tool":"update_app_settings","args":{"patch":{"prayerDurations":{"fajr":30}}}}';
    expect((await ask('ظبط إعدادات الصيام'))?.pendingProposal).toBeUndefined();
  });

  it('strips a prayer change out of a saved shortcut', () => {
    const diffs = [{ key: 'prayerDurations.fajr', labelAr: '', beforeDisplay: '', afterDisplay: '' }];
    const patch = { prayerDurations: { fajr: 30 } };
    expect(replyToCommand({ tool: 'confirmed_proposal', args: { profileUpdates: patch, settingsPatchProposal: { patch, diffs } } }, undefined, undefined))
      .toBeUndefined();
  });

  it('drops a dose time nobody said', async () => {
    output = () => '{"tool":"propose_medication_actions","args":{"medicationActions":[{"operation":"add","name":"أوميجا","time24":"08:00"}]}}';
    const card = (await ask('ضيف دوا أوميجا'))?.pendingProposal;
    expect(card?.medicationActions?.[0].time24).toBeUndefined();
    expect(card?.summaryAr).toContain('من غير ميعاد ثابت');
  });
});

describe('capabilities, persona and follow-ups', () => {
  it.each(['بتقدر تعمل ايه', 'بتقدر تعمل ايه في البرنامج دا', 'بتعرف تعمل ايه في البرنامج دا', 'تساعدني ازاي', 'انت تقدر تعمل إيه؟'])(
    'explains the app for "%s"', (text) => {
      const hit = matchCommandPatterns(text, { nowMs: NOW.valueOf(), timeZone: state.timeZone });
      expect(hit).toMatchObject({ kind: 'command', command: { tool: 'app_help' } });
      expect(hit.kind === 'command' && replyToCommand(hit.command, undefined, undefined)).toEqual({ text: APP_HELP });
    });

  it('names every feature and leaves other questions alone', () => {
    for (const part of ['المهام', 'التقويم', 'العادات', 'الأدوية', 'المية', 'التركيز', 'المنبه', 'درع الشاشة', 'الهوايات', 'إعدادات', 'توافق']) expect(APP_HELP).toContain(part);
    expect(['هعمل ايه بكرة', 'ممكن تعمل مهمة', 'عامل ايه'].filter(asksForHelp)).toEqual([]);
  });

  it('never shows a cold line or a loop', () => {
    expect(guardChatReply('ازيك', 'مش عايز أكون صديق.')).not.toContain('صديق');
    expect(withoutRepeats('أنا معاك. أنا معاك. قولّي عايز إيه.')).toBe('أنا معاك. قولّي عايز إيه.');
    expect(withoutRepeats('تمام تمام تمام تمام')).toBe('تمام');
  });

  it('asks for approval even for one cup of water', () => {
    const reply = replyToCommand({ tool: 'propose_hydration_actions', args: { operation: 'add_cups', cups: 1 } }, undefined, undefined);
    expect(reply?.pendingProposal).toMatchObject({ status: 'pending', hydrationActions: [{ operation: 'add_cups', cups: 1 }] });
  });

  it('joins a short answer to the question before it', () => {
    const talk = (request: string, question: string, extra: Partial<PersistedChatMessage> = {}): PersistedChatMessage[] => [
      { id: 'u', role: 'user', mode: 'chat', text: request }, { id: 'm', role: 'model', mode: 'chat', provider: 'local', text: question, ...extra }];
    expect(completeRequest(talk('ضيف دوا أوميجا الساعة 8 كل يوم', 'الساعة 8 الصبح ولا بالليل؟'), 'بالليل')).toBe('ضيف دوا أوميجا الساعه 8 بالليل كل يوم');
    expect(completeRequest(talk('احجز ميعاد مع الدكتور بكرة', 'محتاج أعرف الميعاد الساعة كام؟'), 'الساعة 7 بالليل')).toBe('احجز ميعاد مع الدكتور بكرة الساعة 7 بالليل');
    const card = { pendingProposal: { summaryAr: '', actions: [], status: 'pending' as const } };
    expect(completeRequest(talk('ضيف مهمة أكلم أحمد بكرة', 'راجع', card), 'خليها يوم الجمعة')).toBe('ضيف مهمة أكلم أحمد يوم الجمعة');
    expect(completeRequest(talk('ازيك', 'الحمد لله تمام! إنت عامل إيه؟'), 'تمام')).toBeUndefined();
    expect(completeRequest(talk('ضيف دوا', 'محتاج أعرف الاسم إيه؟'), 'وريني جدولي')).toBeUndefined();
    expect(completeRequest(talk('عدل مهمة العقد', 'محتاج أعرف أعدّل فيها إيه بالظبط؟'), 'رجع مهمة النت لبكرة')).toBeUndefined();
  });

  it('offers only the tools and settings a message needs', () => {
    expect(chooseTools('خلي حد شحن البطارية 85')).toMatchObject({ settings: expect.arrayContaining(['phoneChargeLimitPct']), certain: false });
    expect(chooseTools('زهقان اوي النهارده').tools).not.toContain('propose_hydration_actions');
    expect(chooseTools('سجل كوباية مية').tools).toContain('propose_hydration_actions');
    expect(chooseTools('سجل كوباية مية').tools.length).toBeLessThan(6);
  });
});
