import React from 'react';
import { glassSurface, sheetBackdrop } from '../ui/sheetTokens';
import { Trash2, Calendar, X, Pill } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { t } from '../../engines/i18n';
import type { DashboardController } from './useDashboardController';
import { PcModalFrame } from '../ui/PcModalFrame';
import { GlassButton } from '../ui/GlassButton';

export const DeleteMedModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, onDeleteMedication, onOpenAssistantWithPrompt, pendingDeleteMed, setPendingDeleteMed, deleteMedStep, setDeleteMedStep, deleteMedConfirmed, setDeleteMedConfirmed,
  } = d;
  const cancel = () => {
    setPendingDeleteMed(null);
    setDeleteMedStep(1);
    setDeleteMedConfirmed(false);
  };
  return (
    <PcModalFrame
      isOpen={Boolean(pendingDeleteMed)}
      ariaLabel="تأكيد حذف العلاج على مرحلتين"
      onBack={cancel}
      backdropClassName={`${sheetBackdrop} text-sm md:text-base`}
      panelClassName={`w-full max-w-md max-h-full overflow-y-auto rounded-[28px] sm:rounded-2xl border p-4 sm:p-5 space-y-4 text-[var(--text-primary)] ${glassSurface}`}
    >
      {pendingDeleteMed && (
        <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-rose-400 [html.theme-sun_&]:text-rose-800 flex items-center gap-2">
                  <Trash2 strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                  <span>
                    {deleteMedStep === 1
                      ? 'تأكيد حذف العلاج — المرحلة 1 من 2'
                      : 'التأكيد النهائي — المرحلة 2 من 2'}
                  </span>
                </h3>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  حماية ضد الحذف بالخطأ من قائمتك اليومية والسحابة.
                </p>
              </div>
              <GlassButton
                variant="ghost"
                size="icon"
                onClick={cancel}
                className="shrink-0"
                aria-label="إغلاق"
              >
                <X strokeWidth={1.75} className="w-4 h-4" />
              </GlassButton>
            </div>

            <div className="rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white p-3.5 text-xs space-y-1.5">
              <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <Pill size={16} strokeWidth={1.5} className="shrink-0 text-[var(--text-primary)]" aria-hidden="true" />
                <span>{pendingDeleteMed.name}</span>
              </div>
              {(() => {
                const times =
                  pendingDeleteMed.times24 && pendingDeleteMed.times24.length > 0
                    ? pendingDeleteMed.times24
                    : pendingDeleteMed.time24
                      ? [pendingDeleteMed.time24]
                      : [];
                return times.length > 0 ? (
                  <div className="font-mono-tabular text-xs text-[var(--text-primary)]">
                    المواعيد: {times.map((t24) => formatTime24To12h(t24, language)).join(' · ')}
                  </div>
                ) : null;
              })()}
              {typeof pendingDeleteMed.remainingDoses === 'number' &&
                pendingDeleteMed.remainingDoses >= 0 && (
                  <div className="font-mono-tabular text-xs text-[var(--text-muted)]">
                    الجرعات المتبقية المسجلة: {pendingDeleteMed.remainingDoses}
                  </div>
                )}
            </div>

            {deleteMedStep === 1 ? (
              <div className="space-y-2.5">
                <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                  هل تريد حذف هذا العلاج نهائياً وإيقاف جميع تنبيهاته اليومية؟ يمكنك أيضاً ترك شات Gemini يراجع الحذف ويزيل حدثه من التقويم معك.
                </p>
                <div className="flex flex-col gap-2">
                  <GlassButton
                    variant="danger"
                    onClick={() => {
                      setDeleteMedStep(2);
                      setDeleteMedConfirmed(false);
                    }}
                    className="w-full text-xs font-bold"
                  >
                    متابعة للحذف (المرحلة 1 من 2) ←
                  </GlassButton>
                  <GlassButton
                    variant="primary"
                    onClick={() => {
                      const medName = pendingDeleteMed.name;
                      setPendingDeleteMed(null);
                      setDeleteMedStep(1);
                      setDeleteMedConfirmed(false);
                      onOpenAssistantWithPrompt(
                        `احذف علاج «${medName}» من قائمة العلاجات والمكملات نهائياً واحذف حدثه المرتبط في Google Calendar لو موجود`
                      );
                    }}
                    className="w-full text-xs"
                  >
                    اطلب من شات Gemini الحذف والمراجعة
                  </GlassButton>
                  <GlassButton
                    variant="default"
                    onClick={() => {
                      setPendingDeleteMed(null);
                      setDeleteMedStep(1);
                      setDeleteMedConfirmed(false);
                    }}
                    className="w-full text-xs"
                  >
                    إلغاء — الاحتفاظ بالعلاج
                  </GlassButton>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="flex min-h-11 items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/[0.06] p-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={deleteMedConfirmed}
                    onChange={(e) => setDeleteMedConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-rose-500 cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-[var(--text-primary)] leading-relaxed">
                    نعم، أؤكد حذف <strong className="text-[var(--text-primary)]">«{pendingDeleteMed.name}»</strong> نهائياً من قائمتي والسحابة ولن يتم التذكير به مجدداً.
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <GlassButton
                    variant="danger"
                    disabled={!deleteMedConfirmed}
                    onClick={() => {
                      const targetId = pendingDeleteMed.id;
                      setPendingDeleteMed(null);
                      setDeleteMedStep(1);
                      setDeleteMedConfirmed(false);
                      onDeleteMedication(targetId);
                    }}
                    className="flex-1 text-xs font-bold"
                  >
                    تأكيد الحذف النهائي
                  </GlassButton>
                  <GlassButton
                    variant="default"
                    onClick={() => {
                      setDeleteMedStep(1);
                      setDeleteMedConfirmed(false);
                    }}
                    className="text-xs"
                  >
                    رجوع
                  </GlassButton>
                </div>
              </div>
            )}
        </>
      )}
    </PcModalFrame>
  );
};
