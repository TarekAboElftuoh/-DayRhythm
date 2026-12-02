import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { CalendarClock, Repeat, Sparkles, X } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import {
  DYNAMIC_HABIT_ANCHOR_LABELS,
  type DayTimelineUnplacedItem,
} from '../../engines/lifeRhythmEngine';
import type { HabitDragToastState, PendingMoveConfirmation } from './types';
import { SCRUB_SPRING } from '../ui/scrub/tokens';

export const TimelineSheets: React.FC<{
  language: AppLanguage;
  pendingMove: PendingMoveConfirmation | null;
  isApplyingMove: boolean;
  onClosePendingMove: () => void;
  onCommitPendingMove: (scope: 'today' | 'permanent') => Promise<void>;
  confirmSheetOpen: boolean;
  isSyncingAutoPlace: boolean;
  placeableItems: DayTimelineUnplacedItem[];
  onCloseAutoPlace: () => void;
  onApplyAutoPlace: () => Promise<void>;
  habitToast?: HabitDragToastState | null;
  onUndoHabitDrag?: () => void;
  onPinHabitDrag?: () => void;
}> = ({
  language,
  pendingMove,
  isApplyingMove,
  onClosePendingMove,
  onCommitPendingMove,
  confirmSheetOpen,
  isSyncingAutoPlace,
  placeableItems,
  onCloseAutoPlace,
  onApplyAutoPlace,
  habitToast,
  onUndoHabitDrag,
  onPinHabitDrag,
}) => (
  <>
    <AnimatePresence>
      {pendingMove && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/90 p-0 sm:p-4"
          onClick={() => !isApplyingMove && onClosePendingMove()}
        >
          <m.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scope-confirm-sheet-title"
            dir="rtl"
            initial={{ y: 36, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 28, opacity: 0, scale: 0.98 }}
            transition={SCRUB_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-white/[0.07] bg-black p-4 sm:p-5 space-y-4"
          >
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden" aria-hidden="true" />

            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 id="scope-confirm-sheet-title" className="text-sm font-bold text-white truncate">
                  نقل «{pendingMove.target.title}»
                </h3>
                <div className="font-mono-tabular text-xs text-[var(--dr-aqua)] mt-0.5">
                  {formatMinutes12h(pendingMove.startMin, language)} –{' '}
                  {formatMinutes12h(pendingMove.endMin, language)} · {pendingMove.windowLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={onClosePendingMove}
                disabled={isApplyingMove}
                aria-label="إغلاق"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white cursor-pointer shrink-0"
              >
                <X strokeWidth={1.75} className="w-4 h-4" />
              </button>
            </div>

            {pendingMove.target.kind === 'habit' && pendingMove.target.habit ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => void onCommitPendingMove('today')}
                  disabled={isApplyingMove}
                  className="w-full min-h-[52px] rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/10 hover:bg-[var(--dr-aqua)]/20 px-4 py-2.5 text-end flex items-center justify-between gap-3 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CalendarClock strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-white">اليوم فقط</div>
                      <div className="text-xs text-zinc-400 truncate">
                        تعديل استثنائي لليوم مع بقاء المرتكز الدائم كما هو
                      </div>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void onCommitPendingMove('permanent')}
                  disabled={isApplyingMove}
                  className="w-full min-h-[52px] rounded-xl border border-white/[0.07] bg-black hover:border-[var(--dr-aqua)]/40 px-4 py-2.5 text-end flex items-center justify-between gap-3 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Repeat strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-success)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-white">
                        تعديل دائم ديناميكي
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        تثبيت عند {formatMinutes12h(pendingMove.startMin, language)} كل يوم · قرب «
                        {DYNAMIC_HABIT_ANCHOR_LABELS[pendingMove.suggestedAnchor].labelAr}»
                      </div>
                    </div>
                  </div>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void onCommitPendingMove('today')}
                disabled={isApplyingMove}
                className="w-full min-h-[44px] rounded-xl bg-[var(--dr-aqua)] text-black text-xs sm:text-sm font-bold hover:bg-[var(--dr-aqua-strong)] cursor-pointer disabled:opacity-50"
              >
                {isApplyingMove ? 'جارٍ الحفظ...' : 'تأكيد النقل'}
              </button>
            )}

            <button
              type="button"
              onClick={onClosePendingMove}
              disabled={isApplyingMove}
              className="w-full min-h-[44px] rounded-xl border border-white/[0.07] text-zinc-300 text-xs sm:text-sm font-medium hover:text-white cursor-pointer"
            >
              إلغاء
            </button>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>

    <AnimatePresence>
      {confirmSheetOpen && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/90 p-0 sm:p-4"
          onClick={() => !isSyncingAutoPlace && onCloseAutoPlace()}
        >
          <m.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="auto-place-sheet-title"
            dir="rtl"
            initial={{ y: 36, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 28, opacity: 0, scale: 0.98 }}
            transition={SCRUB_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/[0.07] bg-black p-4 sm:p-5 space-y-4"
          >
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden" aria-hidden="true" />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                <h3 id="auto-place-sheet-title" className="text-sm font-bold text-white">
                  تأكيد التوزيع العلمي التلقائي
                </h3>
              </div>
              <button
                type="button"
                onClick={onCloseAutoPlace}
                disabled={isSyncingAutoPlace}
                aria-label="إغلاق"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white cursor-pointer"
              >
                <X strokeWidth={1.75} className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              سيتم وضع كل عنصر في أقرب نافذة فراغ متاحة لموعده الأصلي، بعد الآن وبعيداً عن الصلاة والنوم والسحور والقيلولة:
            </p>

            <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.07] bg-black px-3">
              {placeableItems.map((item) => (
                <div key={`plan-${item.id}`} className="py-2.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white truncate">
                      {item.emoji} {item.title}
                    </span>
                    {item.suggestedSlot && (
                      <span className="font-mono-tabular text-[var(--dr-aqua)] font-semibold shrink-0">
                        {formatMinutes12h(item.suggestedSlot.startMin, language)} –{' '}
                        {formatMinutes12h(item.suggestedSlot.endMin, language)}
                      </span>
                    )}
                  </div>
                  {item.suggestedSlot && (
                    <div className="text-xs text-zinc-400">
                      {item.suggestedSlot.scientificNoteAr}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void onApplyAutoPlace()}
                disabled={isSyncingAutoPlace}
                className="flex-1 min-h-[44px] rounded-xl bg-[var(--dr-aqua)] text-black text-xs sm:text-sm font-bold hover:bg-[var(--dr-aqua-strong)] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
              >
                {isSyncingAutoPlace ? 'جارٍ التوزيع...' : 'تأكيد التوزيع'}
              </button>
              <button
                type="button"
                onClick={onCloseAutoPlace}
                disabled={isSyncingAutoPlace}
                className="min-h-[44px] px-4 rounded-xl border border-white/[0.07] text-zinc-300 text-xs sm:text-sm font-medium hover:text-white cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>

    <AnimatePresence>
      {habitToast && (
        <m.div
          role="status"
          aria-live="polite"
          dir="rtl"
          initial={{ opacity: 0, y: 16, x: '-50%' }}
          animate={{ opacity: 1, y: 0, x: '-50%' }}
          exit={{ opacity: 0, y: 12, x: '-50%' }}
          transition={SCRUB_SPRING}
          className="fixed bottom-20 sm:bottom-6 left-1/2 z-40 flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-full border border-[#7FFFD4]/45 bg-[#040B09]/95 px-3 py-1.5 text-xs shadow-lg backdrop-blur-md"
        >
          <span className="truncate font-medium text-zinc-100">
            {habitToast.emoji} {habitToast.habit.title}
          </span>
          <span className="shrink-0 font-mono-tabular font-digits text-[var(--dr-aqua)]">
            {formatMinutes12h(habitToast.nextStartMin, language)}
          </span>
          <div className="flex shrink-0 items-center gap-1 border-s border-white/15 ps-2">
            <button
              type="button"
              onClick={onUndoHabitDrag}
              className="rounded-full px-2.5 py-1 text-xs font-semibold text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              تراجع
            </button>
            <button
              type="button"
              onClick={onPinHabitDrag}
              className="rounded-full bg-[#7FFFD4]/15 px-2.5 py-1 text-xs font-bold text-[var(--dr-aqua)] hover:bg-[#7FFFD4]/25 cursor-pointer"
            >
              تثبيت دائم
            </button>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  </>
);
