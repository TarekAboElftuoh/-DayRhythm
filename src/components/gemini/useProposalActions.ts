import { useState } from 'react';
import type React from 'react';
import type {
  AppSettingsPatch,
  CalendarActionProposal,
  CalendarExecutionResult,
  CreativeActivityActionProposal,
  CreativeExecutionResult,
  HabitActionProposal,
  HabitExecutionResult,
  LifeProfile,
  MedicationActionProposal,
  MedicationExecutionResult,
  MemoryActionProposal,
  PendingProposal,
  PersistedChatMessage,
  SettingsSnapshotContext,
  TaskActionProposal,
  TaskExecutionResult,
  UnifiedSettingsPatch,
} from '../../types/dayrhythm';
import type { AiRuntimeActionLists, AiRuntimeActions } from '../../types/rhythm/aiActions';
import { validateAndNormalizeSettingsPatch } from '../../utils/settingsPatchValidator';
import { cleanDisplayMessageText } from '../../services/geminiClient';
import { getAiAccount, isAiAccount, type AiAccountScope } from '../../ai/memory/accountScope';
import { keepUnfinished } from './partialProposal';
import { countProposalItems, hasProposalPayload, runtimeActionKeys } from '../../services/geminiSanitizer/proposalPayload';

interface UseProposalActionsArgs {
  lifeProfile: LifeProfile;
  currentSettingsSnapshot?: SettingsSnapshotContext;
  onApplySettingsPatch?: (patch: UnifiedSettingsPatch) => Promise<void> | void;
  onApplyAppSettings?: (patch: AppSettingsPatch) => void;
  onApplyProfileUpdates: (patch: Partial<LifeProfile>) => void;
  onExecuteMemoryActions: (memoryActions: MemoryActionProposal[]) => void;
  onExecuteCalendarActions: (
    actions: CalendarActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[]; queued?: boolean }>;
  onExecuteTaskActions: (
    taskActions: TaskActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: TaskExecutionResult[]; queued?: boolean }>;
  onExecuteMedicationActions: (
    medicationActions: MedicationActionProposal[],
    linkedCalendarIds?: Record<string, string>
  ) => Promise<MedicationExecutionResult[]>;
  onExecuteCreativeActions: (
    creativeActions: CreativeActivityActionProposal[],
    linkedCalendarIds?: Record<string, string>
  ) => Promise<CreativeExecutionResult[]>;
  onExecuteHabitActions?: (habitActions: HabitActionProposal[]) => Promise<HabitExecutionResult[]>;
  onConfirmed?: (id: string, proposal: PendingProposal) => void;
  runtimeActions?: AiRuntimeActions;
  onChangeMessages: React.Dispatch<React.SetStateAction<PersistedChatMessage[]>>;
}

const executingAccounts = new WeakSet<AiAccountScope>();

