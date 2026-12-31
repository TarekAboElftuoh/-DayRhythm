import React from 'react';
import { preloadable } from '../components/ui/preloadable';
import { isRolloverMode } from '../utils/rolloverMode';
import { useCurrentMinuteTick } from './stores/clockStore';
import { useSyncStatus } from './stores/syncStatusStore';
import { useAiRuntimeActions } from './useAiRuntimeActions';
import type { AppControllerModel } from './useAppController';

const importAssistant = () => import('../components/GeminiAssistantView').then((m) => ({ default: m.GeminiAssistantView }));
const { Component: GeminiAssistantView, preload: preloadAssistant } = preloadable(importAssistant);
export { preloadAssistant };

/** The assistant and the live state it sends. Refreshes each minute while open: the timer and day check read the clock. */
export const AppAssistantTab: React.FC<{ a: AppControllerModel; isActive: boolean }> = ({ a, isActive }) => {
  const {
    language, activeLocation, assistantContextSummary, needsAuth, authUser, isLoggingIn, calendarEvents, dayTasks,
    medications, creativePlacements, habits, resolvedHabits, loadingEvents, chatMessages, setChatMessages,
    handleResetChatMode, handleGoogleSignIn, handleGoogleSignOut, refreshWorkspace, handleExecuteCalendarActions,
    handleExecuteTaskActions, handleExecuteMedicationActions, handleExecuteCreativeActions, handleExecuteHabitActions,
    handleUpdateLifeProfile, handleApplyAppSettings, handleApplySettingsPatch, currentSettingsSnapshot,
    handleExecuteMemoryActions, setIsLifeProfileModalOpen, pendingAssistantPrompt, setPendingAssistantPrompt,
    memories, lifeProfile, handleAddMemory, handleUpdateMemory, handleDeleteMemory, handleSaveCloudApiUrl,
  } = a;
  useCurrentMinuteTick(isActive);
  const googleLastSyncedIso = useSyncStatus((s) => s.googleLastSyncedIso);
  const ai = useAiRuntimeActions(a);

  return (
    <GeminiAssistantView
      isActive={isActive}
      language={language}
      activeLocation={activeLocation}
      contextSummary={assistantContextSummary}
      needsAuth={needsAuth}
      authUser={authUser}
      isLoggingIn={isLoggingIn}
      calendarEvents={calendarEvents}
      dayTasks={dayTasks.tasks}
      medications={medications}
      creativePlacements={creativePlacements}
      habits={habits}
      resolvedHabits={resolvedHabits}
      loadingEvents={loadingEvents}
      messages={chatMessages}
      onChangeMessages={setChatMessages}
      onResetChat={handleResetChatMode}
      onGoogleSignIn={handleGoogleSignIn}
      onGoogleSignOut={handleGoogleSignOut}
      onRefreshWorkspace={() => refreshWorkspace()}
      onExecuteCalendarActions={handleExecuteCalendarActions}
      onExecuteTaskActions={handleExecuteTaskActions}
      onExecuteMedicationActions={handleExecuteMedicationActions}
      onExecuteCreativeActions={handleExecuteCreativeActions}
      onExecuteHabitActions={handleExecuteHabitActions}
      onApplyProfileUpdates={handleUpdateLifeProfile}
      onApplyAppSettings={handleApplyAppSettings}
      onApplySettingsPatch={async (patch) => {
        await handleApplySettingsPatch(patch);
        const { taskRolloverMode } = patch as { taskRolloverMode?: unknown };
        if (isRolloverMode(taskRolloverMode)) dayTasks.setRolloverMode(taskRolloverMode);
      }}
      currentSettingsSnapshot={currentSettingsSnapshot}
      runtimeActions={ai.runtimeActions}
      dayState={{
        runtime: ai.runtime,
        dateIso: a.todayCairoIso, location: a.activeLocation, timeZone: a.activeTimeZone,
        plan: a.dailyRhythmPlan, prayers: a.prayers, sunSessions: a.sunlightSessions,
        sunlightSettings: a.sunlightSettings, blocks: a.liveBlocks, hydrationHistory: a.hydrationHistory,
        weather: a.weatherInfo,
        sync: {
          status: a.googleLinkState,
          lastSyncedAt: googleLastSyncedIso || null,
          pendingQueueCount: a.queuedGoogleOpsCount,
        },
      }}
      onExecuteMemoryActions={handleExecuteMemoryActions}
      onOpenLifeProfile={() => setIsLifeProfileModalOpen(true)}
      initialPrompt={pendingAssistantPrompt}
      onConsumeInitialPrompt={() => setPendingAssistantPrompt(null)}
      memoryCount={memories.length}
      memories={memories}
      lifeProfile={lifeProfile}
      onAddMemory={handleAddMemory}
      onUpdateMemory={handleUpdateMemory}
      onDeleteMemory={handleDeleteMemory}
      onSaveCloudApiUrl={handleSaveCloudApiUrl}
    />
  );
};
