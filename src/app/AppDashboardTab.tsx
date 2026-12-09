import { isWindowsWebView } from './alertMatch';
import React from 'react';
import { DashboardView } from '../components/DashboardView';
import type { AppControllerModel } from './useAppController';

export const AppDashboardTab: React.FC<{ a: AppControllerModel }> = ({ a }) => {
  const {
    language, prayers, useOfflineDemo, setUseOfflineDemo, handleToggleComplete, handleDeleteBlock, handleRestoreBlock, handleRestoreAllDeleted, lastDeletedBlock, shakeUndoSecondsLeft, handleTriggerShakeUndo, hydrationToday, hydrationHistory, handleLogWaterCup, handleToggleWaterSlot, medications, handleToggleMedication, handleToggleMedicationDate, handleRefillMedication, handleAddMedication, handleDeleteMedication, pomodoro, setIsPomodoroModalOpen, travelState, handleSetQuietMode, needsAuth, prayersReady, locationResolutionState, authUser, isLoggingIn, calendarEvents, googleTasks, handleGoogleSignIn, handleExecuteCalendarActions, handleExecuteTaskActions, handleSelectTab, batteryGuard, phoneBattery, phoneChargeLimitPct, phoneChargeAlertDismissed, handleStopSmartChargeAlert, smartChargeAudioActive, lifeProfile, dailyRhythmPlan, setIsLifeProfileModalOpen, activeSanctuary, handleCancelActiveSanctuaryEarly, silentNotifications, handleClearSilentNotifications, activeAudioAlert, persistentAlert, handleAcknowledgeAudioAlert, triggerTaskAlert, weatherInfo, activeTimeZone, handleOpenAssistantWithPrompt, todayCalendarMeta, creativePlacements, handleToggleCreativeToday, handleDeleteCreativeActivity, handleScheduleCreativeInCalendar, waterRemindersEnabled, notificationPermission, handleToggleWaterReminders, handleRequestNotificationPermission, tomorrowAlert, lowEnergyActive, handleToggleLowEnergyToday, lastDeletedWorkspaceItem, handleUndoWorkspaceDelete, setLastDeletedWorkspaceItem, sunlightSessions, sunlightSettings, habits, resolvedHabits, handleAddHabit, handleUpdateHabit, handleToggleHabitToday, handleDeleteHabit, handleToggleHabitStatus, handleToggleHabitLockMerge, liveBlocks, handleExecuteMedicationActions, dayTasks, showToast,
  } = a;

  return (
    <DashboardView
            language={language}
            dayTasks={dayTasks}
            prayers={prayers}
            blocks={liveBlocks}
            useOfflineDemo={useOfflineDemo}
            onToggleOfflineDemo={() => setUseOfflineDemo((v: boolean) => !v)}
            onToggleComplete={handleToggleComplete}
            onDeleteBlock={handleDeleteBlock}
            onRestoreBlock={handleRestoreBlock}
            onRestoreAllDeleted={handleRestoreAllDeleted}
            lastDeletedBlock={lastDeletedBlock}
            shakeUndoSecondsLeft={shakeUndoSecondsLeft}
            onTriggerShakeUndo={handleTriggerShakeUndo}
            hydrationToday={hydrationToday}
            hydrationHistory={hydrationHistory}
            onLogWaterCup={handleLogWaterCup}
            onToggleWaterSlot={handleToggleWaterSlot}
            medications={medications}
            onToggleMedication={handleToggleMedication}
            onToggleMedicationDate={handleToggleMedicationDate}
            onRefillMedication={handleRefillMedication}
            onAddMedication={handleAddMedication}
            onUpdateMedication={(proposal) => void handleExecuteMedicationActions([proposal])}
            onDeleteMedication={handleDeleteMedication}
            showToast={showToast}
            pomodoro={pomodoro}
            onOpenPomodoro={() => setIsPomodoroModalOpen(true)}
            travelState={travelState}
            onSetQuietMode={handleSetQuietMode}
            calendarConnected={!needsAuth}
            prayersReady={prayersReady}
            locationResolutionState={locationResolutionState}
            calendarUserEmail={authUser?.email ?? undefined}
            isLoggingIn={isLoggingIn}
            calendarEvents={calendarEvents}
            googleTasks={googleTasks}
            onGoogleSignIn={handleGoogleSignIn}
            onExecuteCalendarActions={handleExecuteCalendarActions}
            onExecuteTaskActions={handleExecuteTaskActions}
            onOpenAssistant={() => handleSelectTab('assistant')}
            batteryGuard={batteryGuard}
            phoneBattery={phoneBattery}
            phoneChargeLimitPct={phoneChargeLimitPct}
            phoneChargeAlertDismissed={phoneChargeAlertDismissed}
            onDismissPhoneChargeAlert={handleStopSmartChargeAlert}
            smartChargeAudioActive={smartChargeAudioActive}
            lifeProfile={lifeProfile}
            dailyRhythmPlan={dailyRhythmPlan}
            onOpenLifeProfile={() => setIsLifeProfileModalOpen(true)}
            activeSanctuary={activeSanctuary}
            onCancelActiveSanctuaryEarly={handleCancelActiveSanctuaryEarly}
            silentNotifications={silentNotifications}
            onClearSilentNotifications={handleClearSilentNotifications}
            activeAudioAlert={activeAudioAlert}
            hasPersistentAlert={Boolean(persistentAlert) && !isWindowsWebView()}
            onAcknowledgeAudioAlert={handleAcknowledgeAudioAlert}
            onTriggerTaskAlert={triggerTaskAlert}
            weatherInfo={weatherInfo}
            activeTimeZone={activeTimeZone}
            onOpenAssistantWithPrompt={handleOpenAssistantWithPrompt}
            todayCalendarMeta={todayCalendarMeta}
            creativePlacements={creativePlacements}
            onToggleCreativeToday={handleToggleCreativeToday}
            onDeleteCreativeActivity={handleDeleteCreativeActivity}
            onScheduleCreativeInCalendar={handleScheduleCreativeInCalendar}
            waterRemindersEnabled={waterRemindersEnabled}
            notificationPermission={notificationPermission}
            onToggleWaterReminders={handleToggleWaterReminders}
            onRequestNotificationPermission={handleRequestNotificationPermission}
            tomorrowAlert={tomorrowAlert}
            lowEnergyActive={lowEnergyActive}
            onToggleLowEnergyToday={handleToggleLowEnergyToday}
            lastDeletedWorkspaceItem={lastDeletedWorkspaceItem}
            onUndoWorkspaceDelete={handleUndoWorkspaceDelete}
            onDismissWorkspaceUndo={() => setLastDeletedWorkspaceItem(null)}
            sunlightSessions={sunlightSessions}
            sunlightEnabled={sunlightSettings.enabled}
            sunlightSettings={sunlightSettings}
            habits={habits}
            resolvedHabits={resolvedHabits}
            onAddHabit={handleAddHabit}
            onUpdateHabit={handleUpdateHabit}
            onToggleHabitToday={handleToggleHabitToday}
            onDeleteHabit={handleDeleteHabit}
            onToggleHabitStatus={handleToggleHabitStatus}
            onToggleHabitLockMerge={handleToggleHabitLockMerge}
          />
  );
};
