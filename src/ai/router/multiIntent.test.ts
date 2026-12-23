import { describe, expect, it } from 'vitest';
import { splitClauses, tierZeroTurn } from './multiIntent';
import { learnFromProposal } from './learnFromProposal';
import { getAiAccount } from '../memory/accountScope';

describe('splitClauses', () => {
  it.each([
    ['ضيف مهمة أشتري لبن وكمان صحيني الساعة 7 الصبح', 'ضيف مهمة أشتري لبن', 'صحيني الساعة 7 الصبح'],
    ['سجل كوباية مية وبعدين ابدأ تركيز 25 دقيقة', 'سجل كوباية مية', 'ابدأ تركيز 25 دقيقة'],
    ['ممكن تضيف مهمة أكلم أحمد وصحيني الساعة 7', 'ممكن تضيف مهمة أكلم أحمد', 'صحيني الساعة 7'],
    ['فكرني أكلم ماما، وكمان وشغل الدرع', 'فكرني أكلم ماما', 'شغل الدرع'],
    ['وضيف مهمة أشتري لبن وكمان صحيني الساعة 7', 'ضيف مهمة أشتري لبن', 'صحيني الساعة 7'],
    ['احجزلي ميعاد دكتور بكرة وكمان صحيني الساعة 7', 'احجزلي ميعاد دكتور بكرة', 'صحيني الساعة 7'],
  ])('splits "%s"', (text, first, second) => {
    expect(splitClauses(text)).toEqual([first, second]);
  });

  it.each([
    'ضيف مهمة أشتري عيش وكمان لبن',
    'ضيف مهمة أكلم الشركة وألغي الاشتراك',
    'ضيف مهمة أقرا الملف وبعدين أبدأ المشروع',
    'ضيف مهمة أكلم أحمد وخليها بكرة',
    'ضيف مهمة أقدم ورق الشغل وشغل البيت',
    'لو فضيت ضيف مهمة وكمان صحيني الساعة 7',
    'ضيف مهمة أشتري لبن وكمان متصحينيش',
    'تضيف مهمة وكمان صحيني الساعة 7؟',
    'ضيف مهمة أ وكمان صحيني الساعة 7 وبعدين ابدأ تركيز 25 دقيقة',
    'شربت كوباية',
    'ضيف مهمة أكلم أحمد وفكرني بيها الساعة 5 العصر',
    'سجل ميعاد دكتور بكرة الساعة 6 بالليل وفكرني قبلها بساعة',
    'ضيف مهمة أكلم أحمد وفكرني بكرة',
  ])('leaves "%s" whole', (text) => {
    expect(splitClauses(text)).toBeUndefined();
  });

  it('gives Tier-0 cards only when both halves have one', () => {
    const card = { text: 'x', pendingProposal: { actions: [], summaryAr: 'x', status: 'pending' as const } };
    const text = 'سجل كوباية مية وبعدين ابدأ تركيز 25 دقيقة';
    expect(tierZeroTurn(text, (part) => part === text ? undefined : card)?.more).toHaveLength(1);
    expect(tierZeroTurn(text, (part) => part === 'سجل كوباية مية' ? card : undefined)).toBeUndefined();
  });

  it('never learns a two-command phrase as one command', () => {
    const account = { ...getAiAccount(), uid: 'u1' };
    const command = { tool: 'confirmed_proposal', args: {} };
    expect(learnFromProposal(account, 'ضيف مهمة أشتري لبن وكمان صحيني الساعة 7', command, true)).toBeUndefined();
  });
});
