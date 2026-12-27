import { collectBlockedKeysDeep, isBlockedSettingKey } from '../../utils/settingsPatch/helpers';
import type { AiRuntimeActionLists } from '../../types/rhythm/aiActions';
import type { PendingProposal, SettingsPatchProposal } from '../../types/dayrhythm';

export const runtimeActionKeys = [
  'hydrationActions', 'focusActions', 'alarmActions', 'shieldActions', 'ritualActions',
] as const satisfies ReadonlyArray<keyof AiRuntimeActionLists>;

const actionKeys = [
  'actions', 'taskActions', 'medicationActions', 'creativeActions', 'habitActions', 'memoryActions',
  ...runtimeActionKeys,
] as const satisfies ReadonlyArray<keyof PendingProposal>;

function hasSettingsPayload(proposal: PendingProposal): boolean {
  return Boolean(proposal.profileUpdates || proposal.appSettings || proposal.settingsPatchProposal);
}

export function hasProposalPayload(proposal: PendingProposal): boolean {
  return actionKeys.some((key) => (proposal[key]?.length ?? 0) > 0) || hasSettingsPayload(proposal);
}

export function countProposalItems(
  proposal: PendingProposal,
  settingsCount = proposal.settingsPatchProposal?.diffs?.length || Number(hasSettingsPayload(proposal))
): number {
  return actionKeys.reduce((total, key) => total + (proposal[key]?.length ?? 0), settingsCount);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cleanSettings(raw: unknown, blocked: string[] = [], warnings: string[] = []) {
  if (!isRecord(raw)) return undefined;
  const clean = collectBlockedKeysDeep(raw, '', blocked, warnings) as Record<string, unknown>;
  if (isRecord(clean.soundRepeats) && !Object.keys(clean.soundRepeats).length) delete clean.soundRepeats;
  return Object.keys(clean).length ? clean : undefined;
}

function restoreSettingsProposal(raw: unknown): SettingsPatchProposal | undefined {
  if (!isRecord(raw) || !isRecord(raw.patch)) return undefined;
  const settings = raw as unknown as SettingsPatchProposal;
  const blocked: string[] = [];
  const warnings: string[] = [];
  const patch = cleanSettings(raw.patch, blocked, warnings);
  if (!patch) return undefined;
  const strings = (list: unknown, extra: string[]) => {
    const result = [...(Array.isArray(list) ? list.filter((item) => typeof item === 'string') : []), ...extra];
    return result.length ? result : undefined;
  };
  return {
    patch,
    summaryAr: typeof settings.summaryAr === 'string' ? settings.summaryAr : 'تعديل إعدادات التطبيق',
    diffs: Array.isArray(settings.diffs) ? settings.diffs.filter((diff) =>
      isRecord(diff) && typeof diff.key === 'string' && !diff.key.split('.').some(isBlockedSettingKey)
    ) : undefined,
    warnings: strings(settings.warnings, warnings),
    errors: Array.isArray(settings.errors) ? settings.errors.filter((item) => typeof item === 'string') : undefined,
    blockedKeys: strings(settings.blockedKeys, blocked),
  };
}

export function restoreProposal(raw: unknown): PendingProposal | undefined {
  if (!isRecord(raw)) return undefined;
  const actionLists = Object.fromEntries(actionKeys.flatMap((key) => {
    const list = raw[key];
    return Array.isArray(list) ? [[key, list.filter(isRecord)]] : [];
  })) as Partial<Pick<PendingProposal, (typeof actionKeys)[number]>>;
  const restored: PendingProposal = {
    ...actionLists,
    actions: actionLists.actions ?? [],
    summaryAr: typeof raw.summaryAr === 'string' ? raw.summaryAr : 'تعديل مقترح',
    profileUpdates: cleanSettings(raw.profileUpdates),
    appSettings: cleanSettings(raw.appSettings),
    settingsPatchProposal: restoreSettingsProposal(raw.settingsPatchProposal),
    status: raw.status === 'confirmed' || raw.status === 'cancelled' ? raw.status : 'pending',
    fromTextFallback: typeof raw.fromTextFallback === 'boolean' ? raw.fromTextFallback : undefined,
  };
  return hasProposalPayload(restored) ? restored : undefined;
}
