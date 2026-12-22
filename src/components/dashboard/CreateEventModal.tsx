import React, { useLayoutEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { formatTime24To12h, getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { settleEmoji } from '../../services/gemini/eventEmoji';
import { useAutoEmoji } from '../../hooks/useAutoEmoji';
import { getDefaultCreatedDescription } from '../../utils/eventDefaultDescription';
import { CreateEventDatePicker } from './CreateEventDatePicker';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { PillSegment } from '../ui/scrub/PillSegment';
import type { DashboardController } from './useDashboardController';
import { PcModalFrame } from '../ui/PcModalFrame';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { AllowOverlapRow } from '../tasks/AllowOverlapRow';
import { EventSheetLayout } from '../eventSheet/EventSheetLayout';
import { EventTitleField } from '../eventSheet/EventTitleField';
import { EventTimeStrip } from '../eventSheet/EventTimeStrip';
import { EventConflictBadge } from '../eventSheet/EventConflictBadge';
import { EventDescriptionRow } from '../eventSheet/EventDescriptionRow';
import { EventSheetFooter } from '../eventSheet/EventSheetFooter';
import { CreateEventConfirmStep } from '../eventSheet/CreateEventConfirmStep';
import { buildConflictAssistPrompt } from '../eventSheet/buildConflictAssistPrompt';
import { eventSheetTokens } from '../eventSheet/eventSheetTokens';
import { FormSection } from '../medications/form/FormSection';
import { dashSheetBackdrop, sheetTitle } from '../ui/sheetTokens';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { TimeText } from '../ui/TimeText';

const EMOJI_WAIT_MS = 1000;

export const CreateEventModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, activeTimeZone, onOpenAssistantWithPrompt, todayCairoIso, syncLoading,
    newEventModalOpen, setNewEventModalOpen, newEvTitle, setNewEvTitle,
    newEvDescription, setNewEvDescription, newEvDate, setNewEvDate,
    setNewEvHour12, setNewEvMinute, setNewEvPeriod, newEvDuration, setNewEvDuration,
    newEvAllowOverlap, setNewEvAllowOverlap, newEvConfirmStep, setNewEvConfirmStep,
    newEventTime24, applyTime24To12hPicker, newEventConflict, newEventBusySpans, newEventLockedSpans, handleConfirmCreateGoogleEvent,
  } = d;

  const { emoji: evEmoji, dismiss } = useAutoEmoji(newEvTitle, { active: newEventModalOpen });
  const [settling, setSettling] = useState(false);
  const settlingRef = useRef(false);
  const isMobile = useIsMobileViewport();
  const [scrubbing, setScrubbing] = useState(false);

  // Reset duration/overlap on close so pre-filled gap durations survive opening, while + defaults to 5.
  useLayoutEffect(() => {
    if (!newEventModalOpen) { setNewEvDuration(5); setNewEvAllowOverlap(false); return; }
    setScrubbing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newEventModalOpen]);

  const finalTitle = evEmoji ? `${evEmoji} ${newEvTitle.trim()}` : newEvTitle.trim();
  const createEvent = async () => {
    if (settlingRef.current) return;
    settlingRef.current = true; setSettling(true);
    const title = newEvTitle.trim();
    const emoji = evEmoji ? await settleEmoji(title, evEmoji, EMOJI_WAIT_MS) : '';
    try { await handleConfirmCreateGoogleEvent(emoji ? `${emoji} ${title}` : title); }
    finally { settlingRef.current = false; setSettling(false); }
  };
  const busy = syncLoading || settling;
  const closeModal = () => { setNewEventModalOpen(false); setNewEvConfirmStep(false); };
  const handleBackOrEsc = () => {
    if (newEvConfirmStep) { setNewEvConfirmStep(false); return; }
    closeModal();
  };

  const getOffsetDate = (daysAhead: number) => getDateIsoInTimeZone(activeTimeZone, new Date(Date.now() + daysAhead * 86_400_000));
  const datePresets = [
    { label: 'اليوم', iso: todayCairoIso }, { label: 'غداً', iso: getOffsetDate(1) }, { label: 'بعد غد', iso: getOffsetDate(2) },
  ];
  const datePresetIdx = datePresets.findIndex((x) => x.iso === newEvDate);
  const [hh, mm] = newEventTime24.split(':').map(Number);
  const startMin = ((hh || 0) * 60 + (mm || 0)) % 1440;
  const setEvMinutesOfDay = (totalMin: number) => {
    const wrapped = ((Math.round(totalMin) % 1440) + 1440) % 1440;
    applyTime24To12hPicker(
      `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`,
      setNewEvHour12, setNewEvMinute, setNewEvPeriod
    );
  };

  return (
    <PcModalFrame
      isOpen={newEventModalOpen} ariaLabel="إضافة حدث"
      onClose={closeModal} onEscape={handleBackOrEsc} onBack={handleBackOrEsc}
      backdropClassName={dashSheetBackdrop}
      panelClassName="flex w-full max-w-md max-h-full rounded-[28px] sm:rounded-2xl"
    >
      <EventSheetLayout
        titleId="create-event-sheet-title"
        className="bg-[var(--dr-modal-surface)]!"
        header={
          <div className="flex items-center justify-between gap-2">
            <h2 id="create-event-sheet-title" className={`${sheetTitle} flex items-center gap-2`}>
              <Calendar strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              <span>إضافة حدث</span>
            </h2>
            <ModalCloseButton onClose={closeModal} />
          </div>
        }
        footer={!newEvConfirmStep ? (
          <EventSheetFooter
            primaryLabel={
              busy ? 'جارٍ الإضافة' : newEventConflict.hasConflict ? 'مراجعة التعارض' : (
                <>إضافة الحدث · <TimeText value={formatTime24To12h(newEventTime24, language)} /></>
              )
            }
            onPrimary={() => { if (newEventConflict.hasConflict) setNewEvConfirmStep(true); else void createEvent(); }}
            disabled={!newEvTitle.trim()} busy={busy} onCancel={closeModal} cancelLabel="إلغاء"
          />
        ) : undefined}
      >
        <FormSection view={newEvConfirmStep ? 'confirm' : 'edit'}>
          {!newEvConfirmStep ? (
            <div className="space-y-3">
              <EventTitleField
                value={newEvTitle} onChange={setNewEvTitle} emoji={evEmoji} onDismissEmoji={dismiss}
                autoFocus={!isMobile} placeholder="عنوان الحدث" ariaLabel="عنوان الحدث"
              />
              <EventTimeStrip
                startMin={startMin} durationMin={newEvDuration} language={language}
                conflict={newEventConflict.hasConflict} busy={newEventBusySpans} locked={newEventLockedSpans} minDuration={0}
                onStartChange={setEvMinutesOfDay} onDurationChange={setNewEvDuration} onScrubbing={setScrubbing}
              />
              <EventConflictBadge
                conflict={newEventConflict} language={language} scrubbing={scrubbing}
                onApplySuggested={newEventConflict.suggestedTime24
                  ? () => applyTime24To12hPicker(newEventConflict.suggestedTime24!, setNewEvHour12, setNewEvMinute, setNewEvPeriod)
                  : undefined}
                onAskGemini={() => {
                  closeModal();
                  onOpenAssistantWithPrompt(buildConflictAssistPrompt({
                    title: newEvTitle, dateIso: newEvDate, startTime24: newEventTime24,
                    durationMinutes: newEvDuration, warnings: newEventConflict.warnings,
                  }));
                }}
              />
              <AllowOverlapRow label="السماح بالتداخل" checked={newEvAllowOverlap} onChange={setNewEvAllowOverlap} />
              <div className={eventSheetTokens.rail}>
                <div className="grid grid-cols-4 gap-2">
                  <ScrubTrack
                    aria-label="التاريخ" value={datePresetIdx} min={0} max={2} step={1} rtl
                    toValue={(f) => Math.min(2, Math.floor(f * 3))}
                    onChange={(i) => setNewEvDate(datePresets[i].iso)}
                    className="col-span-3 flex min-h-11 cursor-pointer rounded-full"
                  >
                    <PillSegment labels={datePresets.map((x) => x.label)} index={datePresetIdx} layoutId="ev-date-preset" />
                  </ScrubTrack>
                  <CreateEventDatePicker tone="aqua" value={newEvDate} todayIso={todayCairoIso} onPick={setNewEvDate} />
                </div>
              </div>
              <EventDescriptionRow
                key={String(newEventModalOpen)} value={newEvDescription} onChange={setNewEvDescription}
                title={newEvTitle} hintText={getDefaultCreatedDescription(newEvTitle)}
              />
            </div>
          ) : (
            <CreateEventConfirmStep
              title={finalTitle} dateIso={newEvDate} startTime24={newEventTime24}
              durationMinutes={newEvDuration} description={newEvDescription}
              language={language} busy={busy}
              onConfirm={() => void createEvent()} onBack={() => setNewEvConfirmStep(false)}
            />
          )}
        </FormSection>
      </EventSheetLayout>
    </PcModalFrame>
  );
};
