import React, { useCallback, useState, useSyncExternalStore } from 'react';
import { CircleCheck, CircleX } from 'lucide-react';
import { Drawer } from 'vaul';
import { getAiAccount, subscribeAiAccount } from '../../ai/memory/accountScope';
import { VOICE_CALIBRATION_PHRASES as PHRASES } from '../../ai/stt/voiceCalibrationPhrases';
import type { VoiceprintMatch } from '../../ai/stt/voiceprint';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { HabitReveal } from '../dashboard/HabitReveal';
import { useSheetSweep } from '../timeline/useSheetSweep';
import { ConfirmFooter } from '../ui/ConfirmFooter';
import { GlassButton } from '../ui/GlassButton';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { sheetTitle } from '../ui/sheetTokens';
import type { RecorderPhase } from './useClipRecorder';
import { useVoiceprint } from './useVoiceprint';

const percent = (value: number) => <bdi dir="ltr">{Math.round(Math.max(0, value) * 100)}%</bdi>;

const RecordButton: React.FC<{ phase: RecorderPhase; idle: string; onClick: () => void }> = ({ phase, idle, onClick }) => (
  <GlassButton
    variant={phase === 'recording' ? 'danger' : 'primary'}
    disabled={phase === 'starting' || phase === 'saving'}
    onClick={onClick}
    className="min-h-[56px] w-full"
  >
    {phase === 'recording' ? 'خلصت' : idle}
  </GlassButton>
);

const MatchResult: React.FC<{ match: VoiceprintMatch; threshold: number }> = ({ match, threshold }) => {
  const Icon = match.matched ? CircleCheck : CircleX;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-hairline bg-[var(--bg-surface)] p-4">
      <Icon aria-hidden className={`h-8 w-8 shrink-0 ${match.matched ? 'text-[var(--dr-aqua)]' : 'text-[var(--dr-danger)]'}`} />
      <div className="space-y-1">
        <p className="text-sm font-semibold text-ink">{match.matched ? 'أيوه، ده صوتك' : 'الصوت ده مش مطابق لبصمتك'}</p>
        <p className="text-xs text-[var(--text-muted)]">التطابق {percent(match.score)}، والمطلوب {percent(threshold)} أو أكتر</p>
      </div>
    </div>
  );
};

/**
 * Six short phrases become one voiceprint on this device, then a live check. A vaul drawer (it portals to body)
 * because Settings on the phone is one: a plain portal would lose focus and taps to it.
 */
const VoiceCalibrationSheet: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [attached, setAttached] = useState(false);
  const panelRef = useSheetSweep(open && attached);
  const setPanel = useCallback((node: HTMLDivElement | null) => {
    panelRef.current = node;
    setAttached(Boolean(node));
  }, [panelRef]);
  const [confirming, setConfirming] = useState(false);
  useBackPressHandler(open, onClose, 'modal');

  const { phase, error, loaded, profile, step, match, record, undo, clear } = useVoiceprint(open);
  const busy = phase !== 'idle';
  const phrase = PHRASES[step];
  const status = phase === 'starting' ? 'بنفتح الميكروفون…'
    : phase === 'recording' ? 'بنسمعك… اتكلم ودوس «خلصت»'
    : phase === 'saving' ? 'بنحلل نبرة صوتك…'
    : '';

  return (
    <Drawer.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }} direction="bottom">
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)]" />
        <Drawer.Content
          ref={setPanel}
          data-sweep-scope="modal"
          dir="rtl"
          aria-describedby={undefined}
          aria-modal="true"
          className="fixed inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] z-50 mx-auto flex max-h-[calc(92dvh-8px-env(safe-area-inset-top)-env(safe-area-inset-bottom)-var(--dr-alert-space,0px))] max-w-md flex-col overflow-hidden rounded-[28px] border border-hairline bg-[var(--dr-modal-surface)] text-ink outline-none"
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-2">
            <Drawer.Title className={sheetTitle}>بصمة صوتك</Drawer.Title>
            <ModalCloseButton onClose={onClose} />
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            <HabitReveal>
              {loaded && !profile && phrase && (
                <div className="space-y-3">
                  <p className="text-xs text-[var(--text-muted)]">
                    قول الجمل دي بصوتك العادي. البصمة بتتحفظ على جهازك بس، ومن غير تسجيلات.
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    <bdi dir="ltr">{step + 1} / {PHRASES.length}</bdi> · {phrase.labelAr}
                  </p>
                  <div className="flex min-h-[112px] items-center justify-center rounded-xl border border-hairline bg-[var(--bg-surface)] p-4 text-center">
                    <p className="text-lg font-semibold leading-8 text-ink">{phrase.text}</p>
                  </div>
                  <p role="status" className="min-h-[20px] text-center text-xs text-[var(--text-muted)]">{status}</p>
                  <RecordButton phase={phase} idle="سجّل" onClick={record} />
                  <GlassButton size="sm" disabled={busy || step === 0} onClick={undo} className="w-full">عيد الجملة اللي فاتت</GlassButton>
                </div>
              )}
            </HabitReveal>
            <HabitReveal>
              {profile && (
                <div className="space-y-3">
                  <p className="text-sm font-semibold text-ink">جرّب صوتك الآن</p>
                  <p className="text-xs text-[var(--text-muted)]">بصمتك محفوظة على الجهاز. قول أي جملة قصيرة وشوف التطبيق هيعرفك ولا لأ.</p>
                  <div role="status">
                    <HabitReveal>{match && <MatchResult match={match} threshold={profile.threshold} />}</HabitReveal>
                    <p className="min-h-[20px] pt-2 text-center text-xs text-[var(--text-muted)]">{status}</p>
                  </div>
                  <RecordButton phase={phase} idle={match ? 'جرّب تاني' : 'جرّب صوتك'} onClick={record} />
                  {confirming ? (
                    <div className="space-y-2">
                      <p className="text-xs text-[var(--text-muted)]">هنمسح بصمتك وأي تسجيلات قديمة من الجهاز، وتقدر تسجّل من الأول.</p>
                      <ConfirmFooter
                        tone="danger"
                        onCancel={() => setConfirming(false)}
                        onConfirm={() => { void clear().then(() => setConfirming(false)); }}
                        labels={{ idle: 'امسح البصمة', pending: 'بنمسح…' }}
                      />
                    </div>
                  ) : (
                    <GlassButton disabled={busy} onClick={() => setConfirming(true)} className="w-full">امسح وسجّل من جديد</GlassButton>
                  )}
                </div>
              )}
            </HabitReveal>
            <HabitReveal>
              {error && <p role="alert" className="pt-3 text-xs text-amber-400">{error}</p>}
            </HabitReveal>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
};

const currentUid = () => getAiAccount().uid;

/** The one entry point: the sheet mounts on first open, and starts over when the account changes. */
export const VoiceCalibrationEntry: React.FC<{ canExport?: boolean }> = () => {
  const uid = useSyncExternalStore(subscribeAiAccount, currentUid, currentUid);
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);
  return (
    <>
      <GlassButton className="w-full" onClick={() => { setVisited(true); setOpen(true); }}>بصمة صوتك</GlassButton>
      {visited && <VoiceCalibrationSheet key={uid} open={open} onClose={() => setOpen(false)} />}
    </>
  );
};
