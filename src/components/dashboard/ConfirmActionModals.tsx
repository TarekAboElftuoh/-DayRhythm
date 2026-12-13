import React, { useLayoutEffect, useState } from 'react';
import { heroConfirmSnapshot, pendingHeroHabit, type HeroConfirmSnapshot } from './heroConfirmSnapshot';
import { CheckCircle2, Mail, Palette } from 'lucide-react';
import { formatMinutes12h, formatTime24To12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { FluentEmoji } from '../FluentEmoji';
import { PcModalFrame } from '../ui/PcModalFrame';
import { GlassButton } from '../ui/GlassButton';
import { dashSheetBackdrop } from '../ui/sheetTokens';

const PANEL =
  'w-full max-w-md max-h-full overflow-y-auto rounded-[28px] sm:rounded-2xl border bg-[var(--dr-modal-surface)] text-ink p-4 sm:p-5';

export const ConfirmActionModals: React.FC<{ d: DashboardController }> = ({ d }) => {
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
        ariaLabel="تأكيد إنجاز المهمة الحالية"
        backdropClassName={dashSheetBackdrop}
        panelClassName={`${PANEL} border-[var(--dr-aqua)]/40 space-y-4`}
      >
        {hero && (
          <>
            <h3 className="text-sm md:text-base font-bold text-[var(--dr-aqua)] flex items-center gap-2">
              <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              <span>تأكيد إنجاز المهمة الحالية؟</span>
            </h3>
            <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] p-3.5 text-xs md:text-sm space-y-1">
              <div className="font-bold text-ink flex items-center gap-2">
                <FluentEmoji emoji={hero.emojiPair} size={16} />
                <span>{hero.title}</span>
              </div>
              <div className="font-mono-tabular text-xs text-[var(--text-muted)]">
                {hero.isAllDay
                  ? 'طوال اليوم'
                  : hero.durationMin === 0
                    ? <bdi dir="ltr">{formatMinutes12h(hero.startMin, language)}</bdi>
                    : <><bdi dir="ltr">{formatMinutes12h(hero.startMin, language)}</bdi> – <bdi dir="ltr">{formatMinutes12h(hero.startMin + hero.durationMin, language)}</bdi></>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <GlassButton
                variant="primary"
                size="sm"
                className="flex-1"
                onClick={completeHero}
              >
                <span>نعم، تم الإنجاز</span>
              </GlassButton>
              <GlassButton size="sm" onClick={closeHero}>
                إلغاء
              </GlassButton>
            </div>
          </>
        )}
      </PcModalFrame>

      {/* Explicit Confirmation Modal: Delete Event from Google Calendar */}
      <PcModalFrame
        isOpen={Boolean(confirmDeleteGoogleEv)}
        onClose={() => setConfirmDeleteGoogleEv(null)}
        ariaLabel="تأكيد حذف الحدث من التقويم"
        backdropClassName={dashSheetBackdrop}
        panelClassName={`${PANEL} border-rose-500/40 space-y-3`}
      >
        {confirmDeleteGoogleEv && (
          <>
            <h3 className="text-sm font-bold text-rose-300">
              تأكيد حذف الحدث من <bdi dir="ltr">Google Calendar</bdi>
            </h3>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              هل تريد حذف «<bdi>{confirmDeleteGoogleEv.summary}</bdi>» نهائياً من <bdi dir="ltr">Google Calendar</bdi>؟
            </p>
            <div className="flex items-center gap-2">
              <GlassButton
                variant="danger"
                size="sm"
                className="flex-1"
                disabled={syncLoading}
                onClick={handleConfirmDeleteGoogleEvent}
              >
                {syncLoading ? 'جارٍ الحذف' : 'تأكيد الحذف'}
              </GlassButton>
              <GlassButton size="sm" onClick={() => setConfirmDeleteGoogleEv(null)}>
                إلغاء
              </GlassButton>
            </div>
          </>
        )}
      </PcModalFrame>

      {/* Explicit Confirmation Modal: Add Gmail-Extracted Event to Google Calendar */}
      <PcModalFrame
        isOpen={Boolean(pendingGmailEventConfirm)}
        onClose={() => setPendingGmailEventConfirm(null)}
        ariaLabel="تأكيد إضافة موعد إلى التقويم"
        backdropClassName={dashSheetBackdrop}
        panelClassName={`${PANEL} border-hairline space-y-4`}
      >
        {pendingGmailEventConfirm && (
          <>
            <h3 className="text-sm font-bold text-[var(--dr-aqua)] flex items-center gap-2">
              <Mail strokeWidth={1.75} className="w-4 h-4" />
              <span>تأكيد إضافة موعد من <bdi dir="ltr">Gmail</bdi> إلى <bdi dir="ltr">Google Calendar</bdi></span>
            </h3>
            <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] p-3.5 text-xs space-y-1.5">
              <div className="font-bold text-ink">
                {pendingGmailEventConfirm.suggestedAction.title}
              </div>
              <div className="font-mono-tabular text-[var(--dr-aqua)]">
                <bdi dir="ltr">{pendingGmailEventConfirm.dateIso}</bdi> ·{' '}
                <bdi>{formatTime24To12h(pendingGmailEventConfirm.startTime24, language)}</bdi> (
                <bdi dir="ltr">{pendingGmailEventConfirm.durationMinutes ?? 45}</bdi> دقيقة)
              </div>
              <div className="text-[var(--text-muted)] leading-relaxed">
                {pendingGmailEventConfirm.summaryAr}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <GlassButton
                variant="primary"
                size="sm"
                className="flex-1"
                disabled={syncLoading}
                onClick={handleConfirmAddGmailEvent}
              >
                {syncLoading ? 'جارٍ الإضافة' : 'تأكيد الإضافة إلى التقويم'}
              </GlassButton>
              <GlassButton size="sm" onClick={() => setPendingGmailEventConfirm(null)}>
                إلغاء
              </GlassButton>
            </div>
          </>
        )}
      </PcModalFrame>

      {/* Explicit Confirmation Modal: Schedule Creative Activity in Free Slot on Google Calendar */}
      <PcModalFrame
        isOpen={creativeOpen}
        onClose={() => setPendingCreativeCalendarConfirm(null)}
        ariaLabel="تأكيد تثبيت النشاط في التقويم"
        backdropClassName={dashSheetBackdrop}
        panelClassName={`${PANEL} border-hairline space-y-4`}
      >
        {pendingCreativeCalendarConfirm && pendingCreativeCalendarConfirm.suggestedSlot && (
          <>
            <h3 className="text-sm font-bold text-[var(--dr-aqua)] flex items-center gap-2">
              <Palette strokeWidth={1.75} className="w-4 h-4" />
              <span>تأكيد تثبيت النشاط الإبداعي في <bdi dir="ltr">Google Calendar</bdi></span>
            </h3>
            <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] p-3.5 text-xs space-y-1.5">
              <div className="font-bold text-ink">
                <FluentEmoji emoji={pendingCreativeCalendarConfirm.activity.emoji} size={16} className="inline-block align-[-2px] me-1" />
                {pendingCreativeCalendarConfirm.activity.name}
              </div>
              <div className="font-mono-tabular text-[var(--dr-aqua)]">
                اليوم (<bdi dir="ltr">{todayCairoIso}</bdi>) ·{' '}
                <bdi>{formatMinutes12h(pendingCreativeCalendarConfirm.suggestedSlot.startMin, language)}</bdi> –{' '}
                <bdi>{formatMinutes12h(pendingCreativeCalendarConfirm.suggestedSlot.endMin, language)}</bdi> (
                <bdi dir="ltr">{pendingCreativeCalendarConfirm.activity.sessionMinutes}</bdi> دقيقة)
              </div>
              <div className="text-[var(--text-muted)] leading-relaxed">
                اختيرت من أوقات فراغك بعيداً عن الصلوات والنوم ومواعيد التقويم
              </div>
            </div>
            <div className="flex items-center gap-2">
              <GlassButton
                variant="primary"
                size="sm"
                className="flex-1"
                disabled={syncLoading}
                onClick={() => void handleConfirmScheduleCreative()}
              >
                {syncLoading ? 'جارٍ التثبيت' : 'تأكيد التثبيت في التقويم'}
              </GlassButton>
              <GlassButton size="sm" onClick={() => setPendingCreativeCalendarConfirm(null)}>
                إلغاء
              </GlassButton>
            </div>
          </>
        )}
      </PcModalFrame>
    </>
  );
};
