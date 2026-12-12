import React from 'react';
import { useSheetSweep } from './useSheetSweep';
import { createPortal } from 'react-dom';
import { sheetBackdrop, sheetHandle, sheetPanel } from '../ui/sheetTokens';
import { AnimatePresence, m } from 'framer-motion';
import { Sparkles, X } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import type { HabitDragToastState } from './types';
import { useModalMotion } from '../ui/modalMotion';
import { FluentEmoji } from '../FluentEmoji';
import { GlassButton } from '../ui/GlassButton';
import { HabitDragToast } from './HabitDragToast';

export const TimelineSheets: React.FC<{
  language: AppLanguage;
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
  confirmSheetOpen,
  isSyncingAutoPlace,
  placeableItems,
  onCloseAutoPlace,
  onApplyAutoPlace,
  habitToast,
  onUndoHabitDrag,
  onPinHabitDrag,
}) => {
  const motion = useModalMotion();
  const panelRef = useSheetSweep(confirmSheetOpen);
  return (
  <>
    {typeof document !== 'undefined' && createPortal(
    <AnimatePresence>
      {confirmSheetOpen && (
        <m.div
          {...motion.backdrop}
          className={sheetBackdrop}
          onClick={() => !isSyncingAutoPlace && onCloseAutoPlace()}
        >
          <m.div
            ref={panelRef} data-sweep-scope="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="auto-place-sheet-title"
            dir="rtl"
            {...motion.sheet}
            onClick={(e) => e.stopPropagation()}
            className={`${sheetPanel} overflow-y-auto p-4 sm:p-5 space-y-4`}
          >
            <div className={sheetHandle} aria-hidden="true" />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                <h3 id="auto-place-sheet-title" className="text-sm font-bold text-[var(--text-primary)]">
                  تأكيد التوزيع العلمي التلقائي
                </h3>
              </div>
              <button
                type="button"
                onClick={onCloseAutoPlace}
                disabled={isSyncingAutoPlace}
                aria-label="إغلاق"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X strokeWidth={1.75} className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              {placeableItems.length > 0
                ? 'سيتم وضع كل عنصر في أقرب نافذة فراغ متاحة لموعده الأصلي، بعد الآن وبعيداً عن الصلاة والنوم والسحور والقيلولة:'
                : 'لا توجد نوافذ مناسبة للتوزيع التلقائي.'}
            </p>

            <div className="divide-y divide-[var(--border-locked)] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white px-3">
              {placeableItems.map((item) => (
                <div key={`plan-${item.id}`} className="py-2.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)] truncate">
                      <FluentEmoji emoji={item.emoji} size={14} className="align-[-2px] me-1" />{item.title}
                    </span>
                    {item.suggestedSlot && (
                      <span className="font-mono-tabular text-[var(--dr-aqua)] font-semibold shrink-0">
                        {formatMinutes12h(item.suggestedSlot.startMin, language)} –{' '}
                        {formatMinutes12h(item.suggestedSlot.endMin, language)}
                      </span>
                    )}
                  </div>
                  {item.suggestedSlot && (
                    <div className="text-xs text-[var(--text-muted)]">
                      {item.suggestedSlot.scientificNoteAr}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <GlassButton
                variant="primary"
                size="md"
                onClick={() => void onApplyAutoPlace()}
                disabled={isSyncingAutoPlace || placeableItems.length === 0}
                className="flex-1 text-xs sm:text-sm"
              >
                {isSyncingAutoPlace ? 'جارٍ التوزيع...' : 'تأكيد التوزيع'}
              </GlassButton>
              <button
                type="button"
                onClick={onCloseAutoPlace}
                disabled={isSyncingAutoPlace}
                className="min-h-[44px] px-4 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-primary)] text-xs sm:text-sm font-medium hover:text-[var(--text-primary)] cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body)}

    <HabitDragToast
      language={language}
      habitToast={habitToast}
      onUndoHabitDrag={onUndoHabitDrag}
      onPinHabitDrag={onPinHabitDrag}
    />
  </>
);
};
