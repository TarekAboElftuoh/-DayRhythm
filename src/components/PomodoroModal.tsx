import React, { useEffect, useState } from 'react';
import { Play, Pause, RotateCcw, Timer } from 'lucide-react';
import { Drawer } from 'vaul';
import { PcModalFrame } from './ui/PcModalFrame';
import { TITLE_ICON } from './ui/choiceStyles';
import { SEGMENT_TRACK, SegmentButton } from './ui/SegmentButton';
import { GlassButton } from './ui/GlassButton';
import { ModalCloseButton } from './ui/ModalCloseButton';
import { sheetTitle } from './ui/sheetTokens';
import { keepOpenUnlessOverlayTap, useIsMobileViewport } from './travel/constants';
import { PomodoroDial } from './focus/PomodoroDial';
import type { PomodoroState } from '../types/dayrhythm';
import { usePomodoroRemainingSeconds } from '../app/pomodoroTickStore';
import { getMinuteTick } from '../app/stores/clockStore';
import { useBackPressHandler } from '../utils/useBackPressHandler';
import type { FocusController } from '../app/useFocusActions';
import { selectFocusPickerBlocks } from '../engines/focus/focusBlocks';
import { checkFocusSanctuaryConflict, isBlockingFocusSanctuary, type FocusSanctuaryConflict } from '../engines/focus/focusSanctuary';
import { computeElapsedMinutes } from '../engines/focus/focusSession';
import { FocusBlockPicker } from './focus/FocusBlockPicker';
import { FocusActiveStrip, FocusOutcomeStrip, FocusSanctuaryBanner } from './focus/FocusSessionPanels';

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
  /** The preset was tapped after the block: its length wins, the block stays linked. */
  const [presetWins, setPresetWins] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<FocusSanctuaryConflict | null>(null);

  useEffect(() => {
    if (activeSession?.block?.blockId) setSelectedBlockId(activeSession.block.blockId);
  }, [activeSession?.block?.blockId]);

  const pickerBlocks = focus ? selectFocusPickerBlocks(focus.blocks, activeSession?.block?.blockId) : [];
  const selectedBlock = pickerBlocks.find((b) => b.blockId === selectedBlockId) ?? null;
  const isFocus = state.phase === 'focus';
  const accentHex = isFocus ? 'var(--accent-primary)' : 'var(--status-success)';
  /** Engine breaks are fixed at 5 min; while on one, show its real length. */
  const breakMinutes = isFocus ? 5 : Math.max(1, Math.round(state.totalSeconds / 60));

  const handlePrimaryPlayPause = () => {
    setPendingConflict(null);
    if (!focus) { onToggleRun(); return; }
    if (state.isRunning || !isFocus) { focus.toggleRun(selectedBlock); return; }

    const plannedMinutes = activeSession
      ? Math.max(1, Math.ceil(remainingSeconds / 60))
      : selectedBlock && !presetWins
        ? selectedBlock.durationMin
        : Math.max(1, Math.round(state.totalSeconds / 60));

    const conflict = checkFocusSanctuaryConflict({
      startMin: getMinuteTick(), plannedMinutes, dateKey: focus.dateKey,
      prayers: focus.prayers, prayerProfile: focus.lifeProfile,
      bedtimeMin: focus.bedtimeMin, wakeMin: focus.wakeMin,
      ignoreCurrent: !isBlockingFocusSanctuary(focus.activeSanctuary.type),
    });
    if (conflict) { setPendingConflict(conflict); return; }
    if (activeSession) focus.toggleRun(selectedBlock);
    else focus.startFocus(selectedBlock, plannedMinutes);
  };

  const renderBody = (headerTitle: React.ReactNode) => (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 text-start">
          <Timer strokeWidth={1.75} className={TITLE_ICON} aria-hidden="true" />
          <div className="min-w-0">
            {headerTitle}
            <p className="dr-phone-meta text-xs text-[var(--dr-ink-soft)] truncate">
              {isFocus
                ? <>جلسة تركيز تليها استراحة <bdi dir="ltr">{breakMinutes}</bdi> دقائق</>
                : <>استراحة <bdi dir="ltr">{breakMinutes}</bdi> دقائق قبل الجلسة التالية</>}
            </p>
          </div>
        </div>
        <ModalCloseButton onClose={onClose} />
      </div>

      <PomodoroDial
        remainingSeconds={remainingSeconds}
        totalSeconds={state.totalSeconds}
        isFocus={isFocus}
        accent={accentHex}
        completedCycles={state.completedCycles}
      />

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
          onShortenToFit={(shortMin) => { setPendingConflict(null); if (activeSession) focus.resumeShort(shortMin); else focus.startFocus(selectedBlock, shortMin); }}
          onStartAfter={() => setPendingConflict(null)}
        />
      )}
      {focus && (
        <FocusBlockPicker
          blocks={pickerBlocks}
          selectedBlockId={selectedBlockId}
          locked={Boolean(activeSession)}
          onSelectBlock={(id) => { setPendingConflict(null); setPresetWins(false); setSelectedBlockId(id); }}
          onToggleAutoStart={focus.toggleAutoStart}
        />
      )}
      <div className={`${SEGMENT_TRACK} mb-3`}>
        {([{ min: 25, label: 'د قياسي' }, { min: 50, label: 'د ممتد' }, { min: 5, label: 'د استراحة' }] as const).map((p) => {
          const active = p.min === 5 ? !isFocus : state.presetMinutes === p.min && isFocus;
          return (
            <SegmentButton key={p.min} active={active} layoutId="focus-preset-pill" aria-pressed={active} onClick={() => { setPendingConflict(null); setPresetWins(p.min !== 5); onSelectPreset(p.min); }}>
              <span className="font-mono-tabular"><bdi dir="ltr">{p.min}</bdi> {p.label}</span>
            </SegmentButton>
          );
        })}
      </div>
      {focus && (
        <button
          type="button"
          aria-pressed={Boolean(focus.lifeProfile.focusLongBreakEnabled)}
          onClick={focus.toggleLongBreak}
          className="dr-press w-full mb-3 min-h-[44px] px-3 rounded-xl border border-hairline flex items-center justify-between text-xs text-[var(--dr-ink-soft)] cursor-pointer transition-colors"
        >
          <span>استراحة طويلة (<bdi dir="ltr">{focus.lifeProfile.focusLongBreakMinutes ?? 15}</bdi> د كل <bdi dir="ltr">{focus.lifeProfile.focusLongBreakEvery ?? 4}</bdi> دورات)</span>
          <span className={focus.lifeProfile.focusLongBreakEnabled ? 'font-semibold text-[var(--dr-aqua)]' : 'text-[var(--text-muted)]'}>
            {focus.lifeProfile.focusLongBreakEnabled ? 'مفعّلة' : 'متوقفة'}
          </span>
        </button>
      )}

      <div className={`flex items-center justify-center gap-3 ${isMobile ? 'sticky -bottom-4 z-10 -mb-4 pt-2 pb-4 bg-[var(--dr-modal-surface)]' : 'sticky -bottom-5 z-10 -mb-5 bg-[var(--dr-modal-surface)] pb-5 pt-1'}`}>
        <GlassButton
          variant="primary"
          className="flex-1 min-h-[48px] text-[15px] text-on-accent!"
          onClick={handlePrimaryPlayPause}
          style={{ backgroundColor: accentHex }}
        >
          {state.isRunning ? (
            <><Pause className="w-4 h-4" /> إيقاف مؤقت</>
          ) : (
            <><Play className="w-4 h-4" /> {isFocus ? 'بدء التركيز' : 'بدء الاستراحة'}</>
          )}
        </GlassButton>
        <GlassButton size="icon" className="size-12" onClick={() => { setPendingConflict(null); onReset(); }} title="إعادة ضبط" aria-label="إعادة ضبط">
          <RotateCcw className="w-4 h-4" />
        </GlassButton>
      </div>
    </>
  );

  const surfaceClass = 'border-hairline bg-[var(--dr-modal-surface)] text-ink';

  if (isMobile) {
    return (
      <Drawer.Root open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} direction="bottom">
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)]" />
          <Drawer.Content
            dir="rtl" aria-describedby={undefined} aria-label="مؤقت التركيز" aria-modal="true"
            onPointerDownOutside={keepOpenUnlessOverlayTap}
            className={`${surfaceClass} fixed inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] z-50 flex max-h-[calc(92dvh-8px-env(safe-area-inset-bottom)-var(--dr-alert-space,0px))] flex-col overflow-clip rounded-[28px] border outline-none`}
          >
            <div className="pt-2 pb-1 flex justify-center shrink-0">
              <Drawer.Handle className="h-1 w-9 rounded-full bg-[var(--text-muted)]/40" />
            </div>
            <div className="overflow-y-auto px-5 pt-2 pb-4">
              {renderBody(
                <Drawer.Title className={`${sheetTitle} truncate`}>
                  مؤقت التركيز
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
      isOpen={isOpen} onClose={onClose} dir="rtl" ariaLabel="مؤقت التركيز" focusOnMount onEscape={onClose}
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-4"
      panelClassName={`${surfaceClass} w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border p-5`}
    >
      {renderBody(
        <h2 className={`${sheetTitle} truncate`}>
          مؤقت التركيز
        </h2>
      )}
    </PcModalFrame>
  );
};
