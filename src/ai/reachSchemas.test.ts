import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProposalActionLists } from '../components/gemini/ProposalActionLists';
import { readAutoSunThemeEnabled } from '../app/autoSunThemeStore';
import { applySettingsExtras } from '../app/applySettingsExtras';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import { validateAndNormalizeSettingsPatch } from '../utils/settingsPatchValidator';
import type { DayTask } from '../types/rhythm/dayTask';
import type { PendingProposal, SunlightSettings, UnifiedSettingsPatch } from '../types/dayrhythm';
import { buildChatTools, collectProposalFragments, runDirectAction } from './registry';
import type { ReadToolContext } from './readTools';
import { selectWireTasks, toWireTask } from './wireTask';

beforeEach(() => {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  };
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { localStorage, dispatchEvent: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

const validate = (patch: Record<string, unknown>) =>
  validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE, patch as UnifiedSettingsPatch);

function schemaProps(tool: string, list?: string): Record<string, unknown> {
  const decl = buildChatTools()[0].functionDeclarations.find((d) => d.name === tool);
  type Node = { properties: Record<string, Node>; items: Node };
  const root = decl?.parameters as unknown as Node;
  return list ? root.properties[list].items?.properties ?? root.properties[list].properties : root.properties;
}

describe('new tool schema fields', () => {
  it('declares them and stays within the tool budget', () => {
    expect(buildChatTools()[0].functionDeclarations.length).toBeLessThanOrEqual(19);
    expect(schemaProps('propose_calendar_actions', 'actions')).toHaveProperty('allowOverlap');
    expect(schemaProps('propose_medication_actions', 'medicationActions')).toHaveProperty('minimumDoseIntervalMinutes');
    const patch = schemaProps('update_app_settings', 'patch');
    for (const key of [
      'autoSunTheme', 'alertSliderEnabled', 'autoStartFocusBlockIds', 'careerTrack', 'workEnabled', 'workStart24',
      'workEnd24', 'workDays', 'autoLocationSync', 'currentCityName', 'currentTimeZone', 'currentLat', 'currentLng',
      'priorityOrderAr', 'personalNotes',
    ]) expect(patch, key).toHaveProperty(key);
    expect(JSON.stringify(patch.travelState)).toContain('deferredCategories');
  });

  it('drops a dose interval that is not whole minutes within 48h', () => {
    const map = (minimumDoseIntervalMinutes: unknown) => collectProposalFragments(
      [{ name: 'propose_medication_actions', args: { medicationActions: [{ operation: 'update', name: 'x', minimumDoseIntervalMinutes }] } }],
      { fallbackDateIso: '2026-12-23' },
    ).medicationActions![0];
    expect(map(240).minimumDoseIntervalMinutes).toBe(240);
    expect(map(2880).minimumDoseIntervalMinutes).toBe(2880);
    expect(map(0).minimumDoseIntervalMinutes).toBeNull();
    for (const bad of [-5, 2881, 1.5, '240']) expect(map(bad)).not.toHaveProperty('minimumDoseIntervalMinutes');
  });
});

describe('new settings keys', () => {
  it('validate, keep prayer keys blocked, and apply', () => {
    const result = validate({
      autoSunTheme: true, alertSliderEnabled: false, autoStartFocusBlockIds: ['b1', 'b1', 'b2'],
      adhanMinutes: 5, prayerSilenceMinutes: 1, adhanSoundInSilent: false,
    });
    expect(result.hasChanges).toBe(true);
    expect(result.normalizedPatch).toEqual({ autoSunTheme: true, alertSliderEnabled: false, autoStartFocusBlockIds: ['b1', 'b2'] });
    expect(result.profilePatch.autoStartFocusBlockIds).toEqual(['b1', 'b2']);
    expect(result.diffs.map((d) => d.key)).toEqual(['autoSunTheme', 'alertSliderEnabled', 'autoStartFocusBlockIds']);
    // The confirm step re-validates the stored patch, so it has to survive a second pass.
    expect(validate(result.normalizedPatch as Record<string, unknown>).normalizedPatch).toEqual(result.normalizedPatch);

    const handleUpdateDeviceSettings = vi.fn();
    applySettingsExtras(result, {
      sunlightSettings: {} as SunlightSettings, handleUpdateSunlightSettings: vi.fn(), handleUpdateDeviceSettings,
    });
    expect(readAutoSunThemeEnabled()).toBe(true);
    // The empty marker patch must not reach the timeline listeners.
    expect(window.dispatchEvent).not.toHaveBeenCalled();
    expect(handleUpdateDeviceSettings).toHaveBeenCalledWith({ alertSliderEnabled: false });
  });

  it('reports no change for the current value and rejects bad types', () => {
    expect(validate({ autoSunTheme: false }).hasChanges).toBe(false);
    expect(validate({ autoSunTheme: 'yes' }).errors).toHaveLength(1);
  });

  it('validates the rollover mode', () => {
    const result = validate({ taskRolloverMode: 'keep_time' });
    expect(result.hasChanges).toBe(true);
    expect(result.normalizedPatch).toEqual({ taskRolloverMode: 'keep_time' });
    expect(validate({ taskRolloverMode: 'tray' }).hasChanges).toBe(false);
    expect(validate({ taskRolloverMode: 'later' }).errors).toHaveLength(1);
  });

  it('does not start a trip for deferred categories alone', () => {
    const result = validate({ travelState: { deferredCategories: ['water'] } });
    expect(result.travelStatePatch).toBeUndefined();
    expect(result.hasChanges).toBe(false);
    expect(result.diffs).toEqual([]);
  });

  it('warns when sunMode is set while the automatic theme is on', () => {
    expect(validate({ autoSunTheme: true, sunMode: true }).warnings.join()).toContain('autoSunTheme');
  });
});

const task = (over: Partial<DayTask>): DayTask => ({
  id: 't', title: 'x', listId: 'عام', completed: false, priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1, ...over,
});

describe('rich task context', () => {
  it('carries each field and omits empty ones', () => {
    const wire = toWireTask(task({
      scheduledTime: '15:00', durationMin: 45, dueDate: '2026-12-30', notes: ` ${'n'.repeat(300)}`,
      prayerAnchor: { ref: 'asr', edge: 'after', offsetMin: 10 },
      subtasks: [{ id: 's', title: 'جزء', done: true }], recurrence: { freq: 'weekly', interval: 1, byWeekday: [1] },
    }));
    expect(wire).toMatchObject({
      priority: 'medium', time: '15:00', durationMin: 45, deadline: '2026-12-30',
      prayerAnchor: { ref: 'asr' }, subtasks: [{ id: 's', done: true }], recurrence: { freq: 'weekly' },
    });
    expect(wire.notes).toHaveLength(200);
    for (const key of ['time', 'durationMin', 'subtasks', 'recurrence', 'notes']) expect(toWireTask(task({}))).not.toHaveProperty(key);
  });

  it('puts open and soonest tasks ahead of the 30 cut', () => {
    const done = Array.from({ length: 40 }, (_, i) => task({ id: `d${i}`, completed: true }));
    const picked = selectWireTasks([
      ...done, task({ id: 'later', dueDate: '2027-01-05' }), task({ id: 'low', dueDate: '2026-12-01', priority: 'low' }),
      task({ id: 'high', dueDate: '2026-12-01', priority: 'high' }), task({ id: 'gone', deleted: true }),
    ]);
    expect(picked).toHaveLength(30);
    expect(picked.slice(0, 3).map((t) => t.id)).toEqual(['high', 'low', 'later']);
    expect(picked.map((t) => t.id)).not.toContain('gone');
  });

  it('ranks archived tasks last and hides a rolled-over time', () => {
    const picked = selectWireTasks([task({ id: 'old', listId: 'أرشيف', dueDate: '2020-01-01' }), task({ id: 'now' })]);
    expect(picked.map((t) => t.id)).toEqual(['now', 'old']);
    expect(toWireTask(task({ scheduledTime: '15:00', rolledOver: true }))).not.toHaveProperty('time');
  });

  it('get_day returns task details, open tasks and list names', async () => {
    const dayTasks = [
      task({ id: 'timed', scheduledDate: '2026-12-23', scheduledTime: '15:00', notes: 'ملاحظة' }),
      task({ id: 'undated', listId: 'شغل' }),
      task({ id: 'archived', listId: 'أرشيف' }),
    ];
    const context = {
      payload: {
        settingsSnapshot: { lifeProfile: DEFAULT_LIFE_PROFILE },
        localReadState: { dayTasks, calendarEvents: [], medications: [], habits: [], resolvedHabits: [] },
      },
      now: new Date('2026-12-23T08:00:00Z'),
    } as unknown as ReadToolContext;
    const result = await runDirectAction({ name: 'get_day', args: { dateIso: '2026-12-23' } }, context);
    expect(result).toMatchObject({
      tasks: [{ id: 'timed', at: '15:00', notes: 'ملاحظة' }],
      // The day's own task is in `tasks`, so it is not repeated.
      openTasks: [{ id: 'undated' }],
      taskLists: ['عام', 'شغل'],
    });
  });

  it('get_live_status lists minimum dose intervals', async () => {
    const context = {
      payload: {
        localReadState: {
          medications: [{ id: 'm', name: 'دواء', minimumDoseIntervalMinutes: 360 }, { id: 'n', name: 'آخر' }],
          day: { dateIso: '2026-12-23', timeZone: 'Africa/Cairo', hydrationHistory: [], plan: { activeTargetCups: 8, hydrationSlots: [] }, runtime: {} },
        },
      },
      now: new Date('2026-12-23T08:00:00Z'),
    } as unknown as ReadToolContext;
    await expect(runDirectAction({ name: 'get_live_status', args: {} }, context)).resolves
      .toMatchObject({ autoSunTheme: false, doseIntervals: [{ id: 'm', minimumDoseIntervalMinutes: 360 }] });
  });
});

describe('dose interval on the confirm card', () => {
  it('shows the interval for an interval-only update', () => {
    const proposal = {
      summaryAr: '', actions: [], status: 'pending',
      medicationActions: [{ operation: 'update', name: 'دواء', minimumDoseIntervalMinutes: 240 }],
    } as PendingProposal;
    const markup = renderToStaticMarkup(createElement(ProposalActionLists, { proposal, language: 'ar' }));
    expect(markup).toContain('240');
    expect(markup).not.toContain('دون موعد ثابت');
  });
});
