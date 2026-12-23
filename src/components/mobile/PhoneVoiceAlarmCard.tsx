import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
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
  const motionDur = reducedMotion ? 0 : 0.18;

  const statusLabel = state.enrolled
    ? state.needsReenroll
      ? (
        <span className="inline-flex items-center gap-1.5 text-amber-300 sun:text-amber-800">
          <AlertTriangle strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>يحتاج إعادة تسجيل</span>
        </span>
      )
      : (
        <span className="inline-flex items-center gap-1.5 text-[var(--dr-success)] sun:text-emerald-700">
          <CheckCircle2 strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>جاهز</span>
        </span>
      )
    : 'صوتي للمنبهات';

  const statusHint = state.enrolled && state.needsReenroll
    ? `تغيّر نموذج الصوت، أعد تسجيل بصمتك للاستمرار. ${SAFETY_HINT}`
    : SAFETY_HINT;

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

        {!isRecordingFlow && !isDownloading && state.mic === 'blocked' && (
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

        {!isRecordingFlow && !isDownloading && state.mic === 'denied' && (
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

        {!isRecordingFlow && !isDownloading && state.mic !== 'blocked' && state.model !== 'error' && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <GlassButton
              variant={state.enrolled && !state.needsReenroll ? 'default' : 'primary'}
              size="md"
              onClick={() => { haptic('tick'); ctrl.startEnroll(); }}
              className="text-xs font-bold"
              icon={
                state.enrolled
                  ? <RefreshCw strokeWidth={1.75} className="h-4 w-4" />
                  : <Mic strokeWidth={1.75} className="h-4 w-4" />
              }
            >
              <span>{state.enrolled ? 'سجّل من جديد' : 'سجّل صوتي'}</span>
            </GlassButton>

            {state.enrolled && !confirmDelete && (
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

        <AnimatePresence initial={false}>
          {confirmDelete && !isRecordingFlow && (
            <m.div
              key="confirm-delete"
              initial={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
              transition={{ duration: motionDur }}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2.5"
            >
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
            </m.div>
          )}
        </AnimatePresence>
      </SettingsRow>

      <AnimatePresence initial={false}>
        {isRecordingFlow && (
          <m.div
            key="enroll-steps"
            initial={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
            transition={{ duration: motionDur }}
          >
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
          </m.div>
        )}
      </AnimatePresence>
    </SettingsGroup>
  );
};
