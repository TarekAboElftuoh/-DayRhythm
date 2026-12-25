import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Mic } from 'lucide-react';
import { openAppSystemSettings } from '../../services/androidPermissions';
import { haptic } from '../../services/hapticBridge';
import {
  sendVoiceCommand,
  subscribeVoiceAlarm,
  type VoiceAlarmState,
} from '../../services/voiceAlarmBridge';
import { GlassButton } from '../ui/GlassButton';
import { SettingsGroup, SettingsRow } from '../ui/SettingsGroup';

const COMMANDS_HINT = 'وقت الرنة قول «تم» أو «تأجيل» أو «إلغاء».';
const SAFETY_HINT = 'تنبيهات الأدوية يدوي فقط بالأزرار دايمًا.';
const TRIAL_HINT = 'تجربة فقط: الأمر الصوتي بيظهر على الشاشة ومش بيتنفّذ. قفل التنبيه بالأزرار.';

interface PhoneVoiceAlarmCardProps {
  state?: VoiceAlarmState;
}

function useVoiceAlarmState(): VoiceAlarmState | null {
  const [state, setState] = useState<VoiceAlarmState | null>(null);
  useEffect(() => {
    const unsubscribe = subscribeVoiceAlarm(setState);
    const refresh = () => sendVoiceCommand({ op: 'status' });
    refresh();
    window.addEventListener('dayrhythm:permissions-changed', refresh);
    return () => {
      unsubscribe();
      window.removeEventListener('dayrhythm:permissions-changed', refresh);
    };
  }, []);
  return state;
}

/** Android-only microphone permission for alarm voice commands. Hidden until DayRhythmVoice reports supported:true. */
export const PhoneVoiceAlarmCard: React.FC<PhoneVoiceAlarmCardProps> = (props) => {
  const live = useVoiceAlarmState();
  const state = props.state ?? live;
  if (!state?.supported) return null;

  const granted = state.mic === 'granted';
  const hint = [COMMANDS_HINT, state.testMode !== false && TRIAL_HINT, SAFETY_HINT].filter(Boolean).join(' ');
  const label = granted ? (
    <span className="inline-flex items-center gap-1.5 text-[var(--dr-success)] sun:text-emerald-700">
      <CheckCircle2 strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>المايك مسموح</span>
    </span>
  ) : state.mic === 'blocked' ? 'إذن المايكروفون محظور من إعدادات النظام' : 'المايك لسه مش مسموح';

  return (
    <SettingsGroup title="أوامر المنبه بالصوت" topic="alerts">
      <SettingsRow label={label} hint={hint} stacked>
        {!granted && (
          <div className="pt-1">
            <GlassButton
              size="sm"
              onClick={() => {
                haptic('tick');
                if (state.mic === 'blocked') openAppSystemSettings();
                else sendVoiceCommand({ op: 'mic.request' });
              }}
              className="text-xs font-semibold"
              icon={state.mic === 'blocked'
                ? <ExternalLink strokeWidth={1.75} className="h-4 w-4" />
                : <Mic strokeWidth={1.75} className="h-4 w-4" />}
            >
              <span>{state.mic === 'blocked' ? 'فتح إعدادات التطبيق' : 'السماح بالمايك'}</span>
            </GlassButton>
          </div>
        )}
      </SettingsRow>
    </SettingsGroup>
  );
};
