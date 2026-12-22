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

function restoreSettingsProposal(raw: unknown): SettingsPatchProposal | undefined {
  if (!isRecord(raw) || !isRecord(raw.patch)) return undefined;
  const settings = raw as unknown as SettingsPatchProposal;
  return {
    patch: settings.patch,
    summaryAr: typeof settings.summaryAr === 'string' ? settings.summaryAr : 'تعديل إعدادات التطبيق',
    diffs: Array.isArray(settings.diffs) ? settings.diffs.filter(isRecord) : undefined,
    warnings: Array.isArray(settings.warnings) ? settings.warnings.filter((item) => typeof item === 'string') : undefined,
    errors: Array.isArray(settings.errors) ? settings.errors.filter((item) => typeof item === 'string') : undefined,
    blockedKeys: Array.isArray(settings.blockedKeys) ? settings.blockedKeys.filter((item) => typeof item === 'string') : undefined,
  };
}

export function restoreProposal(raw: unknown): PendingProposal | undefined {
  if (!isRecord(raw)) return undefined;
  const actionLists = Object.fromEntries(actionKeys.flatMap((key) => {
    const list = raw[key];
    return Array.isArray(list) ? [[key, list.filter(isRecord)]] : [];
  })) as Partial<Pick<PendingProposal, (typeof actionKeys)[number]>>;
  return {
    ...actionLists,
    actions: actionLists.actions ?? [],
    summaryAr: typeof raw.summaryAr === 'string' ? raw.summaryAr : 'تعديل مقترح',
    profileUpdates: isRecord(raw.profileUpdates) ? raw.profileUpdates : undefined,
    appSettings: isRecord(raw.appSettings) ? raw.appSettings : undefined,
    settingsPatchProposal: restoreSettingsProposal(raw.settingsPatchProposal),
    status: raw.status === 'confirmed' || raw.status === 'cancelled' ? raw.status : 'pending',
    fromTextFallback: typeof raw.fromTextFallback === 'boolean' ? raw.fromTextFallback : undefined,
  };
}
