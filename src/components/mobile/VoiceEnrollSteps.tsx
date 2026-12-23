import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { AlertCircle, Check, Mic, X } from 'lucide-react';
import {
  VOICE_COMMANDS,
  VOICE_SAMPLES_PER_COMMAND,
  type VoiceAlarmError,
  type VoiceCommand,
  type VoiceCounts,
  type VoicePhase,
} from '../../services/voiceAlarmBridge';
import { GlassButton } from '../ui/GlassButton';

export const VOICE_COMMAND_LABELS: Record<VoiceCommand, string> = {
  done: 'تم',
  snooze: 'تأجيل',
  dismiss: 'إلغاء',
};

export const VOICE_ERROR_MESSAGES: Record<VoiceAlarmError, string> = {
  too_short: 'الصوت قصير جدًا، انطق الكلمة بوضوح وجرّب تاني.',
  too_noisy: 'في ضوضاء عالية، قرّب الموبايل وجرّب تاني.',
  clipped: 'الصوت عالي جدًا، أبعد الموبايل شوية وجرّب تاني.',
  mismatch: 'النبرة مختلفة عن العينات السابقة، جرّب تاني.',
  mic_busy: 'المايك مشغول حاليًا، جرّب بعد لحظة.',
  failed: 'تعذّر حفظ العينة، جرّب مرة تانية.',
};

interface VoiceEnrollStepsProps {
  counts: VoiceCounts;
  phase: VoicePhase;
  activeCommand: VoiceCommand | null;
  allRecorded: boolean;
  error?: VoiceAlarmError;
  onRecord: (command: VoiceCommand) => void;
  onFinish: () => void;
  onCancel: () => void;
}

const DOT_SLOTS = Array.from({ length: VOICE_SAMPLES_PER_COMMAND }, (_, i) => i);

/** Guided one-word-at-a-time 5-sample voice enrollment strip. */
export const VoiceEnrollSteps: React.FC<VoiceEnrollStepsProps> = ({
  counts,
  phase,
  activeCommand,
  allRecorded,
  error,
  onRecord,
  onFinish,
  onCancel,
}) => {
  const reducedMotion = useReducedMotion();
  const isRecording = phase === 'recording';
  const isSaving = phase === 'saving';
  const activeCount = activeCommand ? counts[activeCommand] : VOICE_SAMPLES_PER_COMMAND;
  const activeLabel = activeCommand ? VOICE_COMMAND_LABELS[activeCommand] : '';
  const motionDur = reducedMotion ? 0 : 0.18;

  return (
    <div className="pt-3 space-y-3" aria-live="polite">
      <div className="flex items-center gap-1.5" role="list" aria-label="كلمات التسجيل">
        {VOICE_COMMANDS.map((cmd) => {
          const done = counts[cmd] >= VOICE_SAMPLES_PER_COMMAND;
          const current = cmd === activeCommand;
          return (
            <div
              key={cmd}
              role="listitem"
              aria-current={current ? 'step' : undefined}
              className={`flex-1 flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-semibold transition-colors duration-200 ${
                done
                  ? 'border-[var(--dr-success)]/40 bg-[color-mix(in_srgb,var(--dr-success)_10%,transparent)] text-[var(--dr-success)] sun:text-emerald-700'
                  : current
                    ? 'border-[var(--dr-aqua)]/50 bg-[color-mix(in_srgb,var(--dr-aqua)_12%,transparent)] text-ink'
                    : 'border-[var(--border-locked)] text-[var(--text-muted)]'
              }`}
            >
              {done && <Check strokeWidth={2} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              <span>{VOICE_COMMAND_LABELS[cmd]}</span>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)]/55 px-3.5 py-3 space-y-2.5">
        {allRecorded ? (
          <div className="space-y-1">
            <div className="text-xs font-semibold text-ink">اكتملت كل العينات</div>
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              اضغط حفظ لتشفير بصمة صوتك على الموبايل ده فقط.
            </p>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-[var(--text-muted)]">انطق الكلمة بوضوح</div>
              <div className="mt-0.5 text-base font-bold text-ink">«{activeLabel}»</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {DOT_SLOTS.map((slot) => {
                  const filled = slot < activeCount;
                  const nextSlot = slot === activeCount && isRecording;
                  return (
                    <span
                      key={slot}
                      className={`h-2.5 w-2.5 rounded-full transition-colors duration-200 ${
                        filled
                          ? 'bg-[var(--dr-success)] sun:bg-emerald-600'
                          : nextSlot
                            ? 'bg-[var(--dr-aqua)]'
                            : 'bg-[var(--border-locked)]'
                      }`}
                    />
                  );
                })}
              </div>
              <bdi dir="ltr" className="font-mono-tabular text-xs font-semibold text-ink">
                {activeCount}/{VOICE_SAMPLES_PER_COMMAND}
              </bdi>
            </div>
          </div>
        )}

        {/* Reserved space (two lines on narrow phones): an error fades in without moving the record button. */}
        <div className="min-h-13 min-[400px]:min-h-9">
          <AnimatePresence mode="wait" initial={false}>
            {error && (
              <m.div
                key={error}
                initial={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
                transition={{ duration: motionDur }}
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-2 text-xs text-amber-200 sun:border-amber-600/30 sun:bg-amber-600/10 sun:text-amber-900"
              >
                <AlertCircle strokeWidth={1.75} className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{VOICE_ERROR_MESSAGES[error]}</span>
              </m.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {allRecorded ? (
            <GlassButton
              variant="primary"
              size="md"
              disabled={isSaving}
              onClick={onFinish}
              className="flex-1 text-xs font-bold"
              icon={<Check strokeWidth={1.75} className="h-4 w-4" />}
            >
              <span>{isSaving ? 'جاري حفظ البصمة...' : 'حفظ بصمة صوتي'}</span>
            </GlassButton>
          ) : (
            activeCommand && (
              <GlassButton
                variant="primary"
                size="md"
                disabled={isRecording || isSaving}
                onClick={() => onRecord(activeCommand)}
                className="flex-1 text-xs font-bold"
                icon={<Mic strokeWidth={1.75} className="h-4 w-4" />}
              >
                <span>{isRecording ? 'جاري التسجيل...' : `سجّل «${activeLabel}»`}</span>
              </GlassButton>
            )
          )}

          <GlassButton
            variant="ghost"
            size="md"
            disabled={isSaving}
            onClick={onCancel}
            className="text-xs font-semibold"
            icon={<X strokeWidth={1.75} className="h-4 w-4" />}
          >
            <span>إلغاء</span>
          </GlassButton>
        </div>
      </div>
    </div>
  );
};
