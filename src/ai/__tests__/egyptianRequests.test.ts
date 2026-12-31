/**
 * Model replies are mocked: these prove parsing, guards and dispatch, not that Gemini understands the phrase.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractPendingProposalFromFunctionCalls } from '../../services/geminiSanitizer/proposalExtractor';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { isMedActiveOn } from '../../engines/rhythm/medDayContext';
import type { MedicationItem } from '../../types/dayrhythm';
import { classifyLane } from '../laneIntent';
import { runToolLoop, type GeminiModelPart } from '../toolLoop';
import { busyPayload, NOW, TODAY } from './fixtures';

const call = (name: string, args: Record<string, unknown>) => ({ name, args: { summaryAr: 'ملخص', ...args } });
const extract = (...calls: ReturnType<typeof call>[]) => extractPendingProposalFromFunctionCalls(calls, {
  guardContext: { lifeProfile: DEFAULT_LIFE_PROFILE, todayIso: TODAY, timeZone: 'Africa/Cairo' },
});

beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
afterEach(() => { vi.useRealTimers(); });

describe('Egyptian and mixed requests stay in the chat lane, which has the tools', () => {
  it.each([
    'أجّل كل حاجة بعد العصر نص ساعة', 'فضيلي ساعة قبل المغرب', 'ضيفلي مضاد حيوي كل 8 ساعات لمدة 5 أيام',
    'وقّف عادة الجيم يومين', 'امسح meeting بكرة وضيف task جديدة وأجّل الجيم', 'bokra ba3d el3asr ضيف مهمه',
  ])('%s', (text) => expect(classifyLane(text)).toBe('chat'));
});

describe('mocked model replies', () => {
  it('handles create, reschedule and delete in one turn without duplicates', () => {
    const create = { operation: 'create', title: 'مذاكرة', scheduledTime: '10:02', scheduledDate: TODAY };
    const proposal = extract(
      call('propose_task_actions', { taskActions: [create, { operation: 'delete', taskId: 't2', title: 'مهمة رقم 2' }] }),
      call('propose_task_actions', { taskActions: [create, { operation: 'update', taskId: 't3', title: 'مهمة رقم 3', scheduledTime: '10:30' }] }),
    );
    expect(proposal?.taskActions?.map((a) => a.operation)).toEqual(['create', 'delete', 'update']);
    expect(proposal?.taskActions?.[0].scheduledTime).toBe('10:00');
    expect(proposal?.summaryAr).toBe('ملخص');
  });

  it('refuses 25:00 instead of letting it skip the schedule guard, and says so', () => {
    const proposal = extract(call('propose_calendar_actions', { actions: [
      { operation: 'create', title: 'غلط', startTime24: '25:00' },
      { operation: 'create', title: 'صح', startTime24: '10:00', durationMinutes: 30 },
    ] }));
    expect(proposal?.actions.map((a) => a.title)).toEqual(['صح']);
    expect(proposal?.summaryAr).toContain('استُبعد 1');
  });

  it('notes a dropped item from any tool, and offers nothing when all are refused', () => {
    const proposal = extract(
      call('propose_task_actions', { taskActions: [{ operation: 'create', title: 'أ' }] }),
      call('propose_habit_actions', { habitActions: [null] }),
    );
    expect(proposal?.summaryAr).toContain('استُبعد 1');
    expect(extract(call('propose_calendar_actions', { actions: [null] }))).toBeUndefined();
    expect(extract(call('propose_calendar_actions', { actions: 'أجّل' }))).toBeUndefined();
    expect(extract({ name: 'propose_calendar_actions' } as ReturnType<typeof call>)).toBeUndefined();
  });

  it('protects the prayer window after the 9:00 style time is repaired', () => {
    const at = (startTime24: string) => extract(call('propose_calendar_actions', {
      actions: [{ operation: 'create', title: 'موعد', dateIso: TODAY, startTime24, durationMinutes: 30 }],
    }));
    expect(at('9:00')?.actions[0].startTime24).toBe('09:00');
    // Cairo Dhuhr is about 11:47 on this date.
    expect(at('11:50')).toBeUndefined();
  });

  it('keeps an every-8-hours course that ends after exactly five days', () => {
    const med = extract(call('propose_medication_actions', { medicationActions: [{
      operation: 'add', name: 'مضاد حيوي', times24: ['6:00', '14:00', '22:00'], courseEndDate: '2026-12-12',
    }] }))?.medicationActions?.[0];
    expect(med).toMatchObject({ times24: ['06:00', '14:00', '22:00'], courseEndDate: '2026-12-12' });
    const saved = { id: 'm', name: 'x', courseEndDate: '2026-12-12', courseEndSource: 'gemini', createdDate: TODAY } as MedicationItem;
    expect(['2026-12-08', '2026-12-12', '2026-12-13'].map((d) => isMedActiveOn(saved, d))).toEqual([true, true, false]);
  });

  it('pauses a habit once', () => {
    const pause = { operation: 'pause', habitId: 'gym', title: 'الجيم' };
    expect(extract(call('propose_habit_actions', { habitActions: [pause, pause] }))?.habitActions).toHaveLength(1);
  });

  it('keeps a text-only clarification as a reply with no proposal', async () => {
    const question = 'تقصد الساعة 8 الصبح ولا بالليل؟';
    const result = await runToolLoop({
      contents: [{ role: 'user', parts: [{ text: 'نبهني 8' }] }],
      context: { payload: busyPayload(), now: NOW },
      generate: async () => ({ parts: [{ text: question }], model: 'test' }),
    });
    expect(result).toMatchObject({ deltas: [question], proposals: [] });
  });

  it('reads the day before moving things, and answers with compact rows', async () => {
    const rounds: GeminiModelPart[][] = [
      [{ functionCall: { name: 'get_day', args: { dateIso: TODAY } } }],
      [{ functionCall: call('propose_task_actions', { taskActions: [{ operation: 'update', taskId: 't0', title: 'x' }] }) }],
    ];
    const seen: string[] = [];
    const result = await runToolLoop({
      contents: [{ role: 'user', parts: [{ text: 'أجّل كل حاجة بعد العصر' }] }],
      context: { payload: busyPayload(), now: NOW },
      generate: async (contents) => {
        seen.push(JSON.stringify(contents.at(-1)));
        return { parts: rounds.shift()!, model: 'test' };
      },
    });
    expect(result.proposals).toHaveLength(1);
    expect(seen[1]).toContain('"t0"');
    expect(seen[1]).not.toContain('taskListTitle');
  });
});
