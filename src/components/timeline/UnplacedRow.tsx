import React, { useId, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { CalendarArrowDown, CalendarClock, Ellipsis, GripVertical, Pencil, X } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { FluentEmoji } from '../FluentEmoji';
import { ownEmoji } from './kindMark';
import { GlassButton } from '../ui/GlassButton';
import { Reveal } from '../ui/Reveal';
import { TimeText } from '../ui/TimeText';

const POSTPONE_DAYS = 14;
type Pane = 'auto' | 'postpone' | 'cancel';
const PLAIN_REASON = 'مهمة بدون وقت';

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatDayLabel(iso: string, language: AppLanguage): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'ar-EG', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC', numberingSystem: 'latn',
  }).format(d);
}

function formatWeekdayShort(iso: string, language: AppLanguage): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'ar-EG', {
    weekday: 'short', timeZone: 'UTC', numberingSystem: 'latn',
  }).format(d);
}

export const UnplacedRow: React.FC<{
  item: DayTimelineUnplacedItem;
  language: AppLanguage;
  todayIso: string;
  isSyncingAutoPlace: boolean;
  isDragging?: boolean;
  onStartItemDrag?: (item: DayTimelineUnplacedItem, e: React.PointerEvent<HTMLElement>) => void;
  onAutoPlaceItem: (item: DayTimelineUnplacedItem) => void;
  onEditItem: (item: DayTimelineUnplacedItem) => void;
  onCancelItem: (item: DayTimelineUnplacedItem) => void;
  onPostponeItem: (item: DayTimelineUnplacedItem, targetIso: string) => void;
}> = ({
  item, language, todayIso, isSyncingAutoPlace, isDragging = false,
  onStartItemDrag, onAutoPlaceItem, onEditItem, onCancelItem, onPostponeItem,
}) => {
  const moreId = useId();
  const [moreOpen, setMoreOpen] = useState(false);
  const [pane, setPane] = useState<Pane | null>(null);
  const [postponeMode, setPostponeMode] = useState<'choose' | 'date'>('choose');
  const [postponeIso, setPostponeIso] = useState<string | null>(null);

  const slot = item.suggestedSlot;
  const autoLocked = slot === null;
  const postponeLocked = item.kind === 'event';
  const dateOptions = Array.from({ length: POSTPONE_DAYS }, (_, i) => addDaysIso(todayIso, i + 1));

  const openPane = (next: Pane) => {
    haptic('tick');
    setPane((prev) => (prev === next ? null : next));
    setPostponeMode('choose');
    setPostponeIso(null);
  };
  const closePane = () => setPane(null);

  const confirmBar = (text: React.ReactNode, confirmLabel: string, onConfirm: () => void) => (
    <div className="flex items-center justify-between flex-wrap gap-2.5">
      <span className="dr-phone-meta text-xs text-ink font-medium min-w-0 break-words">{text}</span>
      <div className="flex items-center gap-2 shrink-0">
        <GlassButton variant="ghost" size="sm" onClick={closePane}>تراجع</GlassButton>
        <GlassButton
          variant={pane === 'cancel' ? 'danger' : 'primary'} size="sm" disabled={isSyncingAutoPlace}
          onClick={() => { haptic('click'); onConfirm(); setPane(null); }}
        >
          {confirmLabel}
        </GlassButton>
      </div>
    </div>
  );

  let paneBody: React.ReactNode = null;
  if (pane === 'auto' && slot) {
    paneBody = confirmBar(<>نقل إلى <TimeText value={formatMinutes12h(slot.startMin, language)} />؟</>, 'تأكيد', () => onAutoPlaceItem(item));
  } else if (pane === 'cancel') {
    paneBody = item.kind === 'event'
      ? confirmBar(`حذف «${item.title}» نهائياً؟`, 'تأكيد الحذف', () => onCancelItem(item))
      : confirmBar(`إلغاء «${item.title}»؟ سينتقل إلى المنتهي`, 'تأكيد الإلغاء', () => onCancelItem(item));
  } else if (pane === 'postpone') {
    paneBody = (
      <div className="space-y-2.5">
        {postponeMode === 'choose' && !postponeIso && (
          <div className={`grid gap-2 ${item.kind === 'habit' ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <GlassButton variant="default" size="sm" onClick={() => { haptic('tick'); setPostponeIso(addDaysIso(todayIso, 1)); }}>
              <span>غدًا</span>
            </GlassButton>
            {item.kind !== 'habit' && (
              <GlassButton variant="default" size="sm" onClick={() => { haptic('tick'); setPostponeMode('date'); }}>
                <CalendarClock strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                <span>اختيار تاريخ</span>
              </GlassButton>
            )}
          </div>
        )}
        {postponeMode === 'date' && !postponeIso && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-1.5">
            {dateOptions.map((iso) => (
              <GlassButton
                key={iso} variant="pill" size="sm" aria-label={formatDayLabel(iso, language)}
                onClick={() => { haptic('tick'); setPostponeIso(iso); }}
                className="min-w-0 flex-col gap-1! px-0.5!"
              >
                <span className="font-mono-tabular dr-phone-micro text-xs text-ink"><bdi dir="ltr">{Number(iso.slice(8, 10))}</bdi></span>
                <span className="dr-phone-meta text-xs text-[var(--text-muted)]">{formatWeekdayShort(iso, language)}</span>
              </GlassButton>
            ))}
          </div>
        )}
        {postponeIso && confirmBar(`ترحيل إلى ${formatDayLabel(postponeIso, language)}؟`, 'تأكيد', () => onPostponeItem(item, postponeIso))}
      </div>
    );
  }

  const reason = item.conflictReasonAr.replace(/[.۔]+$/, '');
  const postponeButton = (className: string) => (
    <GlassButton size="sm" onClick={() => openPane('postpone')} disabled={isSyncingAutoPlace} aria-pressed={pane === 'postpone'} className={`font-semibold ${className}`}>
      <CalendarArrowDown strokeWidth={1.75} className="w-4 h-4" />
      <span>ترحيل</span>
    </GlassButton>
  );
  const editButton = (className: string) => (
    <GlassButton size="sm" onClick={() => { haptic('tick'); onEditItem(item); }} disabled={isSyncingAutoPlace} className={`font-semibold ${className}`}>
      <Pencil strokeWidth={1.75} className="w-4 h-4" />
      <span>تعديل</span>
    </GlassButton>
  );

  return (
    <div className={`py-3 space-y-2.5 transition-opacity ${isDragging ? 'opacity-45' : ''}`}>
      <div
        className={`flex items-start justify-between gap-2.5 min-w-0 ${onStartItemDrag ? 'select-none' : ''}`}
        onPointerDown={(e) => {
          if (onStartItemDrag && e.pointerType === 'mouse') onStartItemDrag(item, e);
        }}
      >
        <div className="flex items-start gap-2 min-w-0">
          {onStartItemDrag && (
            <GlassButton
              variant="default" size="icon"
              aria-label={language === 'en' ? `Drag ${item.title} to time grid` : `اسحب ${item.title} للشبكة`}
              onPointerDown={(e) => { e.stopPropagation(); onStartItemDrag(item, e); }}
              style={{ touchAction: 'none' }}
              className="mt-0.5 shrink-0 cursor-grab! active:cursor-grabbing! touch-none"
            >
              <GripVertical strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
            </GlassButton>
          )}
          {ownEmoji(item.emoji) && <FluentEmoji emoji={item.emoji} size={16} className="mt-0.5 shrink-0" />}
          <div className="min-w-0 space-y-0.5">
            <div className="dr-phone-body font-semibold! text-ink text-[15px] line-clamp-2 break-words"><bdi>{item.title}</bdi></div>
            <div className="font-mono-tabular dr-phone-meta text-xs text-[var(--dr-ink-soft)]">
              {reason !== PLAIN_REASON && <><span className="font-medium text-[var(--dr-warning-ink)]">{reason.replace(' — ', '، ')}</span>{' · '}</>}
              {slot ? <>المقترح <TimeText className="font-medium text-[var(--dr-aqua)]" value={formatMinutes12h(slot.startMin, language)} /></> : 'لا وقت متاح اليوم'}
            </div>
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        {autoLocked ? (postponeLocked ? editButton('flex-1') : postponeButton('flex-1')) : (
          <GlassButton
            size="sm" onClick={() => openPane('auto')} disabled={isSyncingAutoPlace}
            aria-pressed={pane === 'auto'} className="flex-1 font-semibold! text-[var(--dr-ink-on-wash)]!"
          >
            <CalendarClock strokeWidth={1.75} className="w-4 h-4" />
            <span>جدولة</span>
          </GlassButton>
        )}
        <GlassButton
          size="sm" aria-expanded={moreOpen} aria-controls={moreId} disabled={isSyncingAutoPlace}
          onClick={() => { haptic('tick'); setMoreOpen((v) => !v); if (moreOpen) closePane(); }}
        >
          <Ellipsis strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
          <span>المزيد</span>
        </GlassButton>
      </div>

      <div id={moreId} className="-mt-2.5">
        <Reveal show={moreOpen}>
          <div className="flex gap-2 pt-2.5">
            {!autoLocked && !postponeLocked && postponeButton('flex-1')}
            {!(autoLocked && postponeLocked) && editButton('flex-1')}
            <GlassButton variant="danger" size="sm" onClick={() => openPane('cancel')} disabled={isSyncingAutoPlace} aria-pressed={pane === 'cancel'} className="flex-1 font-semibold">
              <X strokeWidth={1.75} className="w-4 h-4" />
              <span>إلغاء</span>
            </GlassButton>
          </div>
        </Reveal>
      </div>

      <AnimatePresence initial={false}>
        {paneBody && (
          <m.div
            key={pane ?? 'none'} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }} className="overflow-hidden"
          >
            <div className="rounded-xl border border-hairline bg-well px-3.5 py-3">{paneBody}</div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};
