import React from 'react';
import { Check, CheckCircle2, Calendar, Mail, Palette } from 'lucide-react';
import { formatMinutes12h, formatTime24To12h } from '../../engines/prayerEngine';
import { triggerHapticWaveform } from '../../engines/hapticsEngine';
import { t } from '../../engines/i18n';
import type { DashboardController } from './useDashboardController';
import { FluentEmoji } from '../FluentEmoji';
import { PcModalFrame } from '../ui/PcModalFrame';
import { GlassButton } from '../ui/GlassButton';

export const ConfirmActionModals: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, onToggleComplete, todayCairoIso, confirmHeroCompleteId, setConfirmHeroCompleteId, syncLoading, confirmDeleteGoogleEv, setConfirmDeleteGoogleEv, pendingTaskConfirmation, setPendingTaskConfirmation, pendingGmailEventConfirm, setPendingGmailEventConfirm, pendingCreativeCalendarConfirm, setPendingCreativeCalendarConfirm, handleConfirmDeleteGoogleEvent, handleConfirmTaskMutation, handleConfirmAddGmailEvent, handleConfirmScheduleCreative, nextAlarmBlock, nextAlarmDisplay,
  } = d;
  const heroOpen = Boolean(confirmHeroCompleteId && nextAlarmBlock && !nextAlarmBlock.isAnchor && confirmHeroCompleteId === nextAlarmBlock.id);
  const creativeOpen = Boolean(pendingCreativeCalendarConfirm && pendingCreativeCalendarConfirm.suggestedSlot);
  return (
    <>
      {/* Explicit Confirmation Modal: Complete Current Hero Task */}
      <PcModalFrame
        isOpen={heroOpen}
        onClose={() => setConfirmHeroCompleteId(null)}
        ariaLabel="تأكيد إنجاز المهمة الحالية"
        backdropClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop-scrim)] backdrop-blur-md p-2 sm:p-4"
        panelClassName="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--dr-aqua)]/40 glass-elevated p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
      >
        {heroOpen && nextAlarmBlock && (
          <>
            <h3 className="text-sm md:text-base font-bold text-[var(--dr-aqua)] flex items-center gap-2">
              <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              <span>تأكيد إنجاز المهمة الحالية؟</span>
            </h3>
            <div className="rounded-xl border border-white/10 bg-black/50 p-3.5 text-xs md:text-sm space-y-1">
              <div className="font-bold text-white flex items-center gap-2">
                <FluentEmoji emoji={nextAlarmBlock.emojiPair} size={16} />
                <span>{nextAlarmDisplay.title}</span>
              </div>
              <div className="font-mono-tabular text-xs md:text-xs text-zinc-400">
                {nextAlarmBlock.isAllDay
                  ? 'طوال اليوم'
                  : nextAlarmBlock.durationMin === 0
                    ? formatMinutes12h(nextAlarmBlock.startMin, language)
                    : `${formatMinutes12h(nextAlarmBlock.startMin, language)} – ${formatMinutes12h(nextAlarmBlock.startMin + nextAlarmBlock.durationMin, language)}`}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <GlassButton
                variant="primary"
                size="sm"
                className="flex-1"
                onClick={() => {
                  const id = confirmHeroCompleteId;
                  if (!id) return;
                  setConfirmHeroCompleteId(null);
                  if (id.startsWith('habit_')) d.onToggleHabitToday?.(id.slice('habit_'.length));
                  else onToggleComplete(id, true);
                }}
              >
                <Check size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                <span>نعم، تم الإنجاز</span>
              </GlassButton>
              <GlassButton size="sm" onClick={() => setConfirmHeroCompleteId(null)}>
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
        backdropClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop-scrim)] backdrop-blur-md p-2 sm:p-4"
        panelClassName="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-rose-500/40 glass-elevated p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-3"
      >
        {confirmDeleteGoogleEv && (
          <>
            <h3 className="text-sm font-bold text-rose-300">
              تأكيد حذف الحدث من Google Calendar
            </h3>
            <p className="text-xs text-zinc-300 leading-relaxed">
              هل أنت متأكد من حذف «{confirmDeleteGoogleEv.summary}» نهائياً من Google Calendar؟
            </p>
            <div className="flex items-center gap-2">
              <GlassButton
                variant="danger"
                size="sm"
                className="flex-1"
                disabled={syncLoading}
                onClick={handleConfirmDeleteGoogleEvent}
              >
                {syncLoading ? 'جارٍ الحذف...' : 'تأكيد الحذف'}
              </GlassButton>
              <GlassButton size="sm" onClick={() => setConfirmDeleteGoogleEv(null)}>
                إلغاء
              </GlassButton>
            </div>
          </>
        )}
      </PcModalFrame>

      {/* Explicit Confirmation Modal: Mutate Google Task */}
      <PcModalFrame
        isOpen={Boolean(pendingTaskConfirmation)}
        onClose={() => setPendingTaskConfirmation(null)}
        backdropClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop-scrim)] p-2 sm:p-4"
        panelClassName="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border glass-elevated p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
      >
        {pendingTaskConfirmation && (
          <>
            <h3 className="text-sm font-bold text-[var(--dr-aqua)]">
              تأكيد تعديل مهمة في Google Tasks
            </h3>
            <div className="rounded-xl border border-white/10 bg-black/60 p-3 text-xs space-y-1">
              <div className="font-bold text-white">{pendingTaskConfirmation.title}</div>
              <div className="text-zinc-400">
                الإجراء:{' '}
                {pendingTaskConfirmation.operation === 'create'
                  ? 'إضافة مهمة جديدة'
                  : pendingTaskConfirmation.operation === 'complete'
                    ? (
                        <span className="inline-flex items-center gap-1">
                          <span>تحديد المهمة كمكتملة</span>
                          <Check size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                        </span>
                      )
                    : pendingTaskConfirmation.operation === 'reopen'
                      ? 'إعادة فتح المهمة'
                      : 'حذف المهمة نهائياً'}
                {pendingTaskConfirmation.dueDateIso
                  ? ` · الاستحقاق: ${pendingTaskConfirmation.dueDateIso}`
                  : ''}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <GlassButton
                variant={pendingTaskConfirmation.operation === 'delete' ? 'danger' : 'primary'}
                size="sm"
                className="flex-1"
                disabled={syncLoading}
                onClick={() => {
                  if (pendingTaskConfirmation.operation === 'complete') triggerHapticWaveform('water_cup');
                  void handleConfirmTaskMutation();
                }}
              >
                {syncLoading ? 'جارٍ التنفيذ...' : 'تأكيد وتنفيذ في Google Tasks'}
              </GlassButton>
              <GlassButton size="sm" onClick={() => setPendingTaskConfirmation(null)}>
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
        backdropClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop-scrim)] p-2 sm:p-4"
        panelClassName="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border glass-elevated p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
      >
        {pendingGmailEventConfirm && (
          <>
            <h3 className="text-sm font-bold text-[var(--dr-aqua)] flex items-center gap-2">
              <Mail strokeWidth={1.75} className="w-4 h-4" />
              <span>تأكيد إضافة موعد من Gmail إلى Google Calendar</span>
            </h3>
            <div className="rounded-xl border border-white/10 bg-black/60 p-3.5 text-xs space-y-1.5">
              <div className="font-bold text-white">
                {pendingGmailEventConfirm.suggestedAction.title}
              </div>
              <div className="font-mono-tabular text-[var(--dr-aqua)]">
                {pendingGmailEventConfirm.dateIso} ·{' '}
                {formatTime24To12h(pendingGmailEventConfirm.startTime24, language)} (
                {pendingGmailEventConfirm.durationMinutes ?? 45} دقيقة)
              </div>
              <div className="text-zinc-400 leading-relaxed">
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
                {syncLoading ? 'جارٍ الإضافة...' : 'تأكيد الإضافة إلى التقويم'}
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
        backdropClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop-scrim)] p-2 sm:p-4"
        panelClassName="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border glass-elevated p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
      >
        {pendingCreativeCalendarConfirm && pendingCreativeCalendarConfirm.suggestedSlot && (
          <>
            <h3 className="text-sm font-bold text-[var(--dr-aqua)] flex items-center gap-2">
              <Palette strokeWidth={1.75} className="w-4 h-4" />
              <span>تأكيد تثبيت النشاط الإبداعي في Google Calendar</span>
            </h3>
            <div className="rounded-xl border border-white/10 bg-black/60 p-3.5 text-xs space-y-1.5">
              <div className="font-bold text-white">
                <FluentEmoji emoji={pendingCreativeCalendarConfirm.activity.emoji} size={16} className="inline-block align-[-2px] me-1" />
                {pendingCreativeCalendarConfirm.activity.name}
              </div>
              <div className="font-mono-tabular text-[var(--dr-aqua)]">
                اليوم ({todayCairoIso}) ·{' '}
                {formatMinutes12h(pendingCreativeCalendarConfirm.suggestedSlot.startMin, language)} –{' '}
                {formatMinutes12h(pendingCreativeCalendarConfirm.suggestedSlot.endMin, language)} (
                {pendingCreativeCalendarConfirm.activity.sessionMinutes} دقيقة)
              </div>
              <div className="text-zinc-400 leading-relaxed">
                تم اختيار هذه الفترة تلقائياً من أوقاتك الفاضية بعيداً عن الصلوات والنوم وأحداث التقويم المسجلة.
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
                {syncLoading ? 'جارٍ التثبيت...' : 'تأكيد التثبيت في التقويم'}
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
