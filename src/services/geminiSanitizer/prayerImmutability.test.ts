import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useProposalActions } from '../../components/gemini/useProposalActions';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { GEMINI_SETTINGS_TOOLS } from '../gemini/toolsSettings';
import type { PendingProposal, PersistedChatMessage } from '../../types/dayrhythm';
import { ACTIVE_UID_STORAGE_KEY } from '../../utils/appHelpers/storage';
import { formatSettingsSchemaForGemini, validateAndNormalizeSettingsPatch } from '../../utils/settingsPatchValidator';
import { DAYRHYTHM_SYSTEM_INSTRUCTION } from '../gemini/systemInstruction';
import { extractPendingProposalFromFunctionCalls } from './proposalExtractor';

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: unknown) => [initial, vi.fn()],
}));

const guardContext = {
  lifeProfile: DEFAULT_LIFE_PROFILE,
  todayIso: '2026-12-23',
  timeZone: 'Africa/Cairo',
  nowMinutes: 600,
};

function makeExecutor(initialMessages: PersistedChatMessage[]) {
  let messages = initialMessages;
  const onApplySettingsPatch = vi.fn();
  const onApplyProfileUpdates = vi.fn();
  const { handleConfirmProposal } = useProposalActions({
    lifeProfile: DEFAULT_LIFE_PROFILE,
    onApplySettingsPatch,
    onApplyProfileUpdates,
    onExecuteMemoryActions: vi.fn(),
    onExecuteCalendarActions: vi.fn(async () => ({ googleSynced: true, results: [] })),
    onExecuteTaskActions: vi.fn(async () => ({ googleSynced: true, results: [] })),
    onExecuteMedicationActions: vi.fn(async () => []),
    onExecuteCreativeActions: vi.fn(async () => []),
    onExecuteHabitActions: vi.fn(async () => []),
    onChangeMessages: (update) => {
      messages = typeof update === 'function' ? update(messages) : update;
    },
  });
  return {
    onApplySettingsPatch,
    onApplyProfileUpdates,
    getMessages: () => messages,
    confirm: (msgId: string, proposal: PendingProposal) => handleConfirmProposal(msgId, proposal),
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

describe('Gemini prayerDurations and adhanMinutes immutability', () => {
  it('removes prayerDurations and adhanMinutes from Gemini modifiable tool schemas', () => {
    const serialized = JSON.stringify(GEMINI_SETTINGS_TOOLS);
    expect(serialized).not.toContain('prayerDurations');
    expect(serialized).not.toContain('adhanMinutes');
  });

  it('does not build a proposal when Gemini emits only prayerDurations or adhanMinutes', () => {
    const fromUnified = extractPendingProposalFromFunctionCalls(
      [{ name: 'update_app_settings', args: { summaryAr: 'تعديل الفجر', patch: { prayerDurations: { fajr: 30 }, adhanMinutes: 310 } } }],
      { guardContext }
    );
    const fromProfile = extractPendingProposalFromFunctionCalls(
      [{ name: 'propose_profile_updates', args: { summaryAr: 'تعديل الظهر', prayerDurations: { dhuhr: 25 } } }],
      { guardContext }
    );
    expect(fromUnified).toBeUndefined();
    expect(fromProfile).toBeUndefined();
  });

  it('strips prayerDurations and adhanMinutes with an Arabic note while keeping valid settings', async () => {
    const proposal = extractPendingProposalFromFunctionCalls(
      [{
        name: 'update_app_settings',
        args: {
          summaryAr: 'تحديث حد الشحن',
          patch: { prayerDurations: { fajr: 30 }, adhanMinutes: 305, phoneChargeLimitPct: 85 },
        },
      }],
      { guardContext }
    );
    expect(proposal).toBeDefined();
    expect(proposal?.settingsPatchProposal?.patch).toEqual({ phoneChargeLimitPct: 85 });
    expect(proposal?.settingsPatchProposal?.blockedKeys).toEqual(['prayerDurations', 'adhanMinutes']);
    expect(proposal?.settingsPatchProposal?.warnings?.some((w) => w.includes('مواقيت الأذان ومدد الصلاة محمية'))).toBe(true);
    expect(proposal?.profileUpdates).toBeUndefined();

    const exec = makeExecutor([{ id: 'm-1', role: 'model', mode: 'chat', text: 'تأكيد', pendingProposal: proposal }]);
    await exec.confirm('m-1', proposal!);
    expect(exec.onApplySettingsPatch).toHaveBeenCalledWith({ phoneChargeLimitPct: 85 });
    expect(exec.onApplyProfileUpdates).not.toHaveBeenCalled();
  });

  it('rejects a crafted prayerDurations/adhanMinutes proposal at execution time with an Arabic note', async () => {
    const crafted: PendingProposal = {
      summaryAr: 'تعديل مدد الصلاة',
      actions: [],
      status: 'pending',
      profileUpdates: { prayerDurations: { fajr: 30, dhuhr: 20, asr: 20, maghrib: 20, isha: 20, jumuah: 50 } },
      settingsPatchProposal: {
        summaryAr: 'تعديل مدد الصلاة',
        patch: { prayerDurations: { fajr: 30 }, adhanMinutes: 300 } as unknown as NonNullable<PendingProposal['settingsPatchProposal']>['patch'],
      },
    };
    const exec = makeExecutor([{ id: 'm-2', role: 'model', mode: 'chat', text: 'تأكيد', pendingProposal: crafted }]);
    await exec.confirm('m-2', crafted);
    expect(exec.onApplySettingsPatch).not.toHaveBeenCalled();
    expect(exec.onApplyProfileUpdates).not.toHaveBeenCalled();
    const updated = exec.getMessages();
    expect(updated[0].pendingProposal?.status).toBe('pending');
    expect(updated.some((m) => m.text.includes('مواقيت الأذان ومدد الصلاة محمية'))).toBe(true);
  });

  it('blocks prayerDurations, adhanMinutes, and legacy silence keys with an Arabic note', () => {
    const mixed = validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE, {
      prayerDurations: { fajr: 30, dhuhr: 25 }, adhanMinutes: 300,
      prayerSilenceMinutes: 25, fajrSilenceMinutes: 35, phoneChargeLimitPct: 85,
    });
    expect(mixed.blockedKeys).toEqual(
      expect.arrayContaining(['prayerDurations', 'adhanMinutes', 'prayerSilenceMinutes', 'fajrSilenceMinutes'])
    );
    expect(mixed.warnings.some((w) => w.includes('مواقيت الأذان ومدد الصلاة محمية'))).toBe(true);
    expect(mixed.profilePatch.prayerDurations).toBeUndefined();
    expect(mixed.normalizedPatch.prayerDurations).toBeUndefined();
    expect(mixed.appSettingsPatch.phoneChargeLimitPct).toBe(85);

    const prayerOnly = validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE, {
      prayerDurations: { asr: 22, jumuah: 60 }, adhanMinutes: 720,
    });
    expect(prayerOnly.hasChanges).toBe(false);
    expect(prayerOnly.profilePatch).toEqual({});
    expect(prayerOnly.blockedKeys).toEqual(['prayerDurations', 'adhanMinutes']);
  });
});

