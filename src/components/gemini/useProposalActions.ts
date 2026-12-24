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
import { cleanDisplayMessageText } from '../../services/geminiClient';
import { getAiAccount, isAiAccount, type AiAccountScope } from '../../ai/memory/accountScope';
import { applyProposalSettings, keepUnfinished } from './partialProposal';
import { hasProposalPayload, runtimeActionKeys } from '../../services/geminiSanitizer/proposalPayload';
import {
  bindUndoExecutors, busyAccounts, calendarSteps, creativeSteps, habitSteps, medicationSteps, recordUndo,
  snapshotHabits, snapshotTasks, taskSteps, waterSteps,
} from '../../app/aiUndoLog';

interface UseProposalActionsArgs {
  lifeProfile: LifeProfile;
  currentSettingsSnapshot?: SettingsSnapshotContext;
  onApplySettingsPatch?: (patch: UnifiedSettingsPatch) => Promise<void> | void;
  onApplyAppSettings?: (patch: AppSettingsPatch) => void;
  onApplyProfileUpdates: (patch: Partial<LifeProfile>) => void;
  onExecuteMemoryActions: (memoryActions: MemoryActionProposal[]) => void;
  onExecuteCalendarActions: (
    actions: CalendarActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[]; queued?: boolean; queueReason?: 'offline' | 'auth' }>;
  onExecuteTaskActions: (
    taskActions: TaskActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: TaskExecutionResult[]; queued?: boolean; queueReason?: 'offline' | 'auth' }>;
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

export function formatQueuedProposalNote(reason: 'offline' | 'auth' | null): string {
  if (reason === 'offline') return '\n\nلا يوجد اتصال بالإنترنت — تم حفظ التعديل وسيُنفّذ في Google تلقائياً عند عودة الاتصال';
  if (reason === 'auth') return '\n\nانتهت جلسة Google — تم حفظ التعديل محلياً وسيُزامن بعد تجديد الجلسة من الإعدادات';
  return '';
}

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
  // Rebound every render: the task and calendar executors close over the current store.
  bindUndoExecutors({
    calendar: onExecuteCalendarActions,
    task: onExecuteTaskActions,
    medication: (items) => onExecuteMedicationActions(items as MedicationActionProposal[]),
    creative: onExecuteCreativeActions,
    habit: onExecuteHabitActions,
    water: runtimeActions?.hydrationActions,
  });

  const handleConfirmProposal = async (msgId: string, proposal: PendingProposal) => {
    if (proposal.status !== 'pending' || busyAccounts.has(account) || !isAiAccount(account)) return;
    const checkAccount = () => account.signal.throwIfAborted();
    busyAccounts.add(account);
    const {
      actions, taskActions = [], medicationActions = [], creativeActions = [], memoryActions = [], habitActions = [],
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
        return async () => {
          await execute(items);
          done.push(key);
          recordUndo(msgId, account, items.length,
            key === 'hydrationActions' ? waterSteps(runtimeLists.hydrationActions ?? []) : []);
        };
      });
      const links: Array<{ title: string; htmlLink: string }> = [];
      const linkedCalendarIds: Record<string, string> = {};
      let queuedReason: 'offline' | 'auth' | null = null;
      const markQueued = (reason?: 'offline' | 'auth') => {
        const next = reason ?? (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'auth');
        if (queuedReason !== 'offline') queuedReason = next;
      };

      const settingsDeps = {
        lifeProfile, currentSettingsSnapshot, onApplySettingsPatch, onApplyAppSettings, onApplyProfileUpdates,
      };
      if (await applyProposalSettings(proposal, settingsDeps)) {
        checkAccount();
        done.push('settingsPatchProposal', 'appSettings', 'profileUpdates');
        recordUndo(msgId, account, 1);
      }

      if (memoryActions.length > 0) {
        onExecuteMemoryActions(memoryActions);
        done.push('memoryActions');
        recordUndo(msgId, account, memoryActions.length);
      }
      if (actions.length > 0) {
        const calRes = await onExecuteCalendarActions(actions);
        done.push('actions');
        checkAccount();
        recordUndo(msgId, account, actions.length, calendarSteps(actions, calRes.results));
        if (calRes.queued) markQueued(calRes.queueReason);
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
        const before = snapshotTasks();
        const taskRes = await onExecuteTaskActions(taskActions);
        done.push('taskActions');
        checkAccount();
        recordUndo(msgId, account, taskActions.length, taskSteps(taskRes.results, before));
        if (taskRes.queued) markQueued(taskRes.queueReason);
      }
      if (medicationActions.length > 0) {
        const medRes = await onExecuteMedicationActions(medicationActions, linkedCalendarIds);
        done.push('medicationActions');
        checkAccount();
        recordUndo(msgId, account, medicationActions.length, medicationSteps(medicationActions, medRes));
      }
      if (creativeActions.length > 0) {
        const creativeRes = await onExecuteCreativeActions(creativeActions, linkedCalendarIds);
        done.push('creativeActions');
        checkAccount();
        recordUndo(msgId, account, creativeActions.length, creativeSteps(creativeRes));
      }
      if (habitActions.length > 0 && onExecuteHabitActions) {
        const habitsBefore = snapshotHabits();
        const habitRes = await onExecuteHabitActions(habitActions);
        done.push('habitActions');
        checkAccount();
        recordUndo(msgId, account, habitActions.length, habitSteps(habitRes, habitsBefore));
      }
      for (const execute of runRuntimeActions) {
        await execute?.();
        checkAccount();
      }
      const queuedNote = formatQueuedProposalNote(queuedReason);
      onChangeMessages((prev) =>
        prev.map((m): PersistedChatMessage => {
          if (!isAiAccount(account) || m.id !== msgId) return m;
          return {
            ...m,
            text: queuedNote
              ? `${cleanDisplayMessageText(m.text)}${queuedNote}`
              : cleanDisplayMessageText(m.text),
            pendingProposal: m.pendingProposal ? { ...proposal, status: 'confirmed' as const } : m.pendingProposal,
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
      busyAccounts.delete(account);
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
