import React from 'react';
import { dashSheetBackdrop, sheetTitle } from '../ui/sheetTokens';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { Trash2, Pill } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { PcModalFrame } from '../ui/PcModalFrame';
import { GlassButton } from '../ui/GlassButton';
import { GlassCheckbox } from '../ui/GlassCheckbox';
import { ConfirmFooter } from '../ui/ConfirmFooter';
import { TimeText } from '../ui/TimeText';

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
      backdropClassName={dashSheetBackdrop}
      panelClassName="w-full max-w-md max-h-full overflow-y-auto rounded-[28px] sm:rounded-2xl border p-4 sm:p-5 space-y-4 text-ink bg-[var(--dr-modal-surface)] border-hairline"
    >
      {pendingDeleteMed && (
        <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className={`${sheetTitle} flex items-center gap-2`}>
                  <Trash2 strokeWidth={1.75} className="w-4 h-4 shrink-0 text-rose-400 sun:text-rose-800" aria-hidden="true" />
                  <span>
                    {deleteMedStep === 1
                      ? <>تأكيد حذف العلاج — المرحلة <bdi dir="ltr">1</bdi> من <bdi dir="ltr">2</bdi></>
                      : <>التأكيد النهائي — المرحلة <bdi dir="ltr">2</bdi> من <bdi dir="ltr">2</bdi></>}
                  </span>
                </h2>
                <p className="mt-1 dr-phone-meta text-xs text-[var(--text-muted)]">
                  حماية من الحذف غير المقصود
                </p>
              </div>
              <ModalCloseButton onClose={cancel} />
            </div>

            <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] p-3.5 dr-phone-meta text-xs space-y-1.5">
              <div className="dr-phone-body font-bold text-ink flex items-center gap-1.5">
                <Pill size={16} strokeWidth={1.5} className="shrink-0 text-ink" aria-hidden="true" />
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
                  <div className="font-mono-tabular dr-phone-meta text-xs text-ink">
                    المواعيد:{' '}
                    {times.map((t24, i) => (
                      <React.Fragment key={`${i}-${t24}`}>{i > 0 && ' · '}<TimeText value={formatTime24To12h(t24, language)} /></React.Fragment>
                    ))}
                  </div>
                ) : null;
              })()}
              {typeof pendingDeleteMed.remainingDoses === 'number' &&
                pendingDeleteMed.remainingDoses >= 0 && (
                  <div className="font-mono-tabular dr-phone-meta text-xs text-[var(--text-muted)]">
                    الجرعات المتبقية المسجلة: <bdi dir="ltr">{pendingDeleteMed.remainingDoses}</bdi>
                  </div>
                )}
            </div>

            {deleteMedStep === 1 ? (
              <div className="space-y-2.5">
                <p className="dr-phone-meta text-xs text-ink leading-relaxed">
                  هل تريد حذف هذا العلاج نهائياً وإيقاف تنبيهاته؟ يمكن أيضاً أن يراجع <bdi dir="ltr">Gemini</bdi> الحذف ويزيل حدثه من التقويم
                </p>
                <div className="flex flex-col gap-2">
                  <GlassButton
                    variant="default"
                    onClick={cancel}
                    className="w-full dr-phone-meta text-xs"
                  >
                    إلغاء — الاحتفاظ بالعلاج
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
                    className="w-full dr-phone-meta text-xs"
                  >
                    اطلب من <bdi dir="ltr">Gemini</bdi> الحذف والمراجعة
                  </GlassButton>
                  <GlassButton
                    variant="danger"
                    onClick={() => {
                      setDeleteMedStep(2);
                      setDeleteMedConfirmed(false);
                    }}
                    className="w-full dr-phone-meta text-xs font-bold"
                  >
                    متابعة للحذف
                  </GlassButton>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="flex min-h-12 items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/[0.06] p-1.5 pe-3 cursor-pointer select-none">
                  <GlassCheckbox
                    tone="danger"
                    checked={deleteMedConfirmed}
                    onChange={setDeleteMedConfirmed}
                    ariaLabelledBy="delete-med-confirm-label"
                  />
                  <span id="delete-med-confirm-label" className="dr-phone-meta text-xs text-ink leading-relaxed">
                    نعم، أؤكد حذف <strong className="text-ink">«<bdi>{pendingDeleteMed.name}</bdi>»</strong> نهائياً من قائمتي والسحابة وإيقاف التذكير به
                  </span>
                </label>

                <ConfirmFooter
                  tone="danger"
                  disabled={!deleteMedConfirmed}
                  labels={{ idle: 'حذف العلاج نهائياً' }}
                  cancelLabel="رجوع"
                  onCancel={() => {
                    setDeleteMedStep(1);
                    setDeleteMedConfirmed(false);
                  }}
                  onConfirm={() => {
                    const targetId = pendingDeleteMed.id;
                    setPendingDeleteMed(null);
                    setDeleteMedStep(1);
                    setDeleteMedConfirmed(false);
                    onDeleteMedication(targetId);
                  }}
                />
              </div>
            )}
        </>
      )}
    </PcModalFrame>
  );
};