describe('Gemini cannot switch off prayer silence', () => {
  const overrides: Array<Record<string, unknown>> = [
    { sanctuaryOverrideMinutes: 720 },
    { sanctuaryOverrideUntilMs: Date.now() + 365 * 86_400_000 },
    { cancelActiveSanctuaryEarly: true },
    { sanctuary_override_until_ms: 9e15 },
  ];

  it('is not offered any way to end the shared silence', () => {
    const offered = JSON.stringify(GEMINI_SETTINGS_TOOLS) + DAYRHYTHM_SYSTEM_INSTRUCTION
      + formatSettingsSchemaForGemini(DEFAULT_LIFE_PROFILE);
    expect(offered).not.toMatch(/sanctuaryOverride|cancelActiveSanctuaryEarly|إنهاؤه مبكراً/);
  });

  it.each(overrides)('builds no card for %o through either settings tool', (patch) => {
    for (const call of [
      { name: 'update_app_settings', args: { summaryAr: 'وقف الصمت', patch } },
      { name: 'propose_profile_updates', args: { summaryAr: 'وقف الصمت', ...patch } },
    ]) expect(extractPendingProposalFromFunctionCalls([call], { guardContext })).toBeUndefined();
  });

  it.each(overrides)('strips %o but keeps the valid setting beside it', (patch) => {
    const proposal = extractPendingProposalFromFunctionCalls(
      [{ name: 'update_app_settings', args: { patch: { ...patch, phoneChargeLimitPct: 85 } } }], { guardContext });
    expect(proposal?.settingsPatchProposal?.patch).toEqual({ phoneChargeLimitPct: 85 });
    expect(proposal?.settingsPatchProposal?.warnings?.join()).toContain('صمت الصلاة');
  });

  it.each(overrides)('refuses an already saved card carrying %o at confirm time', async (patch) => {
    const saved: PendingProposal = {
      summaryAr: 'وقف الصمت', actions: [], status: 'pending', settingsPatchProposal: { summaryAr: 'وقف الصمت', patch },
    };
    const exec = makeExecutor([{ id: 'm-3', role: 'model', mode: 'chat', text: 'تأكيد', pendingProposal: saved }]);
    await exec.confirm('m-3', saved);
    expect(exec.onApplySettingsPatch).not.toHaveBeenCalled();
    expect(exec.getMessages()[0].pendingProposal?.status).toBe('pending');
  });

  it('names prayer and sleep on the card for the notification style that stays allowed', () => {
    const result = validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE, { sanctuarySilenceMode: 'vibrate_notif' });
    expect(result.diffs).toHaveLength(1);
    expect(result.diffs[0].labelAr).toBe('شكل الإشعارات أثناء صمت الصلاة والنوم');
  });
});
