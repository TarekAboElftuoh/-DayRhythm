import React, { useEffect, useState } from 'react';
import { Play, Pause, RotateCcw, Timer, X } from 'lucide-react';
import { Drawer } from 'vaul';
import { MotionMaxScope } from './ui/MotionMaxScope';
import { PcModalFrame } from './ui/PcModalFrame';
import { GlassButton } from './ui/GlassButton';
import { glassSurface } from './ui/sheetTokens';
import { EmojiText } from './EmojiText';
import type { PomodoroState } from '../types/dayrhythm';
import { usePomodoroRemainingSeconds } from '../app/pomodoroTickStore';
import { useBackPressHandler } from '../utils/useBackPressHandler';
import type { FocusController } from '../app/useFocusActions';
import { selectFocusPickerBlocks } from '../engines/focus/focusBlocks';
import { checkFocusSanctuaryConflict, type FocusSanctuaryConflict } from '../engines/focus/focusSanctuary';
import { computeElapsedMinutes } from '../engines/focus/focusSession';
import { FocusBlockPicker } from './focus/FocusBlockPicker';
import { FocusActiveStrip, FocusOutcomeStrip, FocusSanctuaryBanner } from './focus/FocusSessionPanels';

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}
interface PomodoroModalProps {
  isOpen: boolean; onClose: () => void; state: PomodoroState; focus?: FocusController;
  onToggleRun: () => void; onReset: () => void; onSelectPreset: (minutes: 25 | 50 | 5) => void;
}

