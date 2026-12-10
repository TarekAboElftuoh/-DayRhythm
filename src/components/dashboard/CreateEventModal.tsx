import React, { useLayoutEffect, useRef, useState } from 'react';
import { Calendar, X, AlertCircle, MessageSquare } from 'lucide-react';
import { formatTime24To12h, getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { settleEmoji } from '../../services/gemini/eventEmoji';
import { useAutoEmoji } from '../../hooks/useAutoEmoji';
import { CreateEventTimePicker } from './CreateEventTimePicker';
import { CreateEventDatePicker } from './CreateEventDatePicker';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { PillSegment } from '../ui/scrub/PillSegment';
import type { DashboardController } from './useDashboardController';
import { PcModalFrame } from '../ui/PcModalFrame';
import { GlassButton } from '../ui/GlassButton';
import { AllowOverlapRow } from '../tasks/AllowOverlapRow';

const EMOJI_WAIT_MS = 1000;

export const CreateEventModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, activeTimeZone, onOpenAssistantWithPrompt, todayCairoIso, syncLoading, newEventModalOpen, setNewEventModalOpen, newEvTitle, setNewEvTitle, newEvDescription, setNewEvDescription, newEvDate, setNewEvDate, setNewEvHour12, setNewEvMinute, setNewEvPeriod, newEvDuration, setNewEvDuration, newEvAllowOverlap, setNewEvAllowOverlap, newEvConfirmStep, setNewEvConfirmStep, newEventTime24, applyTime24To12hPicker, newEventConflict, handleConfirmCreateGoogleEvent,
  } = d;

  const { emoji: evEmoji, dismiss } = useAutoEmoji(newEvTitle, { active: newEventModalOpen });
  // Guards the up-to-1s wait for Gemini against a second tap.
  const [settling, setSettling] = useState(false);
  const settlingRef = useRef(false);
  // True while the time ruler is being dragged: the conflict banner stays hidden until release.
  const [scrubbing, setScrubbing] = useState(false);

  // Reset duration to 5 on close so pre-filled gap durations survive opening, while + defaults to 5.
  // Every opener sets the date itself, so a غداً gap keeps tomorrow.
  useLayoutEffect(() => {
    if (!newEventModalOpen) {
      setNewEvDuration(5);
      setNewEvAllowOverlap(false);
      return;
    }
    setScrubbing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newEventModalOpen]);

  const finalTitle = evEmoji ? `${evEmoji} ${newEvTitle.trim()}` : newEvTitle.trim();
  const createEvent = async () => {
    if (settlingRef.current) return;
    settlingRef.current = true;
    setSettling(true);
    const title = newEvTitle.trim();
    const emoji = evEmoji ? await settleEmoji(title, evEmoji, EMOJI_WAIT_MS) : '';
    try {
      await handleConfirmCreateGoogleEvent(emoji ? `${emoji} ${title}` : title);
    } finally {
      settlingRef.current = false;
      setSettling(false);
    }
  };
  const busy = syncLoading || settling;
  const closeModal = () => {
    setNewEventModalOpen(false);
    setNewEvConfirmStep(false);
  };

  const getOffsetDate = (daysAhead: number) =>
    getDateIsoInTimeZone(activeTimeZone, new Date(Date.now() + daysAhead * 86_400_000));
  const datePresets = [
    { label: 'اليوم', iso: todayCairoIso },
    { label: 'غداً', iso: getOffsetDate(1) },
    { label: 'بعد غد', iso: getOffsetDate(2) },
  ];
  const datePresetIdx = datePresets.findIndex((x) => x.iso === newEvDate);
  const setEvMinutesOfDay = (totalMin: number) => {
    const wrapped = ((Math.round(totalMin) % 1440) + 1440) % 1440;
    applyTime24To12hPicker(
      `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`,
      setNewEvHour12,
      setNewEvMinute,
      setNewEvPeriod
    );
  };

  return (
    <PcModalFrame
      isOpen={newEventModalOpen}
      ariaLabel="إضافة موعد سريع"
      onBack={closeModal}
      backdropClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/90 p-0 sm:p-4"
      panelClassName="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/[0.07] bg-black p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 space-y-3"
    >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Calendar strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
              <span>إضافة موعد سريع</span>
            </h3>
            <GlassButton
              variant="ghost"
              size="icon"
              onClick={closeModal}
              aria-label="إغلاق"
            >
              <X strokeWidth={1.75} className="w-4 h-4" />
            </GlassButton>
          </div>

          {!newEvConfirmStep ? (
            <div className="space-y-3.5 text-xs">
              <div className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.07] bg-black px-2 focus-within:border-[var(--dr-aqua)]">
                {evEmoji && (
                  <GlassButton variant="ghost" size="icon" aria-label="إزالة الإيموجي" title="إزالة الإيموجي" onClick={dismiss} className="shrink-0 text-lg leading-none">
                    {evEmoji}
                  </GlassButton>
                )}
                <input
                  type="text" value={newEvTitle} onChange={(e) => setNewEvTitle(e.target.value)}
                  placeholder="عنوان الموعد (مثال: دكتور أو اجتماع)" autoFocus
                  className="min-w-0 flex-1 bg-transparent px-1.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
                />
              </div>
              <textarea
                aria-label="وصف الموعد (اختياري)" rows={2} value={newEvDescription} onChange={(e) => setNewEvDescription(e.target.value)}
                placeholder="الوصف (اختياري)..."
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#18181B] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--dr-aqua)] focus:outline-none [html.theme-sun_&]:border-black/15 [html.theme-sun_&]:bg-white [html.theme-sun_&]:text-zinc-900 [html.theme-sun_&]:placeholder:text-zinc-400"
              />

              {/* Compact date row: presets + custom mini calendar, same height and radius */}
              <div className="grid grid-cols-4 gap-1.5">
                <ScrubTrack
                  aria-label="التاريخ" value={datePresetIdx} min={0} max={2} step={1} rtl
                  toValue={(f) => Math.min(2, Math.floor(f * 3))}
                  onChange={(i) => setNewEvDate(datePresets[i].iso)}
                  className="col-span-3 flex min-h-[44px] sm:min-h-[34px] sm:h-[34px] cursor-pointer rounded-full"
                >
                  <PillSegment labels={datePresets.map((x) => x.label)} index={datePresetIdx} layoutId="ev-date-preset" />
                </ScrubTrack>
                <CreateEventDatePicker value={newEvDate} todayIso={todayCairoIso} onPick={setNewEvDate} />
              </div>

              <CreateEventTimePicker
                d={d}
                setEvMinutesOfDay={setEvMinutesOfDay}
                scrubbing={scrubbing}
                setScrubbing={setScrubbing}
              />

              <AllowOverlapRow label="السماح بالتداخل" checked={newEvAllowOverlap} onChange={setNewEvAllowOverlap} />

              {/* Conflict slot: fixed height, always reserved so the modal never jumps.
                  Hidden while dragging; the message appears on release. */}
              <div className="h-[78px]">
                {!scrubbing && newEventConflict.hasConflict && (
                  <div className="flex h-full flex-col justify-between rounded-xl border border-amber-400/45 bg-amber-400/10 p-2.5 text-xs text-amber-100">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <AlertCircle strokeWidth={1.75} className="w-4 h-4 shrink-0 text-amber-300" />
                      <span className="truncate">تعارض: {newEventConflict.warnings.join('، ')}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {newEventConflict.suggestedTime24 && newEventConflict.suggestedTime12Ar && (
                        <GlassButton
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            applyTime24To12hPicker(
                              newEventConflict.suggestedTime24!,
                              setNewEvHour12,
                              setNewEvMinute,
                              setNewEvPeriod
                            )
                          }
                        >
                          تطبيق {newEventConflict.suggestedTime12Ar}
                        </GlassButton>
                      )}
                      <GlassButton
                        size="sm"
                        onClick={() => {
                          const titleLabel = newEvTitle.trim() || 'حدث جديد';
                          const pickedLabel = formatTime24To12h(newEventTime24, 'ar');
                          const conflictList = newEventConflict.warnings.join('، ');
                          setNewEventModalOpen(false);
                          onOpenAssistantWithPrompt(
                            `عاوز أضيف حدث «${titleLabel}» يوم ${newEvDate} الساعة ${pickedLabel}${newEvDuration === 0 ? ' بدون مدة' : ` لمدة ${newEvDuration} دقيقة`}، بس النظام نبّهني إن فيه تعارض: ${conflictList}. اقترح عليّ أنسب وقت فاضي بدون تضارب مع الصلاة والنوم وأحداثي.`
                          );
                        }}
                      >
                        <MessageSquare size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                        <span>رتّبه بـ Gemini</span>
                      </GlassButton>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <GlassButton
                  variant="primary" disabled={!newEvTitle.trim() || busy}
                  onClick={() => { if (newEventConflict.hasConflict) setNewEvConfirmStep(true); else void createEvent(); }}
                  className="flex-1"
                >
                  {busy ? 'جارٍ الإضافة...' : newEventConflict.hasConflict ? 'تجاوز التعارض ومراجعة' : `إضافة (${formatTime24To12h(newEventTime24, language)})`}
                </GlassButton>
                <GlassButton onClick={() => setNewEventModalOpen(false)}>إلغاء</GlassButton>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-white/[0.07] bg-black p-3.5 space-y-1.5">
                <div className="font-bold text-white">{finalTitle}</div>
                <div className="font-mono-tabular text-[var(--dr-aqua)]">
                  {newEvDate} · {formatTime24To12h(newEventTime24, language)} ({newEvDuration === 0 ? 'بدون مدة' : `${newEvDuration} دقيقة`})
                </div>
                {newEvDescription.trim() && (
                  <p className="whitespace-pre-wrap line-clamp-3 text-xs text-zinc-400 [overflow-wrap:anywhere]">{newEvDescription.trim()}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <GlassButton variant="primary" disabled={busy} onClick={() => void createEvent()} className="flex-1">
                  {busy ? 'جارٍ الإضافة...' : 'تأكيد الإضافة'}
                </GlassButton>
                <GlassButton onClick={() => setNewEvConfirmStep(false)}>تعديل</GlassButton>
              </div>
            </div>
          )}
    </PcModalFrame>
  );
};
