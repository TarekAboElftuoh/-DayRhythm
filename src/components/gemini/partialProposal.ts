import type {
  AppSettingsPatch,
  LifeProfile,
  PendingProposal,
  PersistedChatMessage,
  SettingsSnapshotContext,
  UnifiedSettingsPatch,
} from '../../types/dayrhythm';
import { validateAndNormalizeSettingsPatch } from '../../utils/settingsPatchValidator';
import { countProposalItems } from '../../services/geminiSanitizer/proposalPayload';

/** After a partial failure the card keeps only what did not run, so a second confirm cannot repeat writes. */
export function keepUnfinished(
  messages: PersistedChatMessage[],
  msgId: string,
  done: ReadonlyArray<keyof PendingProposal>
): PersistedChatMessage[] {
  if (done.length === 0) return messages;
  return messages.map((m) => {
    if (m.id !== msgId || !m.pendingProposal) return m;
    const pendingProposal: PendingProposal = { ...m.pendingProposal };
    for (const key of done) delete pendingProposal[key];
    pendingProposal.actions ??= [];
    return { ...m, pendingProposal };
  });
}

export interface SettingsApplyDeps {
  lifeProfile: LifeProfile;
  currentSettingsSnapshot?: SettingsSnapshotContext;
  onApplySettingsPatch?: (patch: UnifiedSettingsPatch) => Promise<void> | void;
  onApplyAppSettings?: (patch: AppSettingsPatch) => void;
  onApplyProfileUpdates: (patch: Partial<LifeProfile>) => void;
}

/** Applies the settings part of a card. Returns false when the card has none. */
export async function applyProposalSettings(proposal: PendingProposal, deps: SettingsApplyDeps): Promise<boolean> {
  const { appSettings, profileUpdates, settingsPatchProposal } = proposal;
  if (
    !settingsPatchProposal &&
    !(appSettings && Object.keys(appSettings).length > 0) &&
    !(profileUpdates && Object.keys(profileUpdates).length > 0)
  ) return false;
  const rawCombined: Record<string, unknown> = {
    ...(profileUpdates ?? {}),
    ...(appSettings ?? {}),
    ...(settingsPatchProposal?.patch ?? {}),
  };
  const validated = validateAndNormalizeSettingsPatch(deps.lifeProfile, rawCombined, deps.currentSettingsSnapshot);
  if (!validated.hasChanges) {
    if (countProposalItems(proposal, 0) === 0) {
      throw new Error(validated.warnings[0] ?? validated.errors[0] ?? 'لا توجد تعديلات قابلة للتنفيذ');
    }
    return true;
  }
  if (deps.onApplySettingsPatch) {
    await deps.onApplySettingsPatch(validated.normalizedPatch);
    return true;
  }
  const hasAppSettings = Object.keys(validated.appSettingsPatch).length > 0;
  if (
    (hasAppSettings && !deps.onApplyAppSettings) ||
    validated.fastingOverride !== undefined ||
    validated.sanctuaryOverrideUntilMs !== undefined ||
    validated.cancelActiveSanctuaryEarly ||
    validated.travelStatePatch !== undefined ||
    validated.medicationFastingPolicies.length > 0
  ) {
    throw new Error('تنفيذ بعض تعديلات الإعدادات غير متاح');
  }
  if (hasAppSettings) deps.onApplyAppSettings?.(validated.appSettingsPatch);
  if (Object.keys(validated.profilePatch).length > 0) {
    deps.onApplyProfileUpdates(validated.profilePatch);
  }
  return true;
}
