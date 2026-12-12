import { useCallback, useEffect, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  ActiveTab,
  DualStreaks,
  QuietModeType,
  TaskSoundCategory,
} from '../types/dayrhythm';
import type { AppSyncSettings } from '../firebase/typesAndDefaults';
import { hasPermanentLink, startPermanentLink } from '../services/googleOfflineAccess';
import { stopContinuousAlert, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { triggerHapticWaveform } from '../engines/hapticsEngine';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { publishWidgetDeepLink } from '../services/widgetDeepLinkBus';
import { dispatchLaunchAction } from './launchActionRouter';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';

export interface UseAppMiscHandlersParams {
  authUser: { uid: string; email?: string | null; displayName?: string | null; photoURL?: string | null } | null;
  appSettingsRef: MutableRefObject<AppSyncSettings>;
  updateAppSettings: (patch: Partial<AppSyncSettings>) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  setNotificationPermission: Dispatch<SetStateAction<NotificationPermission | 'unsupported'>>;
  setWaterRemindersEnabled: Dispatch<SetStateAction<boolean>>;
  setSmartChargeAudioActive: Dispatch<SetStateAction<boolean>>;
  setActiveAudioAlert: Dispatch<SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: Dispatch<SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: Dispatch<SetStateAction<boolean>>;
  emitCrossDeviceSync: (type: 'alarm_dismiss', action: string) => void;
  shortcutHandledRef: MutableRefObject<boolean>;
  setActiveTab: Dispatch<SetStateAction<ActiveTab>>;
  handleLogWaterCup: (options?: { deferDriveBackup?: boolean }) => void;
  setStreaks: Dispatch<SetStateAction<DualStreaks>>;
  handleSetQuietMode: (mode: QuietModeType, durationMinutes: number) => void;
  setAutoStartVoice: Dispatch<SetStateAction<boolean>>;
  onOpenFocus?: () => void;
  localWriteLockUntilRef: MutableRefObject<number>;
  pushToTasksVaultImmediately: (patch?: Record<string, unknown>) => Promise<void>;
  pushFullCloudBackupImmediately: () => Promise<boolean | void>;
}

export function useAppMiscHandlers(p: UseAppMiscHandlersParams) {
  const {
    authUser,
    appSettingsRef,
    updateAppSettings,
    showToast,
    setNotificationPermission,
    setWaterRemindersEnabled,
    setSmartChargeAudioActive,
    setActiveAudioAlert,
    setPersistentAlert,
    setAlarmRinging,
    emitCrossDeviceSync,
    shortcutHandledRef,
    setActiveTab,
    handleLogWaterCup,
    setStreaks,
    handleSetQuietMode,
    setAutoStartVoice,
    onOpenFocus,
    localWriteLockUntilRef,
    pushToTasksVaultImmediately,
    pushFullCloudBackupImmediately,
  } = p;

  const [isStartingPermanentLink, setIsStartingPermanentLink] = useState(false);
  const [permanentLinkHintDismissed, setPermanentLinkHintDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dayrhythm_permanent_link_hint_dismissed_v1') === '1';
    } catch {
      return false;
    }
  });

  const handleStartPermanentLink = useCallback(async () => {
    if (!authUser) return;
    setIsStartingPermanentLink(true);
    try {
      await startPermanentLink({ uid: authUser.uid, loginHint: authUser.email });
    } catch (err: unknown) {
      setIsStartingPermanentLink(false);
      showToast(err instanceof Error ? err.message : 'تعذر بدء الربط الدائم.', 'error');
    }
  }, [authUser, showToast]);

  const handleToggleWaterReminders = useCallback(() => {
    const next = !appSettingsRef.current.waterRemindersEnabled;
    showToast(
      next
        ? '🔔 تم تفعيل تنبيهات كل كوب ماء تلقائياً حسب جدولك العلمي'
        : '🔕 تم إيقاف تنبيهات أكواب الماء مؤقتاً'
    );
    updateAppSettings({ waterRemindersEnabled: next });
  }, [appSettingsRef, showToast, updateAppSettings]);

  const handleRequestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      showToast('المتصفح لا يدعم إشعارات النظام — ستعمل التنبيهات الصوتية داخل التطبيق', 'warning');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === 'granted') {
        setWaterRemindersEnabled(true);
        showToast('🔔 تم تفعيل إشعارات النظام لكل كوب ماء وجرعة علاج بنجاح ✓', 'success');
      } else {
        showToast('تم رفض إشعارات المتصفح — ستظل التنبيهات الصوتية تعمل داخل التطبيق', 'warning');
      }
    } catch {
      showToast('تعذر طلب صلاحية الإشعارات — ستعمل التنبيهات الصوتية داخل التطبيق', 'error');
    }
  }, [setNotificationPermission, setWaterRemindersEnabled, showToast]);

  const handleDismissTwoWay = useCallback(() => {
    stopContinuousAlert();
    stopSmartChargeCompleteAlert();
    stopNativeAlerts();
    setSmartChargeAudioActive(false);
    setActiveAudioAlert(null);
    setPersistentAlert(null);
    setAlarmRinging(false);
    emitCrossDeviceSync('alarm_dismiss', 'dismiss');
    showToast('🔕 تم الإيقاف المتزامن على الموبايل والكمبيوتر في نفس اللحظة ✓', 'success');
  }, [emitCrossDeviceSync, setActiveAudioAlert, setAlarmRinging, setPersistentAlert, setSmartChargeAudioActive, showToast]);

  const runLaunchAction = useCallback((raw: string | null | undefined) => dispatchLaunchAction(raw, {
    openDashboard: () => setActiveTab('dashboard'),
    openAssistant: (autoVoice) => {
      setActiveTab('assistant');
      if (autoVoice) {
        setAutoStartVoice(true);
        showToast('🎙️ اختصار سريع: فتح شات Gemini بالصوت');
      }
    },
    logWaterShortcut: () => {
      handleLogWaterCup({ deferDriveBackup: true });
      triggerHapticWaveform('water_cup');
      showToast('💧 اختصار سريع: تم تسجيل +1 كوب ماء بنجاح ✓', 'success');
    },
    enableMeetingQuiet: () => {
      handleSetQuietMode('vibrate_only', 30);
      triggerHapticWaveform('water_cup');
    },
    openFocus: onOpenFocus,
    publishDeepLink: publishWidgetDeepLink,
  }), [handleLogWaterCup, handleSetQuietMode, onOpenFocus, setActiveTab, setAutoStartVoice, showToast]);

  useEffect(() => {
    if (shortcutHandledRef.current) return;
    const action = new URLSearchParams(window.location.search).get('action');
    if (!action) return;
    shortcutHandledRef.current = true;
    try { window.history.replaceState({}, '', window.location.pathname || '/'); } catch { /* ignore */ }
    runLaunchAction(action);
  }, [runLaunchAction, shortcutHandledRef]);

  useEffect(() => {
    const onWidgetAction = (ev: Event) => {
      const d = (ev as CustomEvent<string | { action?: string; taskId?: string }>).detail;
      const raw = typeof d === 'string' ? d : d?.action === 'open_task' && d.taskId ? `open_task:${d.taskId}` : d?.action;
      runLaunchAction(raw);
    };
    window.addEventListener('dayrhythm:widget-action', onWidgetAction);
    return () => window.removeEventListener('dayrhythm:widget-action', onWidgetAction);
  }, [runLaunchAction]);

  useEffect(() => {
    const onOpenAssistant = (ev: Event) => {
      const detail = (ev as CustomEvent<{ voice?: boolean }>).detail || {};
      setActiveTab('assistant');
      if (detail.voice) setAutoStartVoice(true);
    };
    window.addEventListener('dayrhythm:open-assistant', onOpenAssistant);
    return () => window.removeEventListener('dayrhythm:open-assistant', onOpenAssistant);
  }, [setActiveTab, setAutoStartVoice]);

  const handleToggleDailyCommitmentStreak = () => {
    localWriteLockUntilRef.current = Date.now() + 300;
    setStreaks((s) => {
      const nextDone = !s.dailyCommitmentDoneToday;
      const nextDays = nextDone ? s.dailyCommitmentDays + 1 : Math.max(0, s.dailyCommitmentDays - 1);
      const nextStreaks = { ...s, dailyCommitmentDoneToday: nextDone, dailyCommitmentDays: nextDays };
      void pushToTasksVaultImmediately({
        dailyCommitmentDays: nextDays,
        dailyCommitmentDoneToday: nextDone,
      });
      void pushFullCloudBackupImmediately();
      return nextStreaks;
    });
  };

  return {
    isStartingPermanentLink,
    permanentLinkHintDismissed,
    setPermanentLinkHintDismissed,
    handleStartPermanentLink,
    handleToggleWaterReminders,
    handleRequestNotificationPermission,
    handleDismissTwoWay,
    handleToggleDailyCommitmentStreak,
  };
}
