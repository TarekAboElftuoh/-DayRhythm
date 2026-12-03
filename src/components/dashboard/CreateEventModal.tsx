import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Calendar, X, AlertCircle } from 'lucide-react';
import { formatTime24To12h, getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { emojiCacheKey, getCachedEventEmoji, localEventEmoji, pickEventEmojiWithGemini } from '../../services/gemini/eventEmoji';
import { CreateEventTimePicker } from './CreateEventTimePicker';
import { CreateEventDatePicker } from './CreateEventDatePicker';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { PillSegment } from '../ui/scrub/PillSegment';
import type { DashboardController } from './useDashboardController';

const EMOJI_LEAD_RE = /^\p{Extended_Pictographic}/u;
const EMOJI_DEBOUNCE_MS = 300;

export const CreateEventModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, activeTimeZone, onOpenAssistantWithPrompt, todayCairoIso, syncLoading, newEventModalOpen, setNewEventModalOpen, newEvTitle, setNewEvTitle, newEvDate, setNewEvDate, setNewEvHour12, setNewEvMinute, setNewEvPeriod, newEvDuration, setNewEvDuration, newEvConfirmStep, setNewEvConfirmStep, newEventTime24, applyTime24To12hPicker, newEventConflict, handleConfirmCreateGoogleEvent,
  } = d;

  // Auto emoji: a local fallback shows instantly, Gemini refines it when it answers in time.
  const [evEmoji, setEvEmoji] = useState('');
  const dismissedBaseRef = useRef('');
  const lastQueriedRef = useRef('');
  // True while the time ruler is being dragged: the conflict banner stays hidden until release.
  const [scrubbing, setScrubbing] = useState(false);

  // Reset duration to 5 on close so pre-filled gap durations survive opening, while + defaults to 5.
  // Every opener sets the date itself, so a غداً gap keeps tomorrow.
  useLayoutEffect(() => {
    if (!newEventModalOpen) {
      setNewEvDuration(5);
      return;
    }
    setScrubbing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newEventModalOpen]);

  // Depends on the normalized title only: stray/trailing spaces never re-trigger or abort a search.
  const emojiKey = emojiCacheKey(newEvTitle);
  useEffect(() => {
    const base = emojiKey;
    if (!newEventModalOpen || !base || EMOJI_LEAD_RE.test(base) || base === dismissedBaseRef.current) {
      setEvEmoji('');
      lastQueriedRef.current = '';
      return;
    }
    if (base === lastQueriedRef.current) return;
    lastQueriedRef.current = base;
    const cached = getCachedEventEmoji(base);
    if (cached) {
      setEvEmoji(cached);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setEvEmoji(localEventEmoji(base));
      void pickEventEmojiWithGemini(base, ctrl.signal).then((picked) => {
        if (!ctrl.signal.aborted && picked) setEvEmoji(picked);
      });
    }, EMOJI_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
      lastQueriedRef.current = '';
    };
  }, [emojiKey, newEventModalOpen]);

  useEffect(() => {
    if (!newEventModalOpen) {
      setEvEmoji('');
      dismissedBaseRef.current = '';
      lastQueriedRef.current = '';
    }
  }, [newEventModalOpen]);

  const finalTitle = evEmoji ? `${evEmoji} ${newEvTitle.trim()}` : newEvTitle.trim();

  if (!newEventModalOpen) return null;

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
    <>
      {/* Quick Add Event Modal: emoji title, date row, horizontal time scrubber, duration pills */}
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/90 p-2 sm:p-4">
        <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/[0.07] bg-black p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Calendar strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
              <span>إضافة موعد سريع</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                setNewEventModalOpen(false);
                setNewEvConfirmStep(false);
              }}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X strokeWidth={1.75} className="w-4 h-4" />
            </button>
          </div>

          {!newEvConfirmStep ? (
            <div className="space-y-3.5 text-xs">
              <div className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.07] bg-black px-2 focus-within:border-[var(--dr-aqua)]">
                {evEmoji && (
                  <button
                    type="button"
                    aria-label="إزالة الإيموجي"
                    title="إزالة الإيموجي"
                    onClick={() => {
                      dismissedBaseRef.current = emojiKey;
                      setEvEmoji('');
                    }}
                    className="shrink-0 rounded-xl px-1 py-0.5 text-lg leading-none hover:bg-white/10 cursor-pointer"
                  >
                    {evEmoji}
                  </button>
                )}
                <input
                  type="text"
                  value={newEvTitle}
                  onChange={(e) => setNewEvTitle(e.target.value)}
                  placeholder="عنوان الموعد (مثال: دكتور أو اجتماع)"
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent px-1.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
                />
              </div>

              {/* Compact date row: presets + custom mini calendar, same height and radius */}
              <div className="grid grid-cols-4 gap-1.5">
                <ScrubTrack
                  aria-label="التاريخ" value={datePresetIdx} min={0} max={2} step={1} rtl
                  toValue={(f) => Math.min(2, Math.floor(f * 3))}
                  onChange={(i) => setNewEvDate(datePresets[i].iso)}
                  className="col-span-3 flex h-[34px] cursor-pointer rounded-full"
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
                        <button
                          type="button"
                          onClick={() =>
                            applyTime24To12hPicker(
                              newEventConflict.suggestedTime24!,
                              setNewEvHour12,
                              setNewEvMinute,
                              setNewEvPeriod
                            )
                          }
                          className="px-2.5 py-1 rounded-xl bg-[var(--dr-aqua)] text-black text-xs font-bold hover:bg-[var(--dr-aqua-strong)] cursor-pointer"
                        >
                          تطبيق {newEventConflict.suggestedTime12Ar}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const titleLabel = newEvTitle.trim() || 'حدث جديد';
                          const pickedLabel = formatTime24To12h(newEventTime24, 'ar');
                          const conflictList = newEventConflict.warnings.join('، ');
                          setNewEventModalOpen(false);
                          onOpenAssistantWithPrompt(
                            `عاوز أضيف حدث «${titleLabel}» يوم ${newEvDate} الساعة ${pickedLabel}${newEvDuration === 0 ? ' بدون مدة' : ` لمدة ${newEvDuration} دقيقة`}، بس النظام نبّهني إن فيه تعارض: ${conflictList}. اقترح عليّ أنسب وقت فاضي بدون تضارب مع الصلاة والنوم وأحداثي.`
                          );
                        }}
                        className="px-2.5 py-1 rounded-xl border border-white/[0.07] bg-black text-zinc-200 hover:text-white text-xs font-semibold cursor-pointer"
                      >
                        💬 رتّبه بـ Gemini
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={!newEvTitle.trim() || syncLoading}
                  onClick={() => {
                    if (newEventConflict.hasConflict) {
                      setNewEvConfirmStep(true);
                    } else {
                      void handleConfirmCreateGoogleEvent(finalTitle);
                    }
                  }}
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-[var(--dr-aqua)] text-black font-bold hover:bg-[var(--dr-aqua-strong)] disabled:opacity-40 cursor-pointer"
                >
                  {syncLoading
                    ? 'جارٍ الإضافة...'
                    : newEventConflict.hasConflict
                      ? 'تجاوز التعارض ومراجعة'
                      : `إضافة (${formatTime24To12h(newEventTime24, language)})`}
                </button>
                <button
                  type="button"
                  onClick={() => setNewEventModalOpen(false)}
                  className="min-h-[44px] py-2.5 px-4 rounded-xl border border-white/[0.07] text-zinc-300 cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-white/[0.07] bg-black p-3.5 space-y-1.5">
                <div className="font-bold text-white">{finalTitle}</div>
                <div className="font-mono-tabular text-[var(--dr-aqua)]">
                  {newEvDate} · {formatTime24To12h(newEventTime24, language)} ({newEvDuration === 0 ? 'بدون مدة' : `${newEvDuration} دقيقة`})
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={syncLoading}
                  onClick={() => void handleConfirmCreateGoogleEvent(finalTitle)}
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-[var(--dr-aqua)] text-black font-bold hover:bg-[var(--dr-aqua-strong)] disabled:opacity-50 cursor-pointer"
                >
                  {syncLoading ? 'جارٍ الإضافة...' : 'تأكيد الإضافة'}
                </button>
                <button
                  type="button"
                  onClick={() => setNewEvConfirmStep(false)}
                  className="min-h-[44px] py-2.5 px-4 rounded-xl border border-white/[0.07] text-zinc-300 cursor-pointer"
                >
                  تعديل
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
