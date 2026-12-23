import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAction } from '../../ai/registry';
import { saveChats } from '../../app/saveChats';
import { useProposalActions } from '../../components/gemini/useProposalActions';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import type { AiRuntimeActionLists } from '../../types/rhythm/aiActions';
import type { PendingProposal, PersistedChatMessage } from '../../types/dayrhythm';
import { ACTIVE_UID_STORAGE_KEY, loadSavedChats } from '../../utils/appHelpers/storage';
import { extractPendingProposalFromFunctionCalls } from './proposalExtractor';
import { countProposalItems, hasProposalPayload, restoreProposal } from './proposalPayload';
import { validateGeminiScheduleProposal } from './validateScheduleProposal';

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: unknown) => [initial, vi.fn()],
}));

const guardContext = {
  lifeProfile: DEFAULT_LIFE_PROFILE,
  todayIso: '2026-12-22',
  timeZone: 'Africa/Cairo',
  nowMinutes: 600,
};
const baseProposal = { summaryAr: 'تعديلات مقترحة', actions: [], status: 'pending' } satisfies PendingProposal;
const runtimePayloads: AiRuntimeActionLists = {
  hydrationActions: [{ operation: 'add_cups', cups: 2 }],
  focusActions: [{ operation: 'start', minutes: 50 }],
  alarmActions: [{ operation: 'snooze_active', occurrenceKey: 'event:123', minutes: 10 }],
  shieldActions: [{ operation: 'snooze', minutes: 60 }],
  ritualActions: [{ operation: 'postpone', ritualId: 'personal_monthly', days: 2 }],
};

function saveAndReload(proposal: PendingProposal): PersistedChatMessage[] {
  saveChats([{ id: 'm-test', role: 'model', mode: 'chat', text: 'راجع التعديلات', pendingProposal: proposal }]);
  return loadSavedChats();
}

function confirmFromChat(messages: PersistedChatMessage[], withRuntime = true) {
  const runtimeActions = {
    hydrationActions: vi.fn(),
    focusActions: vi.fn(),
    alarmActions: vi.fn(),
    shieldActions: vi.fn(),
    ritualActions: vi.fn(),
  };
  const handlers = {
    onApplySettingsPatch: vi.fn(),
    onApplyProfileUpdates: vi.fn(),
    onExecuteMemoryActions: vi.fn(),
    onExecuteCalendarActions: vi.fn(async () => ({ googleSynced: true, results: [] })),
    onExecuteTaskActions: vi.fn(async () => ({ googleSynced: true, results: [] })),
    onExecuteMedicationActions: vi.fn(async () => []),
    onExecuteCreativeActions: vi.fn(async () => []),
    onExecuteHabitActions: vi.fn(async () => []),
  };
  const { handleConfirmProposal } = useProposalActions({
    lifeProfile: DEFAULT_LIFE_PROFILE,
    ...handlers,
    runtimeActions: withRuntime ? runtimeActions : undefined,
    onChangeMessages: (update) => {
      messages = typeof update === 'function' ? update(messages) : update;
      saveChats(messages);
    },
  });
  const message = messages[0];
  const proposal = message.pendingProposal;
  if (!proposal) throw new Error('Expected a restored proposal');
  return {
    ...handlers,
    runtimeActions,
    confirm: () => handleConfirmProposal(message.id, proposal),
  };
}