export function useProposalActions({
  lifeProfile,
  currentSettingsSnapshot,
  onApplySettingsPatch,
  onApplyAppSettings,
  onApplyProfileUpdates,
  onExecuteMemoryActions,
  onExecuteCalendarActions,
  onExecuteTaskActions,
  onExecuteMedicationActions,
  onExecuteCreativeActions,
  onExecuteHabitActions,
  runtimeActions,
  onConfirmed,
  onChangeMessages,
}: UseProposalActionsArgs) {
  const account = getAiAccount();
  const [executingProposalId, setExecutingProposalId] = useState<string | null>(null);

  const handleConfirmProposal = async (msgId: string, proposal: PendingProposal) => {
    if (proposal.status !== 'pending' || executingAccounts.has(account) || !isAiAccount(account)) return;
    const checkAccount = () => account.signal.throwIfAborted();
    executingAccounts.add(account);
    const {
      actions, taskActions = [], medicationActions = [], creativeActions = [],
      profileUpdates, memoryActions = [], appSettings, settingsPatchProposal, habitActions = [],
    } = proposal;
    setExecutingProposalId(msgId);
    const done: Array<keyof PendingProposal> = [];
    try {
      if (!hasProposalPayload(proposal)) throw new Error('لا توجد تعديلات قابلة للتنفيذ');
      if (habitActions.length > 0 && !onExecuteHabitActions) {
        throw new Error('تنفيذ تعديلات العادات غير متاح');
      }
      // Resolve every requested executor before applying any part of a mixed proposal.
      const runtimeLists: Partial<AiRuntimeActionLists> = proposal;
      const runRuntimeActions = runtimeActionKeys.map(<K extends keyof AiRuntimeActionLists>(key: K) => {
        const items = runtimeLists[key];
        if (!items?.length) return undefined;
        const execute = runtimeActions?.[key];
        if (!execute) throw new Error('تنفيذ بعض التعديلات المقترحة غير متاح في هذا الإصدار');
        return async () => { await execute(items); done.push(key); };
      });
      const links: Array<{ title: string; htmlLink: string }> = [];
      const linkedCalendarIds: Record<string, string> = {};
      let queuedOffline = false;

      if (
        settingsPatchProposal ||
        (appSettings && Object.keys(appSettings).length > 0) ||
        (profileUpdates && Object.keys(profileUpdates).length > 0)
      ) {
        const rawCombined: Record<string, unknown> = {
          ...(profileUpdates ?? {}),
          ...(appSettings ?? {}),
          ...(settingsPatchProposal?.patch ?? {}),
        };
        const validated = validateAndNormalizeSettingsPatch(
          lifeProfile,
          rawCombined,
          currentSettingsSnapshot
        );
        if (validated.hasChanges) {
          if (onApplySettingsPatch) {
            await onApplySettingsPatch(validated.normalizedPatch);
            checkAccount();
          } else {
            const hasAppSettings = Object.keys(validated.appSettingsPatch).length > 0;
            if (
              (hasAppSettings && !onApplyAppSettings) ||
              validated.fastingOverride !== undefined ||
              validated.sanctuaryOverrideUntilMs !== undefined ||
              validated.cancelActiveSanctuaryEarly ||
              validated.travelStatePatch !== undefined ||
              validated.medicationFastingPolicies.length > 0
            ) {
              throw new Error('تنفيذ بعض تعديلات الإعدادات غير متاح');
            }
            if (hasAppSettings) onApplyAppSettings?.(validated.appSettingsPatch);
            if (Object.keys(validated.profilePatch).length > 0) {
              onApplyProfileUpdates(validated.profilePatch);
            }
          }
        } else if (countProposalItems(proposal, 0) === 0) {
          throw new Error(validated.warnings[0] ?? validated.errors[0] ?? 'لا توجد تعديلات قابلة للتنفيذ');
        }
      }
      done.push('settingsPatchProposal', 'appSettings', 'profileUpdates');

      if (memoryActions.length > 0) {
        onExecuteMemoryActions(memoryActions);
        done.push('memoryActions');
      }
      if (actions.length > 0) {
        const calRes = await onExecuteCalendarActions(actions);
        done.push('actions');
        checkAccount();
        if (calRes.queued) queuedOffline = true;
        calRes.results.forEach((r) => {
          if (r.htmlLink) links.push({ title: r.title, htmlLink: r.htmlLink });
          if (r.id) {
            for (const mAct of medicationActions) {
              if (r.title.includes(mAct.name)) linkedCalendarIds[mAct.name] = r.id;
            }
            for (const cAct of creativeActions) {
              if (r.title.includes(cAct.name)) linkedCalendarIds[cAct.name] = r.id;
            }
          }
        });
      }
      if (taskActions.length > 0) {
        const taskRes = await onExecuteTaskActions(taskActions);
        done.push('taskActions');
        checkAccount();
        if (taskRes.queued) queuedOffline = true;
      }
      if (medicationActions.length > 0) {
        await onExecuteMedicationActions(medicationActions, linkedCalendarIds);
        done.push('medicationActions');
        checkAccount();
      }
      if (creativeActions.length > 0) {
        await onExecuteCreativeActions(creativeActions, linkedCalendarIds);
        done.push('creativeActions');
        checkAccount();
      }
      if (habitActions.length > 0 && onExecuteHabitActions) {
        await onExecuteHabitActions(habitActions);
        done.push('habitActions');
        checkAccount();
      }
      for (const execute of runRuntimeActions) {
        await execute?.();
        checkAccount();
      }
      const queuedNote = queuedOffline
        ? '\n\nلا يوجد اتصال بالإنترنت — تم حفظ التعديل وسيُنفّذ في Google تلقائياً عند عودة الاتصال'
        : '';
      onChangeMessages((prev) =>
        prev.map((m): PersistedChatMessage => {
          if (!isAiAccount(account) || m.id !== msgId) return m;
          const prop = m.pendingProposal;
          return {
            ...m,
            text: queuedNote
              ? `${cleanDisplayMessageText(m.text)}${queuedNote}`
              : cleanDisplayMessageText(m.text),
            pendingProposal: prop ? { ...prop, status: 'confirmed' as const } : m.pendingProposal,
            executionLinks: links.length > 0 ? links : m.executionLinks,
          };
        })
      );
    } catch (err: unknown) {
      if (!isAiAccount(account)) return;
      const msg = err instanceof Error ? err.message : 'تعذر تنفيذ التعديل';
      onChangeMessages((prev) => [
        ...keepUnfinished(prev, msgId, done),
        { id: `exec-err-${Date.now()}`, role: 'model', mode: 'chat', text: msg, error: true },
      ]);
      return;
    } finally {
      executingAccounts.delete(account);
      setExecutingProposalId((current) => current === msgId ? null : current);
    }
    if (isAiAccount(account)) onConfirmed?.(msgId, proposal);
  };

  const handleCancelProposal = (msgId: string) => {
    onChangeMessages((prev) =>
      prev.map((m): PersistedChatMessage => {
        if (m.id !== msgId) return m;
        const prop = m.pendingProposal;
        return {
          ...m,
          text: cleanDisplayMessageText(m.text),
          pendingProposal: prop ? { ...prop, status: 'cancelled' as const } : m.pendingProposal,
        };
      })
    );
  };

  return { executingProposalId, handleConfirmProposal, handleCancelProposal };
}
