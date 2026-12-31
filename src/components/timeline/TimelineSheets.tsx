import { EmptyState } from '../ui/EmptyState';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import React from 'react';
import { sheetBackdrop, sheetPanel, sheetTitle } from '../ui/sheetTokens';
import { CalendarClock } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import type { HabitDragToastState } from './types';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { PcModalFrame } from '../ui/PcModalFrame';
import { FluentEmoji } from '../FluentEmoji';
import { ownEmoji } from './kindMark';
import { GlassButton } from '../ui/GlassButton';
import { HabitDragToast } from './HabitDragToast';
import { TimeRange } from '../ui/TimeText';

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
  const handleClose = () => { if (!isSyncingAutoPlace) onCloseAutoPlace(); };
  useBackPressHandler(confirmSheetOpen, handleClose, 'sheet');
  return (
  <>
    <PcModalFrame
      isOpen={confirmSheetOpen}
      onClose={handleClose}
      onEscape={handleClose}
      onBack={handleClose}
      dir="rtl"
      ariaLabel="تأكيد التوزيع التلقائي"
      backdropClassName={sheetBackdrop}
      panelClassName={`${sheetPanel} overflow-y-auto py-4 px-5 space-y-4`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" aria-hidden="true" />
          <h2 id="auto-place-sheet-title" className={sheetTitle}>
            تأكيد التوزيع التلقائي
          </h2>
        </div>
        <fieldset disabled={isSyncingAutoPlace} className="shrink-0"><ModalCloseButton onClose={onCloseAutoPlace} /></fieldset>
      </div>

            {placeableItems.length === 0 ? (
              <EmptyState icon={CalendarClock} title="لا توجد أوقات مناسبة للتوزيع التلقائي" />
            ) : (
              <>
                <p className="dr-phone-meta text-xs text-[var(--text-muted)] leading-relaxed">
                  نختار أقرب وقت متاح لكل عنصر مع مراعاة أوقات الصلاة والنوم والسحور والقيلولة
                </p>
                <div className="divide-y divide-[var(--border-locked)] sun:divide-hairline rounded-xl border border-hairline bg-[var(--bg-surface)] px-3">
                  {placeableItems.map((item) => (
                    <div key={`plan-${item.id}`} className="py-2.5 space-y-1 dr-phone-meta text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="dr-phone-body font-semibold text-ink truncate">
                          {ownEmoji(item.emoji) && <FluentEmoji emoji={item.emoji} size={14} className="align-[-2px] me-1" />}<bdi>{item.title}</bdi>
                        </span>
                        {item.suggestedSlot && (
                          <span className="font-mono-tabular text-[var(--dr-aqua)] font-semibold shrink-0">
                            <TimeRange from={formatMinutes12h(item.suggestedSlot.startMin, language)} to={formatMinutes12h(item.suggestedSlot.endMin, language)} />
                          </span>
                        )}
                      </div>
                      {item.suggestedSlot && (
                        <div className="dr-phone-meta text-xs text-[var(--text-muted)]">
                          {item.suggestedSlot.scientificNoteAr.replace(/[.۔]+$/, '')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <GlassButton
                variant="primary"
                size="md"
                onClick={() => void onApplyAutoPlace()}
                disabled={isSyncingAutoPlace || placeableItems.length === 0}
                className="flex-1 min-h-11 dr-phone-meta text-xs sm:text-sm"
              >
                {isSyncingAutoPlace ? 'جارٍ التوزيع' : 'تأكيد التوزيع'}
              </GlassButton>
              <button
                type="button"
                onClick={onCloseAutoPlace}
                disabled={isSyncingAutoPlace}
                className="dr-press min-h-[44px] px-4 rounded-xl border border-hairline text-ink dr-phone-meta text-xs sm:text-sm font-medium hover:text-ink cursor-pointer"
              >
                إلغاء
              </button>
            </div>
    </PcModalFrame>

    <HabitDragToast
      language={language}
      habitToast={habitToast}
      onUndoHabitDrag={onUndoHabitDrag}
      onPinHabitDrag={onPinHabitDrag}
    />
  </>
);
};
