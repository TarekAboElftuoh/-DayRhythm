import React, { useLayoutEffect, useState } from 'react';
import { heroConfirmSnapshot, pendingHeroHabit, type HeroConfirmSnapshot } from './heroConfirmSnapshot';
import { CircleCheck, Mail, Palette } from 'lucide-react';
import { formatMinutes12h, formatTime24To12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { FluentEmoji } from '../FluentEmoji';
import { PcModalFrame } from '../ui/PcModalFrame';
import { ConfirmFooter } from '../ui/ConfirmFooter';
import { dashSheetBackdrop, sheetTitle } from '../ui/sheetTokens';
import { formatShortDateAr } from '../../utils/shortDateAr';
import { formatCairoDayHeading } from './DashboardShared';
import { TimeRange, TimeText } from '../ui/TimeText';
import { useTr } from '../../engines/i18nLive';

const PANEL =
  'w-full max-w-md max-h-full overflow-y-auto rounded-[28px] sm:rounded-2xl border bg-[var(--dr-modal-surface)] text-ink p-4 sm:p-5';

export const ConfirmActionModals: React.FC<{ d: DashboardController }> = ({ d }) => {
  const tr = useTr();
  const {
    language, onToggleComplete, todayCairoIso, confirmHeroCompleteId, setConfirmHeroCompleteId,
    syncLoading, confirmDeleteGoogleEv, setConfirmDeleteGoogleEv, pendingGmailEventConfirm,
    setPendingGmailEventConfirm, pendingCreativeCalendarConfirm, setPendingCreativeCalendarConfirm,
    handleConfirmDeleteGoogleEvent, handleConfirmAddGmailEvent, handleConfirmScheduleCreative,
    nextAlarmBlock, nextAlarmDisplay,
  } = d;
  const [snapshot, setSnapshot] = useState<HeroConfirmSnapshot | null>(null);
  const hero = heroConfirmSnapshot(snapshot, confirmHeroCompleteId, nextAlarmBlock, nextAlarmDisplay.title, todayCairoIso);
  useLayoutEffect(() => {
    if (hero !== snapshot) setSnapshot(hero);
    // Consume a stale request even if the block changed before the dialog mounted.
    if (confirmHeroCompleteId && !hero) setConfirmHeroCompleteId(null);
  }, [hero, snapshot, confirmHeroCompleteId, setConfirmHeroCompleteId]);

  const closeHero = () => setConfirmHeroCompleteId(null);
  const completeHero = () => {
    if (!hero) return;
    closeHero();
    if (hero.id.startsWith('habit_')) {
      const habitId = pendingHeroHabit(hero.id, todayCairoIso, d.habits, d.resolvedHabits);
      if (habitId) d.onToggleHabitToday?.(habitId);
    } else {
      onToggleComplete(hero.id, true);
    }
  };
  const creativeOpen = Boolean(pendingCreativeCalendarConfirm && pendingCreativeCalendarConfirm.suggestedSlot);
  return (
    <>
      {/* Explicit Confirmation Modal: Complete Current Hero Task */}
      <PcModalFrame
        isOpen={Boolean(hero)}
        onClose={closeHero}
        ariaLabel={tr('تأكيد إنجاز المهمة الحالية', 'Confirm completing the current task')}
        backdropClassName={dashSheetBackdrop}
        panelClassName={`${PANEL} border-[var(--dr-aqua)]/40 space-y-4`}
      >
        {hero && (
          <>
            <h2 className={`${sheetTitle} flex items-center gap-2`}>
              <CircleCheck strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              <span>{tr('تأكيد إنجاز المهمة الحالية؟', 'Mark the current task done?')}</span>
            </h2>
            <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] p-3.5 dr-phone-meta text-xs md:text-sm space-y-1">
              <div className="dr-phone-body font-bold text-ink flex items-center gap-2">
                <FluentEmoji emoji={hero.emojiPair} size={16} />
                <span>{hero.title}</span>
              </div>
              <div className="font-mono-tabular dr-phone-meta text-xs text-[var(--text-muted)]">
                {hero.isAllDay
                  ? tr('طوال اليوم', 'All day')
                  : hero.durationMin === 0
                    ? <TimeText value={formatMinutes12h(hero.startMin, language)} />
                    : <><TimeRange from={formatMinutes12h(hero.startMin, language)} to={formatMinutes12h(hero.startMin + hero.durationMin, language)} /></>}
              </div>
            </div>
            <ConfirmFooter
              tone="primary"
              labels={{ idle: tr('إنجاز المهمة', 'Mark done') }}
              onCancel={closeHero}
              onConfirm={completeHero}
            />
          </>
        )}
      </PcModalFrame>

      {/* Explicit Confirmation Modal: Delete Event from Google Calendar */}
      <PcModalFrame
        isOpen={Boolean(confirmDeleteGoogleEv)}
        onClose={() => setConfirmDeleteGoogleEv(null)}
        ariaLabel={tr('تأكيد حذف الحدث من التقويم', 'Confirm deleting the calendar event')}
        backdropClassName={dashSheetBackdrop}
        panelClassName={`${PANEL} border-rose-500/40 space-y-3`}
      >
        {confirmDeleteGoogleEv && (
          <>
            <h2 className={sheetTitle}>
              {tr('تأكيد حذف الحدث من', 'Delete event from')} <bdi dir="ltr">Google Calendar</bdi>
            </h2>
            <p className="dr-phone-meta text-xs text-[var(--text-muted)] leading-relaxed">
              {tr('هل تريد حذف «', 'Permanently delete “')}<bdi>{confirmDeleteGoogleEv.summary}</bdi>{tr('» نهائياً من', '” from')} <bdi dir="ltr">Google Calendar</bdi>{tr('؟', '?')}
            </p>
            <ConfirmFooter
              tone="danger"
              status={syncLoading ? 'pending' : 'idle'}
              labels={{ idle: tr('حذف الحدث', 'Delete event'), pending: tr('جارٍ الحذف', 'Deleting') }}
              onCancel={() => setConfirmDeleteGoogleEv(null)}
              onConfirm={handleConfirmDeleteGoogleEvent}
            />
          </>
        )}
      </PcModalFrame>

      {/* Explicit Confirmation Modal: Add Gmail-Extracted Event to Google Calendar */}
      <PcModalFrame
        isOpen={Boolean(pendingGmailEventConfirm)}
        onClose={() => setPendingGmailEventConfirm(null)}
        ariaLabel={tr('تأكيد إضافة موعد إلى التقويم', 'Confirm adding an event to the calendar')}
        backdropClassName={dashSheetBackdrop}
        panelClassName={`${PANEL} border-hairline space-y-4`}
      >
        {pendingGmailEventConfirm && (
          <>
            <h2 className={`${sheetTitle} flex items-center gap-2`}>
              <Mail strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              <span>{tr('تأكيد إضافة موعد من', 'Add event from')} <bdi dir="ltr">Gmail</bdi> {tr('إلى', 'to')} <bdi dir="ltr">Google Calendar</bdi></span>
            </h2>
            <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] p-3.5 dr-phone-meta text-xs space-y-1.5">
              <div className="dr-phone-body font-bold text-ink">
                {pendingGmailEventConfirm.suggestedAction.title}
              </div>
              <div className="font-mono-tabular text-[var(--dr-aqua)]">
                {tr(formatShortDateAr(pendingGmailEventConfirm.dateIso ?? todayCairoIso, Number(todayCairoIso.slice(0, 4))), formatCairoDayHeading(pendingGmailEventConfirm.dateIso ?? todayCairoIso))} ·{' '}
                <TimeText value={formatTime24To12h(pendingGmailEventConfirm.startTime24, language)} /> (
                <bdi dir="ltr">{pendingGmailEventConfirm.durationMinutes ?? 45}</bdi> {tr('دقيقة', 'min')})
              </div>
              <div className="text-[var(--text-muted)] leading-relaxed">
                {pendingGmailEventConfirm.summaryAr}
              </div>
            </div>
            <ConfirmFooter
              tone="primary"
              status={syncLoading ? 'pending' : 'idle'}
              labels={{ idle: tr('إضافة إلى التقويم', 'Add to calendar'), pending: tr('جارٍ الإضافة', 'Adding') }}
              onCancel={() => setPendingGmailEventConfirm(null)}
              onConfirm={handleConfirmAddGmailEvent}
            />
          </>
        )}
      </PcModalFrame>

      {/* Explicit Confirmation Modal: Schedule Creative Activity in Free Slot on Google Calendar */}
      <PcModalFrame
        isOpen={creativeOpen}
        onClose={() => setPendingCreativeCalendarConfirm(null)}
        ariaLabel={tr('تأكيد تثبيت النشاط في التقويم', 'Confirm scheduling the activity')}
        backdropClassName={dashSheetBackdrop}
        panelClassName={`${PANEL} border-hairline space-y-4`}
      >
        {pendingCreativeCalendarConfirm && pendingCreativeCalendarConfirm.suggestedSlot && (
          <>
            <h2 className={`${sheetTitle} flex items-center gap-2`}>
              <Palette strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              <span>{tr('تأكيد تثبيت النشاط الإبداعي في', 'Schedule the creative activity in')} <bdi dir="ltr">Google Calendar</bdi></span>
            </h2>
            <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] p-3.5 dr-phone-meta text-xs space-y-1.5">
              <div className="dr-phone-body font-bold text-ink">
                <FluentEmoji emoji={pendingCreativeCalendarConfirm.activity.emoji} size={16} className="inline-block align-[-2px] me-1" />
                {pendingCreativeCalendarConfirm.activity.name}
              </div>
              <div className="font-mono-tabular text-[var(--dr-aqua)]">
                {tr('اليوم', 'Today')} ·{' '}
                <TimeRange from={formatMinutes12h(pendingCreativeCalendarConfirm.suggestedSlot.startMin, language)} to={formatMinutes12h(pendingCreativeCalendarConfirm.suggestedSlot.endMin, language)} /> (
                <bdi dir="ltr">{pendingCreativeCalendarConfirm.activity.sessionMinutes}</bdi> {tr('دقيقة', 'min')})
              </div>
              <div className="text-[var(--text-muted)] leading-relaxed">
                {tr('اختيرت من أوقات فراغك بعيداً عن الصلوات والنوم ومواعيد التقويم', 'Picked from your free time, clear of prayers, sleep and calendar events')}
              </div>
            </div>
            <ConfirmFooter
              tone="primary"
              status={syncLoading ? 'pending' : 'idle'}
              labels={{ idle: tr('تثبيت في التقويم', 'Add to calendar'), pending: tr('جارٍ التثبيت', 'Scheduling') }}
              onCancel={() => setPendingCreativeCalendarConfirm(null)}
              onConfirm={() => void handleConfirmScheduleCreative()}
            />
          </>
        )}
      </PcModalFrame>
    </>
  );
};
