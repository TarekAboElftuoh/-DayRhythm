import React, { useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { AlertTriangle, CalendarClock, GripVertical, Lock, Pencil, Sparkles, X } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { SPRING_SNAPPY } from './types';
import { OverlapAsk } from '../habits/OverlapAsk';

const POSTPONE_DAYS = 14;

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatDayLabel(iso: string, language: AppLanguage): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'ar-EG', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  }).format(d);
}

function formatWeekdayShort(iso: string, language: AppLanguage): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'ar-EG', { weekday: 'short', timeZone: 'UTC' }).format(d);
}

type Pane = 'auto' | 'postpone' | 'cancel';

const ACTION_BASE =
  'min-h-[52px] rounded-xl border px-1 py-2 flex flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
const ACTION_TONE = {
  accent: 'border-transparent bg-[var(--dr-aqua)] text-black font-bold hover:bg-[var(--dr-aqua-strong)] active:scale-[0.98]',
  accentActive: 'border-transparent bg-[var(--dr-aqua-strong)] text-black font-bold',
  neutral: 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-200 hover:border-[var(--border-active)] hover:text-white',
  neutralActive: 'border-[var(--border-active)] bg-white/[0.06] text-white',
  danger: 'border-rose-400/20 bg-rose-400/[0.06] text-rose-300 hover:bg-rose-400/12',
  dangerActive: 'border-rose-400/55 bg-rose-400/15 text-rose-200',
  locked: 'border-white/5 bg-white/[0.02] text-zinc-500',
} as const;