beforeEach(() => {
  const store = new Map([[ACTIVE_UID_STORAGE_KEY, 'test-user']]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('proposal payload pipeline', () => {
  it('extracts, guards, saves, restores and confirms all 14 payload fields', async () => {
    // Future tools use the real registry and extractor with test-only proposal mappers.
    const runtimeCalls = Object.entries(runtimePayloads).map(([key, items]) => {
      const name = `test_propose_${key}`;
      registerAction({
        id: name,
        riskLevel: 'confirm',
        kind: 'proposal',
        schema: {},
        description: '',
        toProposal: ([call]) => ({ [key]: call.args?.items }),
      });
      return { name, args: { items } };
    });
    const proposal = extractPendingProposalFromFunctionCalls([
      { name: 'propose_calendar_actions', args: { actions: [{ operation: 'delete', title: 'موعد', eventId: 'e1' }] } },
      { name: 'propose_task_actions', args: { taskActions: [{ operation: 'complete', title: 'مهمة', taskId: 't1' }] } },
      { name: 'propose_medication_actions', args: { medicationActions: [{ operation: 'remove', name: 'دواء', medicationId: 'm1' }] } },
      { name: 'propose_creative_actions', args: { creativeActions: [{ operation: 'log_today', name: 'رسم' }] } },
      { name: 'propose_habit_actions', args: { habitActions: [{ operation: 'toggle_today', title: 'مشي', habitId: 'h1' }] } },
      {
        name: 'propose_memory_actions',
        fromTextFallback: true,
        args: { memoryActions: [{ operation: 'add', category: 'general', ruleText: 'أفضّل المشي صباحاً' }] },
      },
      {
        name: 'update_app_settings',
        args: { patch: { cupSizeMl: 400, phoneChargeLimitPct: 85, cancelActiveSanctuaryEarly: true } },
      },
      ...runtimeCalls,
    ], { guardContext });
    expect(proposal).toMatchObject({
      actions: [{ eventId: 'e1' }],
      taskActions: [{ taskId: 't1' }],
      medicationActions: [{ medicationId: 'm1' }],
      creativeActions: [{ name: 'رسم' }],
      habitActions: [{ habitId: 'h1' }],
      memoryActions: [{ category: 'general' }],
      profileUpdates: { cupSizeMl: 400 },
      appSettings: { phoneChargeLimitPct: 85 },
      settingsPatchProposal: { patch: { cancelActiveSanctuaryEarly: true } },
      fromTextFallback: true,
      ...runtimePayloads,
    });
    const messages = saveAndReload(proposal!);
    expect(messages[0].pendingProposal).toEqual(proposal);
    expect(countProposalItems(messages[0].pendingProposal!)).toBe(14);
    const handlers = confirmFromChat(messages);
    await handlers.confirm();
    expect(handlers.onApplySettingsPatch).toHaveBeenCalledWith({
      cupSizeMl: 400, phoneChargeLimitPct: 85, cancelActiveSanctuaryEarly: true,
    });
    expect(handlers.onExecuteCalendarActions).toHaveBeenCalledWith(proposal!.actions);
    expect(handlers.onExecuteTaskActions).toHaveBeenCalledWith(proposal!.taskActions);
    expect(handlers.onExecuteMedicationActions).toHaveBeenCalledWith(proposal!.medicationActions, {});
    expect(handlers.onExecuteCreativeActions).toHaveBeenCalledWith(proposal!.creativeActions, {});
    expect(handlers.onExecuteHabitActions).toHaveBeenCalledWith(proposal!.habitActions);
    expect(handlers.onExecuteMemoryActions).toHaveBeenCalledWith(proposal!.memoryActions);
    for (const key of Object.keys(runtimePayloads) as Array<keyof AiRuntimeActionLists>) {
      expect(handlers.runtimeActions[key]).toHaveBeenCalledWith(runtimePayloads[key]);
    }
    expect(loadSavedChats()[0].pendingProposal).toEqual({ ...proposal, status: 'confirmed' });
  });

  it('counts habits and keeps each runtime list when it is the sole payload', () => {
    const habitOnly: PendingProposal = {
      ...baseProposal,
      habitActions: [{ operation: 'toggle_today', title: 'مشي' }, { operation: 'pause', title: 'قراءة' }],
    };
    expect(countProposalItems(saveAndReload(habitOnly)[0].pendingProposal!)).toBe(2);
    for (const [key, items] of Object.entries(runtimePayloads)) {
      const proposal = { ...baseProposal, [key]: items };
      expect(hasProposalPayload(proposal)).toBe(true);
      expect(countProposalItems(proposal)).toBe(1);
      expect(validateGeminiScheduleProposal(proposal, guardContext).filteredProposal).toEqual(proposal);
    }
    expect(hasProposalPayload(baseProposal)).toBe(false);
  });

  it('keeps a unified-only change and its metadata on reload', async () => {
    const proposal = extractPendingProposalFromFunctionCalls([{
      name: 'update_app_settings',
      args: { patch: { cancelActiveSanctuaryEarly: true, geminiApiKey: 'blocked' } },
    }], { guardContext });
    expect(proposal?.profileUpdates).toBeUndefined();
    expect(proposal?.appSettings).toBeUndefined();
    const messages = saveAndReload(proposal!);
    expect(messages[0].pendingProposal?.settingsPatchProposal).toMatchObject({
      patch: { cancelActiveSanctuaryEarly: true },
      blockedKeys: ['geminiApiKey'],
    });
    expect(countProposalItems(messages[0].pendingProposal!)).toBe(1);
    const handlers = confirmFromChat(messages);
    await handlers.confirm();
    expect(handlers.onApplySettingsPatch).toHaveBeenCalledWith({ cancelActiveSanctuaryEarly: true });
  });

  it('leaves a mixed proposal pending and shows an error when an executor is missing', async () => {
    const messages = saveAndReload({
      ...baseProposal,
      habitActions: [{ operation: 'toggle_today', title: 'مشي' }],
      focusActions: runtimePayloads.focusActions,
    });
    const handlers = confirmFromChat(messages, false);
    await handlers.confirm();
    const saved = loadSavedChats();
    expect(handlers.onExecuteHabitActions).not.toHaveBeenCalled();
    expect(saved.find((msg) => msg.id === 'm-test')?.pendingProposal?.status).toBe('pending');
    expect(saved).toContainEqual(expect.objectContaining({ error: true, text: expect.stringContaining('غير متاح') }));
  });

  it('restores legacy metadata and rejects malformed payload containers', () => {
    expect(restoreProposal([])).toBeUndefined();
    expect(restoreProposal({
      status: 'cancelled',
      actions: null,
      taskActions: 'invalid',
      settingsPatchProposal: { patch: [] },
      profileUpdates: [],
      habitActions: [null, { operation: 'pause', title: 'قراءة' }],
    })).toEqual({
      summaryAr: 'تعديل مقترح',
      status: 'cancelled',
      actions: [],
      habitActions: [{ operation: 'pause', title: 'قراءة' }],
    });
  });
});

it('strips protected settings on extraction and restore, keeping shared settings', () => {
  const forbidden = { oneTimeSilenceMinutes: 45, oneTimeSilenceDateKey: '2026-12-22',
    adhanLeadMinutes: 5, adhanSoundInSilent: true, includePrayerAnchors: false, soundRepeats: { prayer: 3 } };
  for (const name of ['propose_profile_updates', 'update_app_settings']) {
    const wrap = (patch: Record<string, unknown>) => name === 'update_app_settings' ? { patch } : patch;
    expect(extractPendingProposalFromFunctionCalls([{ name, args: wrap(forbidden) }])).toBeUndefined();
    const mixed = extractPendingProposalFromFunctionCalls([{ name, args: wrap({ ...forbidden, cupSizeMl: 400 }) }]);
    expect(mixed?.settingsPatchProposal?.patch).toEqual({ cupSizeMl: 400 });
    expect(mixed?.settingsPatchProposal?.blockedKeys).toContain('oneTimeSilenceMinutes');
    expect(mixed?.settingsPatchProposal?.warnings?.join()).toMatch(/محمية.*oneTimeSilenceMinutes/);
  }
  expect(restoreProposal({ profileUpdates: forbidden })).toBeUndefined();
  const restored = restoreProposal({ appSettings: forbidden, settingsPatchProposal: {
    patch: { ...forbidden, cancelActiveSanctuaryEarly: true }, diffs: [{ key: 'soundRepeats.prayer' }],
  } });
  expect(restored?.appSettings).toBeUndefined();
  expect(restored?.settingsPatchProposal?.patch).toEqual({ cancelActiveSanctuaryEarly: true });
  expect(restored?.settingsPatchProposal?.diffs).toEqual([]);
});
