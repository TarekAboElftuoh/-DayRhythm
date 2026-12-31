import React from 'react';
import { dashSheetBackdrop, sheetTitle } from '../ui/sheetTokens';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { Trash2, Pill } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { PcModalFrame } from '../ui/PcModalFrame';
import { GlassButton } from '../ui/GlassButton';
import { ConfirmFooter } from '../ui/ConfirmFooter';
import { TimeText } from '../ui/TimeText';

export const DeleteMedModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, onDeleteMedication, onOpenAssistantWithPrompt, pendingDeleteMed, setPendingDeleteMed,
  } = d;
  const cancel = () => setPendingDeleteMed(null);
  return (
    <PcModalFrame
      isOpen={Boolean(pendingDeleteMed)}
      ariaLabel="تأكيد حذف العلاج"
      onClose={cancel}
      backdropClassName={dashSheetBackdrop}
      panelClassName="w-full max-w-md max-h-full overflow-y-auto rounded-[28px] sm:rounded-2xl border p-4 sm:p-5 space-y-4 text-ink bg-[var(--dr-modal-surface)] border-hairline"
    >
      {pendingDeleteMed && (
        <>
            <div className="flex items-start justify-between gap-3">
              <h2 className={`${sheetTitle} flex items-center gap-2`}>
                <Trash2 strokeWidth={1.75} className="w-4 h-4 shrink-0 text-rose-400 sun:text-rose-800" aria-hidden="true" />
                <span>حذف العلاج؟</span>
              </h2>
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

            <p className="dr-phone-meta text-xs text-ink leading-relaxed">
              يُحذف نهائيًا من قائمتك والسحابة مع سجل جرعاته، وتتوقف تنبيهاته. لا يمكن التراجع.
            </p>
            <ConfirmFooter
              tone="danger"
              labels={{ idle: 'حذف نهائيًا' }}
              onCancel={cancel}
              onConfirm={() => { const { id } = pendingDeleteMed; cancel(); onDeleteMedication(id); }}
            />
            <GlassButton
              variant="ghost" size="sm" className="w-full"
              onClick={() => {
                const medName = pendingDeleteMed.name;
                cancel();
                onOpenAssistantWithPrompt(`احذف علاج «${medName}» من قائمة العلاجات والمكملات نهائياً واحذف حدثه المرتبط في Google Calendar لو موجود`);
              }}
            >
              <span>أو اطلب المراجعة والحذف من <bdi dir="ltr">Gemini</bdi></span>
            </GlassButton>
        </>
      )}
    </PcModalFrame>
  );
};