const UnplacedRow: React.FC<{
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
  const [pane, setPane] = useState<Pane | null>(null);
  const [postponeMode, setPostponeMode] = useState<'choose' | 'date'>('choose');
  const [postponeIso, setPostponeIso] = useState<string | null>(null);

  const slot = item.suggestedSlot;
  const autoLocked = slot === null;
  // Events stay locked: an unplaced event's stored start is bedtime, so its real time is unknown here.
  const postponeLocked = item.kind === 'event';
  const dateOptions = Array.from({ length: POSTPONE_DAYS }, (_, i) => addDaysIso(todayIso, i + 1));

  const openPane = (next: Pane) => {
    haptic('tick');
    setPane((prev) => (prev === next ? null : next));
    setPostponeMode('choose');
    setPostponeIso(null);
  };
  const closePane = () => setPane(null);

  const confirmBar = (text: string, confirmLabel: string, onConfirm: () => void) => (
    <div className="flex items-center justify-between gap-2.5">
      <span className="text-xs text-zinc-100 font-medium min-w-0 truncate">{text}</span>
      <div className="flex items-center gap-2 shrink-0">
        <button type="button" onClick={closePane} className="min-h-[44px] px-3 rounded-xl border border-[var(--border-subtle)] text-xs text-zinc-300 hover:text-white cursor-pointer">
          تراجع
        </button>
        <button
          type="button" disabled={isSyncingAutoPlace}
          onClick={() => { haptic('click'); onConfirm(); setPane(null); }}
          className="min-h-[44px] px-3.5 rounded-xl bg-[var(--dr-aqua)] text-black text-xs font-bold hover:bg-[var(--dr-aqua-strong)] active:scale-[0.98] transition-[transform,background-color,opacity] cursor-pointer disabled:opacity-50"
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );

  let paneBody: React.ReactNode = null;
  if (pane === 'auto' && slot) {
    paneBody = confirmBar(`نقل إلى ${formatMinutes12h(slot.startMin, language)}؟`, 'تأكيد', () => onAutoPlaceItem(item));
  } else if (pane === 'cancel') {
    paneBody = item.kind === 'event'
      ? confirmBar(`حذف «${item.title}» نهائياً؟`, 'تأكيد الحذف', () => onCancelItem(item))
      : confirmBar(`إلغاء «${item.title}»؟ سينتقل إلى المنتهي`, 'تأكيد الإلغاء', () => onCancelItem(item));
  } else if (pane === 'postpone') {
    paneBody = (
      <div className="space-y-2.5">
        {postponeMode === 'choose' && !postponeIso && (
          <div className={`grid gap-2 ${item.kind === 'habit' ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <button type="button" onClick={() => { haptic('tick'); setPostponeIso(addDaysIso(todayIso, 1)); }} className={`${ACTION_BASE} ${ACTION_TONE.neutral} min-h-[44px] !flex-row`}>
              <span>بكرة</span>
            </button>
            {item.kind !== 'habit' && (
              <button type="button" onClick={() => { haptic('tick'); setPostponeMode('date'); }} className={`${ACTION_BASE} ${ACTION_TONE.neutral} min-h-[44px] !flex-row`}>
                <CalendarClock strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                <span>اختيار تاريخ</span>
              </button>
            )}
          </div>
        )}
        {postponeMode === 'date' && !postponeIso && (
          <div className="grid grid-cols-7 gap-1.5">
            {dateOptions.map((iso) => (
              <button
                key={iso} type="button" aria-label={formatDayLabel(iso, language)}
                onClick={() => { haptic('tick'); setPostponeIso(iso); }}
                className={`${ACTION_BASE} ${ACTION_TONE.neutral} min-h-[44px] px-0.5 py-1.5`}
              >
                <span className="font-mono-tabular text-xs text-white">{Number(iso.slice(8, 10))}</span>
                <span className="text-xs text-zinc-400">{formatWeekdayShort(iso, language)}</span>
              </button>
            ))}
          </div>
        )}
        {postponeIso && confirmBar(`ترحيل إلى ${formatDayLabel(postponeIso, language)}؟`, 'تأكيد', () => onPostponeItem(item, postponeIso))}
      </div>
    );
  }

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
            <button
              type="button"
              aria-label={language === 'en' ? `Drag ${item.title} to time grid` : `اسحب ${item.title} للشبكة`}
              onPointerDown={(e) => {
                e.stopPropagation();
                onStartItemDrag(item, e);
              }}
              style={{ touchAction: 'none' }}
              className="mt-0.5 flex h-8 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-400 hover:border-[#7FFFD4]/40 hover:text-[var(--dr-aqua)] cursor-grab active:cursor-grabbing touch-none"
            >
              <GripVertical strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <span className="text-base leading-none mt-0.5 shrink-0" aria-hidden="true">{item.emoji}</span>
          <div className="min-w-0">
            <div className="font-semibold text-zinc-100 text-xs truncate">{item.title}</div>
            <div className="text-xs text-amber-300/90 mt-0.5">{item.conflictReasonAr}</div>
            {item.habit && item.overlapWithId && <div className="mt-1.5"><OverlapAsk habitId={item.habit.id} otherId={item.overlapWithId} /></div>}
          </div>
        </div>
        <div className="font-mono-tabular text-xs shrink-0">
          {slot ? (
            <span className="inline-flex items-center gap-1 rounded-xl border border-[#7FFFD4]/25 bg-[#7FFFD4]/10 px-2 py-1 text-[var(--dr-aqua)] font-medium">
              <span>المقترح:</span>
              <span>{formatMinutes12h(slot.startMin, language)}</span>
            </span>
          ) : (
            <span className="text-zinc-500">لا توجد نافذة اليوم</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        <button
          type="button" onClick={() => openPane('auto')} disabled={autoLocked || isSyncingAutoPlace}
          aria-pressed={pane === 'auto'} title={autoLocked ? 'لا توجد نافذة تتسع للمدة اليوم' : undefined}
          className={`${ACTION_BASE} ${autoLocked ? ACTION_TONE.locked : pane === 'auto' ? ACTION_TONE.accentActive : ACTION_TONE.accent}`}
        >
          {autoLocked ? <Lock strokeWidth={1.75} className="w-4 h-4" /> : <Sparkles strokeWidth={1.75} className="w-4 h-4" />}
          <span>وزّعها تلقائي</span>
        </button>
        <button
          type="button" onClick={() => openPane('postpone')} disabled={postponeLocked || isSyncingAutoPlace}
          aria-pressed={pane === 'postpone'} title={postponeLocked ? 'ترحيل الأحداث غير متاح: وقتها الأصلي غير محفوظ' : undefined}
          className={`${ACTION_BASE} ${postponeLocked ? ACTION_TONE.locked : pane === 'postpone' ? ACTION_TONE.neutralActive : ACTION_TONE.neutral}`}
        >
          {postponeLocked ? <Lock strokeWidth={1.75} className="w-4 h-4" /> : <CalendarClock strokeWidth={1.75} className="w-4 h-4" />}
          <span>ترحيل</span>
        </button>
        <button type="button" onClick={() => { haptic('tick'); onEditItem(item); }} disabled={isSyncingAutoPlace} className={`${ACTION_BASE} ${ACTION_TONE.neutral}`}>
          <Pencil strokeWidth={1.75} className="w-4 h-4" />
          <span>تعديل</span>
        </button>
        <button type="button" onClick={() => openPane('cancel')} disabled={isSyncingAutoPlace} aria-pressed={pane === 'cancel'} className={`${ACTION_BASE} ${pane === 'cancel' ? ACTION_TONE.dangerActive : ACTION_TONE.danger}`}>
          <X strokeWidth={1.75} className="w-4 h-4" />
          <span>إلغاء</span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {paneBody && (
          <m.div
            key={pane ?? 'none'} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }} className="overflow-hidden"
          >
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">{paneBody}</div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const UnplacedTray: React.FC<{
  unplacedBlocks: DayTimelineUnplacedItem[];
  placeableCount?: number;
  language: AppLanguage;
  todayIso: string;
  isSyncingAutoPlace: boolean;
  draggingItemId?: string | null;
  onStartItemDrag?: (item: DayTimelineUnplacedItem, e: React.PointerEvent<HTMLElement>) => void;
  onOpenAutoPlaceSheet?: () => void;
  onAutoPlaceItem: (item: DayTimelineUnplacedItem) => void;
  onEditItem: (item: DayTimelineUnplacedItem) => void;
  onCancelItem: (item: DayTimelineUnplacedItem) => void;
  onPostponeItem: (item: DayTimelineUnplacedItem, targetIso: string) => void;
}> = ({
  unplacedBlocks, language, todayIso, isSyncingAutoPlace, draggingItemId = null,
  onStartItemDrag, onAutoPlaceItem, onEditItem, onCancelItem, onPostponeItem,
}) => (
  <AnimatePresence initial={false}>
    {unplacedBlocks.length > 0 && (
      <m.section
        initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
        transition={SPRING_SNAPPY} aria-label="مهام وعادات تحتاج توظيف"
        className="rounded-2xl border border-amber-400/25 bg-[var(--bg-card)] p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-300 shrink-0">
              <AlertTriangle strokeWidth={1.75} className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                <span>تحتاج توظيف</span>
                <span className="rounded-full bg-amber-400/15 px-1.5 py-0.5 text-xs font-mono-tabular text-amber-300">
                  {unplacedBlocks.length}
                </span>
              </h3>
              <p className="text-xs text-zinc-400">
                {onStartItemDrag ? 'اسحب للشبكة مباشرة أو اختر إجراءً لكل عنصر.' : 'اختر إجراءً لكل عنصر.'}
              </p>
            </div>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {unplacedBlocks.map((item) => (
            <UnplacedRow
              key={item.id} item={item} language={language} todayIso={todayIso}
              isSyncingAutoPlace={isSyncingAutoPlace} isDragging={draggingItemId === item.id}
              onStartItemDrag={onStartItemDrag} onAutoPlaceItem={onAutoPlaceItem}
              onEditItem={onEditItem} onCancelItem={onCancelItem} onPostponeItem={onPostponeItem}
            />
          ))}
        </div>
      </m.section>
    )}
  </AnimatePresence>
);
