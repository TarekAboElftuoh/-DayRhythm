import React from 'react';
import { Leaf, AlertCircle, ShoppingBag, X } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import type { DashboardController } from './useDashboardController';
import type { TomorrowAlertInfo } from '../../types/dayrhythm';
import { saveFlag } from '../../utils/persistedSetter';

function EarlyReminder({ alert }: { alert: TomorrowAlertInfo }) {
  const key = `dr.earlyReminder.dismissed.${alert.tomorrowIso}`;
  const [dismissed, setDismissed] = React.useState(() => {
    try { return localStorage.getItem(key) === '1'; }
    catch { return false; }
  });
  React.useEffect(() => {
    const syncDismissal = (event: StorageEvent) => {
      if (event.key === key && event.newValue === '1') setDismissed(true);
    };
    window.addEventListener('storage', syncDismissal);
    return () => window.removeEventListener('storage', syncDismissal);
  }, [key]);
  if (dismissed) return null;

  return (
    <div dir="rtl" className="rounded-xl border border-cyan-400/20 bg-cyan-400/[0.04] px-4 py-3 text-[13px]">
      <div className="flex items-start gap-2">
        <AlertCircle size={16} strokeWidth={1.75} className="mt-1 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1 wrap-anywhere leading-relaxed">
          <p className="font-semibold text-ink">{alert.headlineAr}</p>
          <p className="text-[var(--text-muted)]">{alert.detailAr}</p>
        </div>
        <GlassButton
          variant="ghost" size="icon" className="shrink-0" aria-label="إخفاء التذكير لهذا اليوم"
          onClick={() => {
            saveFlag(key)(true);
            setDismissed(true);
          }}
        >
          <X size={16} aria-hidden="true" />
        </GlassButton>
      </div>
    </div>
  );
}

