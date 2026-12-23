import { useCallback, useEffect, useRef, useState } from 'react';
import { openAppSystemSettings } from '../../services/androidPermissions';
import {
  VOICE_COMMANDS,
  VOICE_SAMPLES_PER_COMMAND,
  hasVoiceAlarmBridge,
  sendVoiceCommand,
  subscribeVoiceAlarm,
  type VoiceAlarmState,
  type VoiceCommand,
  type VoiceCounts,
} from '../../services/voiceAlarmBridge';

export interface VoiceEnrollmentController {
  visible: boolean;
  state: VoiceAlarmState | null;
  enrolling: boolean;
  confirmDelete: boolean;
  activeCommand: VoiceCommand | null;
  allRecorded: boolean;
  startEnroll: () => void;
  cancelEnroll: () => void;
  recordSample: (command: VoiceCommand) => void;
  finishEnroll: () => void;
  requestMic: () => void;
  openSystemSettings: () => void;
  downloadModel: () => void;
  requestDelete: () => void;
  cancelDelete: () => void;
  confirmDeleteVoiceprint: () => void;
}

export function getActiveEnrollCommand(counts: VoiceCounts): VoiceCommand | null {
  for (const cmd of VOICE_COMMANDS) {
    if (counts[cmd] < VOICE_SAMPLES_PER_COMMAND) return cmd;
  }
  return null;
}

export function isEnrollmentComplete(counts: VoiceCounts): boolean {
  return getActiveEnrollCommand(counts) === null;
}

export function useVoiceEnrollment(): VoiceEnrollmentController {
  const [hasBridge] = useState<boolean>(() => hasVoiceAlarmBridge());
  const [state, setState] = useState<VoiceAlarmState | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const enrollingRef = useRef(false);
  const phaseRef = useRef<VoiceAlarmState['phase']>('idle');
  const pendingStartRef = useRef(false);
  const savingRef = useRef(false);

  const setEnrollingSync = useCallback((next: boolean) => {
    enrollingRef.current = next;
    setEnrolling(next);
  }, []);

  useEffect(() => {
    if (!hasBridge) return;

    const handleState = (next: VoiceAlarmState) => {
      phaseRef.current = next.phase;
      setState(next);

      if (next.phase === 'saving') {
        savingRef.current = true;
      } else if (savingRef.current && next.phase === 'idle') {
        savingRef.current = false;
        if (next.enrolled && !next.needsReenroll && !next.error) {
          setEnrollingSync(false);
        }
      }

      if (pendingStartRef.current) {
        if (next.mic === 'blocked') {
          pendingStartRef.current = false;
        } else if (next.mic === 'granted' && next.model === 'missing') {
          sendVoiceCommand({ op: 'model.download' });
        } else if (next.mic === 'granted' && next.model === 'error') {
          pendingStartRef.current = false;
        } else if (next.mic === 'granted' && next.model === 'ready') {
          pendingStartRef.current = false;
          setConfirmDelete(false);
          setEnrollingSync(true);
          sendVoiceCommand({ op: 'enroll.start' });
        }
      }
    };

    const unsub = subscribeVoiceAlarm(handleState);
    sendVoiceCommand({ op: 'status' });

    const onPermissionsChanged = () => sendVoiceCommand({ op: 'status' });
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        pendingStartRef.current = false;
        if (enrollingRef.current || phaseRef.current === 'recording') {
          setEnrollingSync(false);
          sendVoiceCommand({ op: 'enroll.cancel' });
        }
      } else if (document.visibilityState === 'visible') {
        sendVoiceCommand({ op: 'status' });
      }
    };

    window.addEventListener('dayrhythm:permissions-changed', onPermissionsChanged);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      unsub();
      window.removeEventListener('dayrhythm:permissions-changed', onPermissionsChanged);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (enrollingRef.current || phaseRef.current === 'recording') {
        enrollingRef.current = false;
        sendVoiceCommand({ op: 'enroll.cancel' });
      }
    };
  }, [hasBridge, setEnrollingSync]);

  const startEnroll = useCallback(() => {
    if (!state) return;
    setConfirmDelete(false);
    if (state.mic === 'blocked') {
      openAppSystemSettings();
      return;
    }
    if (state.mic === 'denied') {
      pendingStartRef.current = true;
      sendVoiceCommand({ op: 'mic.request' });
      return;
    }
    if (state.model === 'missing' || state.model === 'error') {
      pendingStartRef.current = true;
      sendVoiceCommand({ op: 'model.download' });
      return;
    }
    if (state.model === 'downloading') {
      pendingStartRef.current = true;
      return;
    }
    setEnrollingSync(true);
    sendVoiceCommand({ op: 'enroll.start' });
  }, [state, setEnrollingSync]);

  const cancelEnroll = useCallback(() => {
    pendingStartRef.current = false;
    savingRef.current = false;
    setEnrollingSync(false);
    sendVoiceCommand({ op: 'enroll.cancel' });
  }, [setEnrollingSync]);

  const recordSample = useCallback((command: VoiceCommand) => {
    sendVoiceCommand({ op: 'enroll.record', command });
  }, []);

  const finishEnroll = useCallback(() => {
    sendVoiceCommand({ op: 'enroll.finish' });
  }, []);

  const requestMic = useCallback(() => {
    sendVoiceCommand({ op: 'mic.request' });
  }, []);

  const downloadModel = useCallback(() => {
    sendVoiceCommand({ op: 'model.download' });
  }, []);

  const confirmDeleteVoiceprint = useCallback(() => {
    setConfirmDelete(false);
    setEnrollingSync(false);
    sendVoiceCommand({ op: 'delete' });
  }, [setEnrollingSync]);

  const counts = state?.counts ?? { done: 0, snooze: 0, dismiss: 0 };
  const activeCommand = getActiveEnrollCommand(counts);

  return {
    visible: hasBridge && Boolean(state?.supported),
    state,
    enrolling,
    confirmDelete,
    activeCommand,
    allRecorded: isEnrollmentComplete(counts),
    startEnroll,
    cancelEnroll,
    recordSample,
    finishEnroll,
    requestMic,
    openSystemSettings: openAppSystemSettings,
    downloadModel,
    requestDelete: () => setConfirmDelete(true),
    cancelDelete: () => setConfirmDelete(false),
    confirmDeleteVoiceprint,
  };
}