export const PomodoroModal: React.FC<PomodoroModalProps> = ({
  isOpen, onClose, state, focus, onToggleRun, onReset, onSelectPreset,
}) => {
  const isMobile = useIsMobileViewport();
  const remainingSeconds = usePomodoroRemainingSeconds(state);
  useBackPressHandler(isOpen && isMobile, onClose);

  const activeSession = state.focusSession && state.focusSession.phase !== 'finished' ? state.focusSession : null;
  const finishedSession = state.focusSession?.phase === 'finished' ? state.focusSession : null;
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(activeSession?.block?.blockId ?? null);
  const [pendingConflict, setPendingConflict] = useState<FocusSanctuaryConflict | null>(null);

  useEffect(() => {
    if (activeSession?.block?.blockId) setSelectedBlockId(activeSession.block.blockId);
  }, [activeSession?.block?.blockId]);

  const pickerBlocks = focus ? selectFocusPickerBlocks(focus.blocks, activeSession?.block?.blockId) : [];
  const selectedBlock = pickerBlocks.find((b) => b.blockId === selectedBlockId) ?? null;
  const isFocus = state.phase === 'focus';
  const accentHex = isFocus ? 'var(--accent-primary)' : 'var(--status-success)';
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const progress = state.totalSeconds > 0 ? 1 - remainingSeconds / state.totalSeconds : 0;
  const radius = 86;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  const handlePrimaryPlayPause = () => {
    setPendingConflict(null);
    if (!focus) { onToggleRun(); return; }
    if (state.isRunning || !isFocus) { focus.toggleRun(selectedBlock); return; }

    const plannedMinutes = activeSession
      ? Math.max(1, Math.ceil(remainingSeconds / 60))
      : selectedBlock
        ? selectedBlock.durationMin
        : Math.max(1, Math.round(state.totalSeconds / 60));

    const conflict = checkFocusSanctuaryConflict({
      startMin: focus.nowMin, plannedMinutes, dateKey: focus.dateKey,
      prayers: focus.prayers, prayerProfile: focus.lifeProfile,
      bedtimeMin: focus.bedtimeMin, wakeMin: focus.wakeMin,
    });
    if (conflict) { setPendingConflict(conflict); return; }
    if (activeSession) focus.toggleRun(selectedBlock);
    else focus.startFocus(selectedBlock, plannedMinutes);
  };

  const renderBody = (headerTitle: React.ReactNode) => (
    <>
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] shrink-0">
            <Timer strokeWidth={1.75} className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            {headerTitle}
            <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
              {isFocus ? 'جلسة تركيز · يتبعها تلقائياً استراحة 5 دقائق' : 'استراحة هادئة · تحول لوني تلقائي للأخضر'}
            </p>
          </div>
        </div>
        <GlassButton variant="ghost" size="icon" onClick={onClose} className="min-h-[44px] min-w-[44px] shrink-0" aria-label="إغلاق">
          <X strokeWidth={1.75} className="w-5 h-5" />
        </GlassButton>
      </div>

      <div className="my-5 flex flex-col items-center">
        <div className="relative w-48 h-48 flex items-center justify-center">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200">
            <circle cx="100" cy="100" r={radius} fill="none" stroke="var(--border-subtle)" strokeWidth="10" />
            <circle
              cx="100" cy="100" r={radius} fill="none" stroke={accentHex} strokeWidth="10"
              strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={dashOffset}
              className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xs font-semibold mb-1" style={{ color: accentHex }}>
              {isFocus ? 'تركيز عميق' : 'استراحة تلقائية'}
            </span>
            <span className="font-mono-tabular text-4xl font-bold text-[var(--text-primary)] tracking-tight">
              <bdi dir="ltr">{String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}</bdi>
            </span>
            <span className="font-mono-tabular text-xs text-[var(--text-muted)] mt-1">
              الدورات المكتملة: {state.completedCycles}
            </span>
          </div>
        </div>
      </div>

      {focus && activeSession && (
        <FocusActiveStrip
          session={activeSession}
          elapsedMinutes={computeElapsedMinutes(activeSession, remainingSeconds, state.totalSeconds, false)}
          onExtend5={focus.extend5}
          onComplete={() => focus.completeFocus()}
        />
      )}

      {focus && finishedSession && !activeSession && (
        <FocusOutcomeStrip session={finishedSession} onSelectOutcome={focus.setFinishedOutcome} />
      )}

      {focus && pendingConflict && (
        <FocusSanctuaryBanner
          conflict={pendingConflict}
          onShortenToFit={(shortMin) => { setPendingConflict(null); focus.startFocus(selectedBlock, shortMin); }}
          onStartAfter={() => setPendingConflict(null)}
        />
      )}
      {focus && (
        <FocusBlockPicker
          blocks={pickerBlocks}
          selectedBlockId={selectedBlockId}
          locked={Boolean(activeSession)}
          onSelectBlock={(id) => { setPendingConflict(null); setSelectedBlockId(id); }}
          onToggleAutoStart={focus.toggleAutoStart}
        />
      )}
      <div className="grid grid-cols-3 gap-2 mb-4 p-1 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)]">
        {([{ min: 25, label: '25 د ⭐ قياسي' }, { min: 50, label: '50 د ممتد' }, { min: 5, label: '5 د استراحة' }] as const).map((p) => {
          const active = p.min === 5 ? !isFocus : state.presetMinutes === p.min && isFocus;
          return (
            <GlassButton key={p.min} variant={active ? 'pill-active' : 'pill'} size="sm" className="min-h-[44px]" onClick={() => { setPendingConflict(null); onSelectPreset(p.min); }}>
              <span className="font-mono-tabular"><EmojiText text={p.label} size={13} /></span>
            </GlassButton>
          );
        })}
      </div>

      <div className="flex items-center justify-center gap-3">
        <GlassButton
          variant="primary"
          className="flex-1 min-h-[44px] !text-black active:scale-[0.98]"
          onClick={handlePrimaryPlayPause}
          style={{ backgroundColor: accentHex }}
        >
          {state.isRunning ? (
            <><Pause className="w-4 h-4" /> إيقاف مؤقت</>
          ) : (
            <><Play className="w-4 h-4" /> {isFocus ? 'بدء التركيز' : 'بدء الاستراحة'}</>
          )}
        </GlassButton>
        <GlassButton size="icon" className="min-h-[44px] min-w-[44px]" onClick={() => { setPendingConflict(null); onReset(); }} title="إعادة ضبط" aria-label="إعادة ضبط">
          <RotateCcw className="w-4 h-4" />
        </GlassButton>
      </div>
    </>
  );

  const surfaceClass = `${glassSurface} bg-[#000000] [html.theme-sun_&]:bg-[#ffffff] text-[var(--text-primary)]`;

  if (isMobile) {
    return (
      <Drawer.Root open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} direction="bottom">
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/[0.82]" />
          <Drawer.Content
            dir="rtl" aria-describedby={undefined} aria-label="مؤقت بومودورو القياسي"
            className={`${surfaceClass} fixed inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom))] z-50 flex max-h-[calc(92dvh-8px-env(safe-area-inset-bottom))] flex-col overflow-hidden rounded-[28px] border outline-none`}
          >
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <Drawer.Handle className="h-1 w-9 rounded-full bg-[var(--text-muted)]/40" />
            </div>
            <div className="overflow-y-auto px-5 pt-2 pb-5">
              {renderBody(
                <Drawer.Title className="text-base font-bold text-[var(--text-primary)] truncate">
                  محرك التركيز (<bdi dir="ltr">Cirillo 25/5</bdi>)
                </Drawer.Title>
              )}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return (
    <PcModalFrame
      isOpen={isOpen} onClose={onClose} dir="rtl" ariaLabel="مؤقت بومودورو القياسي" focusOnMount onEscape={onClose}
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/[0.82] p-4"
      panelClassName={`${surfaceClass} w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border p-6`}
    >
      <MotionMaxScope>
        {renderBody(
          <h2 className="text-base font-bold text-[var(--text-primary)] truncate">
            محرك التركيز (<bdi dir="ltr">Cirillo 25/5</bdi>)
          </h2>
        )}
      </MotionMaxScope>
    </PcModalFrame>
  );
};