export const LowStockAlertBanner: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onRefillMedication, onOpenAssistantWithPrompt, tomorrowAlert, lowEnergyActive, onToggleLowEnergyToday, purchaseMedId, setPurchaseMedId, purchaseAddDoses, setPurchaseAddDoses, purchaseMode, setPurchaseMode, purchaseAlertDays, setPurchaseAlertDays, openPurchaseRestockForm, lowStockMedications,
  } = d;
  return (
    <>
      {lowStockMedications.length > 0 && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-400/[0.06] px-4 py-3 text-[13px] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[var(--dr-warning)] font-semibold">
              <AlertCircle strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-warning)] shrink-0" />
              <span>مخزون أدوية منخفض <bdi dir="ltr">({lowStockMedications.length})</bdi></span>
            </div>
          </div>
          <div className="divide-y divide-amber-400/15">
            {lowStockMedications.map(({ med, remainingDoses, daysLeftRounded, dailyRate, defaultPackSize }) => {
              const isOpen = purchaseMedId === med.id;
              const enteredQty = Math.max(0, Math.min(500, Math.round(Number(purchaseAddDoses) || 0)));
              const previewTotal =
                purchaseMode === 'add'
                  ? Math.min(500, remainingDoses + enteredQty)
                  : enteredQty;
              const previewDays = Math.ceil(previewTotal / Math.max(0.14, dailyRate));
              return (
                <div key={`top-low-${med.id}`} className="py-2 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <bdi className="font-semibold text-ink truncate">{med.name}</bdi>
                      <span
                        className={`font-mono-tabular text-[13px] shrink-0 ${
                          remainingDoses === 0 ? 'text-[var(--dr-danger)] font-semibold' : 'text-[var(--dr-warning)]'
                        }`}
                      >
                        ·{' '}
                        {remainingDoses === 0
                          ? 'نفد المخزون'
                          : <>المتبقي <bdi dir="ltr">{remainingDoses}</bdi> جرعة · نحو <bdi dir="ltr">{daysLeftRounded}</bdi> يومًا</>}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <GlassButton
                        variant="default" size="sm"
                        onClick={() => {
                          onRefillMedication(med.id, defaultPackSize, med.refillAlertDays ?? 3, 'add');
                          if (purchaseMedId === med.id) setPurchaseMedId(null);
                        }}
                        title={`تعبئة عبوة جديدة (${defaultPackSize} جرعة)`}
                      >
                        عبوة جديدة <bdi dir="ltr">({defaultPackSize})</bdi>
                      </GlassButton>
                      <GlassButton
                        variant="primary" size="sm"
                        onClick={() => openPurchaseRestockForm(med)}
                      >
                        <ShoppingBag strokeWidth={1.75} className="w-4 h-4" />
                        <span>شراء</span>
                      </GlassButton>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="rounded-xl border border-[var(--dr-aqua)]/30 bg-[var(--bg-surface)] p-3 space-y-2 text-[13px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[var(--text-muted)]">الكمية</span>
                        {[14, 20, 30, 60].map((qty) => (
                          <GlassButton
                            key={qty}
                            variant={purchaseAddDoses === String(qty) ? 'pill-active' : 'pill'} size="sm"
                            onClick={() => setPurchaseAddDoses(String(qty))}
                            className="min-w-[44px] font-mono-tabular"
                          >
                            <bdi dir="ltr">+{qty}</bdi>
                          </GlassButton>
                        ))}
                        <input
                          type="number"
                          dir="ltr"
                          min={1}
                          max={500}
                          value={purchaseAddDoses}
                          onChange={(e) => setPurchaseAddDoses(e.target.value)}
                          className="w-20 min-h-11 rounded-xl border border-hairline sun:border-[var(--dr-control-boundary)] bg-[var(--bg-card)] px-2 py-2 text-ink font-mono-tabular focus:outline-none focus:border-[var(--dr-aqua)]"
                          aria-label="عدد الجرعات المشتراة"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <GlassButton
                            variant={purchaseMode === 'add' ? 'pill-active' : 'pill'} size="sm"
                            onClick={() => setPurchaseMode('add')}
                          >
                            إضافة <bdi dir="ltr">({remainingDoses} + {enteredQty})</bdi>
                          </GlassButton>
                          <GlassButton
                            variant={purchaseMode === 'set' ? 'pill-active' : 'pill'} size="sm"
                            onClick={() => setPurchaseMode('set')}
                          >
                            ضبط الإجمالي
                          </GlassButton>
                        </div>
                        <span className="font-mono-tabular text-[13px] text-[var(--dr-success)]">
                          الرصيد <bdi dir="ltr">{previewTotal}</bdi> · نحو <bdi dir="ltr">{previewDays}</bdi> يومًا
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline">
                        <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--text-muted)]">
                          <span>تنبيه قبل</span>
                          {[2, 3, 5].map((d) => (
                            <GlassButton
                              key={d}
                              variant={purchaseAlertDays === d ? 'pill-active' : 'pill'} size="sm"
                              onClick={() => setPurchaseAlertDays(d)}
                              className="min-w-[44px] sm:min-w-0"
                            >
                              <bdi dir="ltr">{d}</bdi> يوم
                            </GlassButton>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <GlassButton
                            variant="ghost" size="sm"
                            onClick={() => setPurchaseMedId(null)}
                          >
                            إلغاء
                          </GlassButton>
                          <GlassButton
                            variant="primary" size="sm"
                            disabled={previewTotal <= 0}
                            onClick={() => {
                              onRefillMedication(med.id, enteredQty, purchaseAlertDays, purchaseMode);
                              setPurchaseMedId(null);
                            }}
                          >
                            حفظ
                          </GlassButton>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {lowEnergyActive && (
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.04] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink">
          <div className="flex items-center gap-2">
            <Leaf strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-success)] shrink-0" />
            <span>اليوم الهادئ مفعّل · الأولوية للصلاة والنوم</span>
          </div>
          <div className="flex items-center gap-3">
            <GlassButton
              variant="primary" size="sm"
              onClick={() =>
                onOpenAssistantWithPrompt(
                  'راجع جدول اليوم الهادئ واقترح ما يمكن تأجيله إلى الغد مع مراعاة الصلاة والنوم'
                )
              }
            >
              خفّف جدولي
            </GlassButton>
            <GlassButton
              variant="ghost" size="sm"
              onClick={onToggleLowEnergyToday}
            >
              إنهاء
            </GlassButton>
          </div>
        </div>
      )}

      {tomorrowAlert && <EarlyReminder key={tomorrowAlert.tomorrowIso} alert={tomorrowAlert} />}
    </>
  );
};
