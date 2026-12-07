import React from 'react';
import { Leaf, AlertCircle, ShoppingBag } from 'lucide-react';
import { t } from '../../engines/i18n';
import { GlassButton } from '../ui/GlassButton';
import type { DashboardController } from './useDashboardController';

export const LowStockAlertBanner: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onRefillMedication, onOpenAssistantWithPrompt, tomorrowAlert, lowEnergyActive, onToggleLowEnergyToday, purchaseMedId, setPurchaseMedId, purchaseAddDoses, setPurchaseAddDoses, purchaseMode, setPurchaseMode, purchaseAlertDays, setPurchaseAlertDays, openPurchaseRestockForm, lowStockMedications,
  } = d;
  return (
    <>
      {/* Single Authoritative Low-Stock Medications Alert (No duplicate warning inside Meds card) */}
      {lowStockMedications.length > 0 && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-400/[0.06] px-4 py-3 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-200 font-semibold">
              <AlertCircle strokeWidth={1.75} className="w-4 h-4 text-amber-300 shrink-0" />
              <span>مخزون قارب على النفاد ({lowStockMedications.length})</span>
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
                      <span className="font-semibold text-white truncate">{med.name}</span>
                      <span
                        className={`font-mono-tabular text-xs shrink-0 ${
                          remainingDoses === 0 ? 'text-rose-300 font-bold' : 'text-amber-200/90'
                        }`}
                      >
                        ·{' '}
                        {remainingDoses === 0
                          ? 'نفد المخزون'
                          : `متبقٍ ${remainingDoses} (~${daysLeftRounded} ${daysLeftRounded === 1 ? 'يوم' : 'أيام'})`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <GlassButton
                        variant="default" size="sm"
                        onClick={() => {
                          onRefillMedication(med.id, defaultPackSize, med.refillAlertDays ?? 3, 'add');
                          if (purchaseMedId === med.id) setPurchaseMedId(null);
                        }}
                        title={`تعبئة عبوة جديدة (${defaultPackSize} جرعة)`}
                      >
                        عبوة جديدة ({defaultPackSize})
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
                    <div className="rounded-xl border border-[var(--dr-aqua)]/30 bg-black/75 p-2.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-zinc-400">الكمية:</span>
                        {[14, 20, 30, 60].map((qty) => (
                          <GlassButton
                            key={qty}
                            variant={purchaseAddDoses === String(qty) ? 'pill-active' : 'pill'} size="sm"
                            onClick={() => setPurchaseAddDoses(String(qty))}
                            className="min-w-[44px] font-mono-tabular"
                          >
                            +{qty}
                          </GlassButton>
                        ))}
                        <input
                          type="number"
                          min={1}
                          max={500}
                          value={purchaseAddDoses}
                          onChange={(e) => setPurchaseAddDoses(e.target.value)}
                          className="w-18 rounded-xl border border-white/15 bg-black px-2 py-0.5 text-white font-mono-tabular focus:outline-none focus:border-[var(--dr-aqua)]"
                          aria-label="عدد الجرعات المشتراة"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <GlassButton
                            variant={purchaseMode === 'add' ? 'pill-active' : 'pill'} size="sm"
                            onClick={() => setPurchaseMode('add')}
                          >
                            إضافة ({remainingDoses} + {enteredQty})
                          </GlassButton>
                          <GlassButton
                            variant={purchaseMode === 'set' ? 'pill-active' : 'pill'} size="sm"
                            onClick={() => setPurchaseMode('set')}
                          >
                            تعيين إجمالي
                          </GlassButton>
                        </div>
                        <span className="font-mono-tabular text-xs text-[var(--dr-success)]">
                          الرصيد: {previewTotal} (~{previewDays} ي)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10">
                        <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                          <span>تنبيه قبل:</span>
                          {[2, 3, 5].map((d) => (
                            <GlassButton
                              key={d}
                              variant={purchaseAlertDays === d ? 'pill-active' : 'pill'} size="sm"
                              onClick={() => setPurchaseAlertDays(d)}
                              className="min-w-[44px] sm:min-w-0"
                            >
                              {d} ي
                            </GlassButton>
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5">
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
                            حفظ ✓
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
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.04] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100/90">
          <div className="flex items-center gap-2">
            <Leaf strokeWidth={1.75} className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>وضع اليوم الهادئ مفعّل — الأولوية للصلاة والنوم فقط.</span>
          </div>
          <div className="flex items-center gap-3">
            <GlassButton
              variant="primary" size="sm"
              onClick={() =>
                onOpenAssistantWithPrompt(
                  'أنا في وضع اليوم الهادئ (طاقتي منخفضة النهاردة) — راجع جدولي ومهامي واقترح عليّ إيه يتأجل لبكرة بهدوء مع حماية الصلاة والنوم.'
                )
              }
            >
              تخفيف مع Gemini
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

      {tomorrowAlert && (
        <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/[0.04] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle strokeWidth={1.75} className="w-4 h-4 text-cyan-300 shrink-0" />
            <div className="min-w-0 truncate">
              <span className="font-semibold text-white">{tomorrowAlert.headlineAr}</span>
              <span className="text-zinc-400"> · {tomorrowAlert.detailAr}</span>
            </div>
          </div>
          <GlassButton
            variant="primary" size="sm"
            onClick={() =>
              onOpenAssistantWithPrompt(
                `غداً ${tomorrowAlert.weekdayAr} (${tomorrowAlert.tomorrowIso}) عندي: ${tomorrowAlert.detailAr} — ساعدني أرتّب جدول غداً مسبقاً بدون ما يضغط على الصلاة أو النوم.`
              )
            }
            className="shrink-0 whitespace-nowrap"
          >
            رتّب غداً ←
          </GlassButton>
        </div>
      )}
    </>
  );
};
