import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAiAccount, releaseAiAccount, switchAiAccount } from '../memory/accountScope';
import { learnFromProposal } from './learnFromProposal';
import { routeTierZero } from './aliasRouter';
import { replyToCommand } from './localReply';
import type { UserAlias } from '../memory/aliasStore';

vi.mock('../../firebase/core', () => ({ db: {} }));
vi.mock('../native/aiBridge', () => ({ aiSend: vi.fn() }));

const ctx = { timeZone: 'Africa/Cairo', nowMs: Date.parse('2026-12-22T12:10:00Z') };
const command = { tool: 'confirmed_proposal', args: { taskActions: [{ operation: 'create', title: 'تصليح الباب' }] } };
afterEach(releaseAiAccount);

describe('Tier-0 safety and learning', () => {
  it.each([
    'ايه الاخبار ؟', 'وانت ايه الاخبار ؟', 'اخبارك ايه', 'وإيه أخبارك؟', 'و أنت عامل إيه؟',
    'عامل ايه', 'الدنيا عاملة ايه', 'تمام', 'صباح الخير', 'مساء الخير', 'يسطا', 'هاي', 'ازيك يا باشا؟',
  ])('answers "%s" directly without a proposal', (text) => {
    const result = routeTierZero(text, ctx);
    expect(result).toMatchObject({ kind: 'command', command: { tool: 'greeting' } });
    if (result.kind !== 'command') return;
    expect(replyToCommand(result.command, undefined, undefined)).toEqual({
      text: expect.stringMatching(/الحمد لله|أهلاً|تمام|صباح (?:النور|الفل)|مساء (?:النور|الفل)/u),
    });
  });

  it.each(['ايه اخبار سعر الدولار', 'اخر اخبار مصر', 'اخبار الاهلي', 'اخبار الطقس النهارده', 'هاي سجل كوباية مية'])(
    'leaves "%s" to the regular route', (text) => expect(routeTierZero(text, ctx)).toEqual({ kind: 'miss' }),
  );

  it('prefers an exact normalized alias and declines near matches', () => {
    const alias: UserAlias = {
      id: 'one', phrase: 'كلم الورشة', norm: 'كلم الورشه', source: 'confirmed', uses: 2, createdAt: 1, updatedAtMs: 2, ...command,
    };
    expect(routeTierZero('كَلِّم الورشة!', ctx, [alias])).toEqual({ kind: 'command', command, aliasId: 'one' });
    expect(routeTierZero('كلمت الورشة', ctx, [alias])).toEqual({ kind: 'miss' });
  });

  it('matches one cup, refuses uncertain doses and keeps task anchors in card arguments', () => {
    expect(routeTierZero('شربت كوباية', ctx)).toMatchObject({ kind: 'command', command: { args: { cups: 1 } } });
    expect(routeTierZero('مش شربت كوباية', ctx)).toEqual({ kind: 'miss' });
    expect(routeTierZero('شربت كوباية ولو سمحت ضيف كوبايتين', ctx)).toEqual({ kind: 'miss' });
    expect(routeTierZero('خدت الحباية', ctx)).toEqual({ kind: 'miss' });
    expect(routeTierZero('ضيف مهمة قراءة بعد العصر', ctx)).toMatchObject({
      kind: 'command', command: { tool: 'propose_task_actions', args: { title: 'قراءة', prayerAnchor: { ref: 'asr', edge: 'after', offsetMin: 0 } } },
    });
    expect(routeTierZero('ضيف مهمة قراءة الساعة 9', ctx)).toMatchObject({ kind: 'ask' });
  });

  it('offers aliases after two equal confirmations and styles for a correction or edit', () => {
    switchAiAccount('owner', () => () => undefined);
    const owner = getAiAccount();
    expect(learnFromProposal(owner, 'الورشة', command)).toBeUndefined();
    expect(learnFromProposal(owner, 'الورشة', command)).toMatchObject({ kind: 'alias', command });
    expect(learnFromProposal(owner, 'لأ قصدي الباب', command)).toMatchObject({ kind: 'correction' });
    expect(learnFromProposal(owner, 'الباب', command, true)).toMatchObject({ kind: 'edit' });
    const fixed = { ...command, args: { taskActions: [{ scheduledDate: '2026-12-22' }] } };
    expect(learnFromProposal(owner, 'بكره', fixed)).toBeUndefined();
    expect(learnFromProposal(owner, 'بكره', fixed)).toBeUndefined();
    switchAiAccount('other', () => () => undefined);
    expect(learnFromProposal(owner, 'الورشة', command)).toBeUndefined();
    expect(learnFromProposal(getAiAccount(), 'الورشة', command)).toBeUndefined();
  });
});
