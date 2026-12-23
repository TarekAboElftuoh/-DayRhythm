import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FlaskConical,
  Mic,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { GlassButton } from '../ui/GlassButton';
import { SettingsGroup, SettingsRow } from '../ui/SettingsGroup';
import {
  useVoiceEnrollment,
  type VoiceEnrollmentController,
} from './useVoiceEnrollment';
import { VoiceEnrollSteps } from './VoiceEnrollSteps';

const SAFETY_HINT =
  'بصمة صوتك متشفّرة على الموبايل ده بس. تنبيهات الأدوية يدوي فقط بالأزرار دايمًا.';

const TRIAL_HINT = 'تجربة فقط: الأمر الصوتي بيظهر على الشاشة ومش بيتنفّذ. قفل التنبيه بالأزرار.';

interface PhoneVoiceAlarmCardProps {
  controller?: VoiceEnrollmentController;
}

/** Android-only voice alarm enrollment card. Hidden until DayRhythmVoice reports supported:true. */
export const PhoneVoiceAlarmCard: React.FC<PhoneVoiceAlarmCardProps> = ({ controller }) => {
  const internal = useVoiceEnrollment();
  const ctrl = controller ?? internal;
  const reducedMotion = useReducedMotion();

  if (!ctrl.visible || !ctrl.state) return null;

  const { state, enrolling, confirmDelete, activeCommand, allRecorded } = ctrl;
  const isRecordingFlow = enrolling || state.phase === 'recording' || state.phase === 'saving';
  const isDownloading = state.model === 'downloading';
  const downloadPct = state.modelPct ?? 0;
  const reveal = {
    initial: { height: 0, opacity: 0 },
    animate: { height: 'auto', opacity: 1 },
    exit: { height: 0, opacity: 0 },
    transition: { duration: reducedMotion ? 0 : 0.18 },
    className: 'overflow-hidden',
  };

  // Native reports a stale voiceprint as needsReenroll with enrolled:false. It is still stored, so still deletable.
  const hasVoiceprint = state.enrolled || state.needsReenroll;
  const trial = state.testMode !== false;
  const canEnroll = state.mic === 'granted' && state.model !== 'error';

  const [StatusIcon, statusText, statusTone] = state.needsReenroll
    ? [AlertTriangle, 'يحتاج إعادة تسجيل', 'text-amber-300 sun:text-amber-800']
    : trial
      ? [FlaskConical, 'وضع تجريبي', 'text-amber-300 sun:text-amber-800']
      : [CheckCircle2, 'جاهز', 'text-[var(--dr-success)] sun:text-emerald-700'];
  const statusLabel = hasVoiceprint ? (
    <span className={`inline-flex items-center gap-1.5 ${statusTone}`}>
      <StatusIcon strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{statusText}</span>
    </span>
  ) : 'لسه مش متسجّل';

  const statusHint = [
    state.needsReenroll && 'تغيّر نموذج الصوت، أعد تسجيل بصمتك للاستمرار.',
    trial && TRIAL_HINT,
    SAFETY_HINT,
  ].filter(Boolean).join(' ');

  return (
    <SettingsGroup title="صوتي للمنبهات" topic="alerts">
      <SettingsRow label={statusLabel} hint={statusHint} stacked>
        {isDownloading && (
          <div className="space-y-1.5 pt-1" aria-live="polite">
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <Download strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>جاري تحميل النموذج المحلي مرة واحدة...</span>
              </span>
              <bdi dir="ltr" className="font-mono-tabular font-semibold text-ink">
                {downloadPct}%
              </bdi>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-locked)]">
              <div
                className="h-full rounded-full bg-[var(--dr-aqua)] transition-[width] duration-200"
                style={{ width: `${downloadPct}%` }}
              />
            </div>
          </div>
        )}

        {!isDownloading && state.model === 'error' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs text-amber-300 sun:text-amber-800">
              تعذّر تحميل النموذج المحلي. تأكد من الاتصال وجرّب تاني.
            </span>
            <GlassButton
              size="sm"
              onClick={() => { haptic('tick'); ctrl.downloadModel(); }}
              className="text-xs font-semibold"
              icon={<Download strokeWidth={1.75} className="h-4 w-4" />}
            >
              <span>إعادة التحميل</span>
            </GlassButton>
          </div>
        )}

        {/* One slot: the old block closes before the next opens, so the card never holds both heights. */}
        <AnimatePresence mode="wait" initial={false}>
          {isRecordingFlow ? (
            <m.div key="enroll-steps" {...reveal}>
              <div className="border-t border-[var(--border-locked)]">
                <VoiceEnrollSteps
                  counts={state.counts}
                  phase={state.phase}
                  activeCommand={activeCommand}
                  allRecorded={allRecorded}
                  error={state.error}
                  onRecord={(cmd) => { haptic('tick'); ctrl.recordSample(cmd); }}
                  onFinish={() => { haptic('tick'); ctrl.finishEnroll(); }}
                  onCancel={() => { haptic('tick'); ctrl.cancelEnroll(); }}
                />
              </div>
            </m.div>
          ) : (
            <m.div key="idle-actions" {...reveal}>
              <div className="space-y-2">
                {!isDownloading && state.mic === 'blocked' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs text-amber-300 sun:text-amber-800">
                      إذن المايكروفون محظور من إعدادات النظام.
                    </span>
                    <GlassButton
                      size="sm"
                      onClick={() => { haptic('tick'); ctrl.openSystemSettings(); }}
                      className="text-xs font-semibold"
                      icon={<ExternalLink strokeWidth={1.75} className="h-4 w-4" />}
                    >
                      <span>فتح إعدادات التطبيق</span>
                    </GlassButton>
                  </div>
                )}

                {!isDownloading && state.mic === 'denied' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs text-[var(--text-muted)]">
                      نحتاج إذن المايكروفون لتسجيل بصمة صوتك.
                    </span>
                    <GlassButton
                      size="sm"
                      onClick={() => { haptic('tick'); ctrl.requestMic(); }}
                      className="text-xs font-semibold"
                      icon={<Mic strokeWidth={1.75} className="h-4 w-4" />}
                    >
                      <span>السماح بالمايك</span>
                    </GlassButton>
                  </div>
                )}

                {((canEnroll && !isDownloading) || (hasVoiceprint && !confirmDelete)) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {canEnroll && !isDownloading && (
                      <GlassButton
                        variant={state.enrolled && !state.needsReenroll ? 'default' : 'primary'}
                        size="md"
                        onClick={() => { haptic('tick'); ctrl.startEnroll(); }}
                        className="text-xs font-bold"
                        icon={hasVoiceprint
                          ? <RefreshCw strokeWidth={1.75} className="h-4 w-4" />
                          : <Mic strokeWidth={1.75} className="h-4 w-4" />}
                      >
                        <span>{hasVoiceprint ? 'سجّل من جديد' : 'سجّل صوتي'}</span>
                      </GlassButton>
                    )}

                    {hasVoiceprint && !confirmDelete && (
                      <GlassButton
                        variant="ghost"
                        size="md"
                        onClick={() => { haptic('tick'); ctrl.requestDelete(); }}
                        className="text-xs font-semibold"
                        icon={<Trash2 strokeWidth={1.75} className="h-4 w-4" />}
                      >
                        <span>امسح بصمتي</span>
                      </GlassButton>
                    )}
                  </div>
                )}
              </div>

              <AnimatePresence initial={false}>
                {confirmDelete && (
                  <m.div key="confirm-delete" {...reveal}>
                    <div className="pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2.5">
                        <span className="text-xs font-semibold text-ink">مسح بصمة الصوت نهائيًا؟</span>
                        <div className="flex items-center gap-2">
                          <GlassButton
                            variant="danger"
                            size="sm"
                            onClick={() => { haptic('tick'); ctrl.confirmDeleteVoiceprint(); }}
                            className="text-xs font-bold"
                          >
                            <span>تأكيد المسح</span>
                          </GlassButton>
                          <GlassButton
                            variant="ghost"
                            size="sm"
                            onClick={() => { haptic('tick'); ctrl.cancelDelete(); }}
                            className="text-xs font-semibold"
                          >
                            <span>إلغاء</span>
                          </GlassButton>
                        </div>
                      </div>
                    </div>
                  </m.div>
                )}
              </AnimatePresence>
            </m.div>
          )}
        </AnimatePresence>
      </SettingsRow>
    </SettingsGroup>
  );
};
