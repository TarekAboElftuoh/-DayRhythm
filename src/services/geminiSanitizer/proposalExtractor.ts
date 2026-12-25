import type { GeminiScheduleGuardContext } from './guardTypes';
import { validateGeminiScheduleProposal } from './validateScheduleProposal';
import type {
  AppSettingsPatch,
  CalendarActionProposal,
  CreativeActivityActionProposal,
  DailyRhythmPlan,
  DynamicHabitAnchor,
  FreeWindow,
  HabitActionProposal,
  LifeProfile,
  MedicationActionProposal,
  MemoryActionProposal,
  PendingProposal,
  PrayerTimeItem,
  ScheduleBlock,
  SettingsPatchProposal,
  SettingsSnapshotContext,
  TaskActionProposal,
} from '../../types/dayrhythm';
import {
  DEFAULT_LIFE_PROFILE,
  SEASONAL_SLEEP_CONSTANTS,
  classifyScientificTaskEnergy,
  computeDailyRhythmPlan,
  computeFreeWindows,
  pickScientificFreeSlot,
} from '../../engines/lifeRhythmEngine';
import {
  calculateEgyptianPrayerTimes,
  formatMinutes12h,
  getCairoNowMinutes,
  getDateIsoInTimeZone,
  zoneOfSnapshot,
} from '../../engines/prayerEngine';
import { validateAndNormalizeSettingsPatch } from '../../utils/settingsPatchValidator';

import type { GeminiFunctionCall } from './callParser';
import { collectProposalFragments, hasRegisteredCall } from '../../ai/registry';
import { hasProposalPayload } from './proposalPayload';
import { stripFenceTags } from '../../ai/untrustedText';

export function extractPendingProposalFromFunctionCalls(
  fnCalls?: GeminiFunctionCall[],
  options?: {
    settingsSnapshot?: SettingsSnapshotContext;
    guardContext?: GeminiScheduleGuardContext;
    skipScheduleGuard?: boolean;
  }
): PendingProposal | undefined {
  if (!fnCalls || fnCalls.length === 0) return undefined;

  if (!hasRegisteredCall(fnCalls)) return undefined;

  const profileCall = fnCalls.find((f) => f.name === 'propose_profile_updates');
  const settingsCall = fnCalls.find((f) => f.name === 'propose_app_settings');
  const unifiedSettingsCall = fnCalls.find((f) => f.name === 'update_app_settings');

  const isFromFallback = Boolean(
    fnCalls.some((f) => f.fromTextFallback)
  );

  const profileArgs = (profileCall?.args ?? {}) as Record<string, unknown>;
  const { summaryAr: profileSummaryAr, ...rawProfilePatch } = profileArgs;
  const settingsArgs = (settingsCall?.args ?? {}) as Record<string, unknown>;
  const unifiedArgs = (unifiedSettingsCall?.args ?? {}) as Record<string, unknown>;

  const unwrapPatch = (raw: Record<string, unknown>): Record<string, unknown> => {
    const nested =
      raw.patch && typeof raw.patch === 'object' && !Array.isArray(raw.patch)
        ? (raw.patch as Record<string, unknown>)
        : raw;
    const out = { ...nested };
    delete out.summaryAr;
    return out;
  };

  const mergedSettingsInput: Record<string, unknown> = {
    ...(profileCall ? rawProfilePatch : {}),
    ...(settingsCall ? unwrapPatch(settingsArgs) : {}),
    ...(unifiedSettingsCall ? unwrapPatch(unifiedArgs) : {}),
  };

  let settingsPatchProposal: SettingsPatchProposal | undefined;
  let profileUpdates: Partial<LifeProfile> | undefined;
  let appSettings: AppSettingsPatch | undefined;

  if (Object.keys(mergedSettingsInput).length > 0) {
    const baseProfile = options?.settingsSnapshot?.lifeProfile ?? DEFAULT_LIFE_PROFILE;
    const validation = validateAndNormalizeSettingsPatch(
      baseProfile,
      mergedSettingsInput,
      options?.settingsSnapshot
    );
    const settingsSummary =
      (typeof unifiedArgs.summaryAr === 'string' && unifiedArgs.summaryAr) ||
      (typeof settingsArgs.summaryAr === 'string' && settingsArgs.summaryAr) ||
      (typeof profileSummaryAr === 'string' && profileSummaryAr) ||
      'تعديل إعدادات التطبيق';

    if (validation.hasChanges) {
      settingsPatchProposal = {
        summaryAr: settingsSummary,
        patch: validation.normalizedPatch,
        diffs: validation.diffs,
        warnings: validation.warnings.length > 0 ? validation.warnings : undefined,
        errors: validation.errors.length > 0 ? validation.errors : undefined,
        blockedKeys: validation.blockedKeys.length > 0 ? validation.blockedKeys : undefined,
      };
    }

    if (Object.keys(validation.profilePatch).length > 0) {
      profileUpdates = validation.profilePatch;
    }
    if (Object.keys(validation.appSettingsPatch).length > 0) {
      appSettings = validation.appSettingsPatch;
    }
  }

  const fallbackDateIso = options?.guardContext?.todayIso ?? getDateIsoInTimeZone(options?.guardContext?.timeZone ?? zoneOfSnapshot(options?.settingsSnapshot));
  const frag = collectProposalFragments(fnCalls, { fallbackDateIso });
  const rawProposal: PendingProposal = {
    summaryAr: frag.summaryAr || settingsPatchProposal?.summaryAr || 'اقتراح تعديل على التقويم والمهام',
    actions: [],
    ...frag,
    profileUpdates,
    appSettings,
    settingsPatchProposal,
    status: 'pending',
    fromTextFallback: isFromFallback || undefined,
  };

  // Calendar text reaches the model fenced; the fence must not be written back to Google.
  rawProposal.actions = rawProposal.actions.map((a) => ({
    ...a,
    ...(a.title && { title: stripFenceTags(a.title) }),
    ...(a.description && { description: stripFenceTags(a.description) }),
  }));

  if (!hasProposalPayload(rawProposal)) return undefined;

  const guardCtx: GeminiScheduleGuardContext | null =
    options?.guardContext ??
    (options?.settingsSnapshot?.lifeProfile
      ? {
          lifeProfile: options.settingsSnapshot.lifeProfile,
          freeWindows: options.settingsSnapshot.freeWindows,
        }
      : null);

  if (guardCtx && !options?.skipScheduleGuard) {
    const guarded = validateGeminiScheduleProposal(rawProposal, guardCtx);
    return guarded.filteredProposal;
  }

  return rawProposal;
}

