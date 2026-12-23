import React, { useCallback, useEffect, useState } from 'react';
import { Drawer } from 'vaul';
import { VOICE_CALIBRATION_PHRASES as PHRASES } from '../../ai/stt/voiceCalibrationPhrases';
import { clearClips, loadClips, type VoiceClip } from '../../ai/stt/wavEncoder';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { HabitReveal } from '../dashboard/HabitReveal';
import { useSheetSweep } from '../timeline/useSheetSweep';
import { ConfirmFooter } from '../ui/ConfirmFooter';
import { GlassButton } from '../ui/GlassButton';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { sheetTitle } from '../ui/sheetTokens';
import { useClipRecorder } from './useClipRecorder';

type Clips = Record<string, VoiceClip>;

const wavUrl = (clip: VoiceClip) => URL.createObjectURL(new Blob([clip.wav], { type: 'audio/wav' }));

function downloadClips(clips: VoiceClip[]) {
  clips.forEach((clip, i) => window.setTimeout(() => {
    const url = wavUrl(clip);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${clip.id}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }, i * 300));
}

/**
 * Six short phrases, recorded and kept on this device. A vaul drawer (it portals to body) because
 * Settings on the phone is one: a plain portal would lose focus and taps to it.
 */
const VoiceCalibrationSheet: React.FC<{ open: boolean; canExport: boolean; onClose: () => void }> = ({ open, canExport, onClose }) => {
  const [attached, setAttached] = useState(false);
  const panelRef = useSheetSweep(open && attached);
  const setPanel = useCallback((node: HTMLDivElement | null) => {
    panelRef.current = node;
    setAttached(Boolean(node));
  }, [panelRef]);
  const [clips, setClips] = useState<Clips>({});
  const [index, setIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [player, setPlayer] = useState<HTMLAudioElement | null>(null);
  useBackPressHandler(open, onClose, 'modal');

  const phrase = PHRASES[index];
  const saved = phrase ? clips[phrase.id] : undefined;
  const count = PHRASES.filter((p) => clips[p.id]).length;
  const onSaved = useCallback((clip: VoiceClip) => setClips((prev) => ({ ...prev, [clip.id]: clip })), []);
  const { phase, error, start, stop, reset } = useClipRecorder(open, onSaved);
  const busy = phase !== 'idle';

  useEffect(() => {
    loadClips()
      .then((list) => setClips(Object.fromEntries(list.map((c) => [c.id, c]))))
      .catch(() => setStorageError('مش قادرين نفتح تخزين الجهاز.'));
  }, []);

  useEffect(() => () => {
    if (!player) return;
    player.pause();
    URL.revokeObjectURL(player.src);
  }, [player]);
  useEffect(() => { if (!open) setPlayer(null); }, [open]);

  const go = (next: number) => { setPlayer(null); setConfirming(false); reset(); setIndex(next); };
  const record = () => {
    if (phase === 'recording') return stop();
    setPlayer(null);
    if (phrase) void start(phrase.id);
  };
  const replay = () => {
    if (!saved) return;
    const audio = new Audio(wavUrl(saved));
    setPlayer(audio);
    void audio.play().catch(() => setPlayer(null));
  };
  const clearAll = () => {
    clearClips()
      .then(() => { setClips({}); setStorageError(''); go(0); })
      .catch(() => setStorageError('المسح ما تمش. جرّب تاني.'));
  };

  const status = phase === 'starting' ? 'بنفتح الميكروفون…'
    : phase === 'recording' ? 'بنسجّل… قول الجملة ودوس إيقاف'
    : phase === 'saving' ? 'بنحفظ…'
    : saved ? `محفوظ على الجهاز${saved.peak < 0.05 ? '، بس الصوت واطي. قرّب وسجّل تاني' : ''}` : 'لسه ما اتسجلتش';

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
            <Drawer.Title className={sheetTitle}>اختبار الصوت السريع</Drawer.Title>
            <ModalCloseButton onClose={onClose} />
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            <HabitReveal>
              {phrase && (
                <div className="space-y-3">
                  <p className="text-xs text-[var(--text-muted)]">
                    <bdi dir="ltr">{index + 1} / {PHRASES.length}</bdi> · {phrase.labelAr}
                  </p>
                  <div className="flex min-h-[112px] items-center justify-center rounded-xl border border-hairline bg-[var(--bg-surface)] p-4 text-center">
                    <p className="text-lg font-semibold leading-8 text-ink">{phrase.text}</p>
                  </div>
                  <p role="status" className="min-h-[40px] text-center text-xs text-[var(--text-muted)]">{status}</p>
                  <GlassButton
                    variant={phase === 'recording' ? 'danger' : 'primary'}
                    disabled={phase === 'starting' || phase === 'saving'}
                    onClick={record}
                    className="min-h-[56px] w-full"
                  >
                    {phase === 'recording' ? 'إيقاف' : saved ? 'سجّل تاني' : 'سجّل'}
                  </GlassButton>
                  <div className="grid grid-cols-3 gap-2">
                    <GlassButton size="sm" disabled={busy || index === 0} onClick={() => go(index - 1)}>السابق</GlassButton>
                    <GlassButton size="sm" disabled={busy || !saved} onClick={replay}>اسمع</GlassButton>
                    <GlassButton size="sm" disabled={busy} onClick={() => go(index + 1)}>
                      {index === PHRASES.length - 1 ? 'إنهاء' : 'التالي'}
                    </GlassButton>
                  </div>
                </div>
              )}
            </HabitReveal>
            <HabitReveal>
              {!phrase && (
                <div className="space-y-3">
                  <p className="text-sm font-semibold text-ink">
                    محفوظ على الجهاز <bdi dir="ltr">{count} / {PHRASES.length}</bdi>
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">التسجيلات مش بتترفع على أي سيرفر.</p>
                  {canExport ? (
                    <GlassButton variant="primary" disabled={!count} onClick={() => downloadClips(Object.values(clips))} className="w-full">
                      تنزيل ملفات <bdi dir="ltr">WAV</bdi>
                    </GlassButton>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)]">
                      تنزيل الملفات من تطبيق الأندرويد محتاج تحديث للتطبيق. تسجيلاتك محفوظة.
                    </p>
                  )}
                  <GlassButton onClick={() => go(0)} className="w-full">راجع الجمل</GlassButton>
                  {confirming ? (
                    <ConfirmFooter
                      tone="danger"
                      onCancel={() => setConfirming(false)}
                      onConfirm={clearAll}
                      labels={{ idle: 'امسح التسجيلات', pending: 'بنمسح…' }}
                    />
                  ) : (
                    <GlassButton variant="danger" disabled={!count} onClick={() => setConfirming(true)} className="w-full">
                      مسح التسجيلات
                    </GlassButton>
                  )}
                </div>
              )}
            </HabitReveal>
            <HabitReveal>
              {(error || storageError) && <p role="alert" className="pt-3 text-xs text-amber-400">{error || storageError}</p>}
            </HabitReveal>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
};

/** The one entry point: the sheet mounts on first open. */
export const VoiceCalibrationEntry: React.FC<{ canExport: boolean }> = ({ canExport }) => {
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);
  return (
    <>
      <GlassButton className="w-full" onClick={() => { setVisited(true); setOpen(true); }}>اختبار الصوت السريع</GlassButton>
      {visited && <VoiceCalibrationSheet open={open} canExport={canExport} onClose={() => setOpen(false)} />}
    </>
  );
};
