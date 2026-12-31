import React from 'react';
import { Leaf, CircleAlert, ShoppingBag } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import type { DashboardController } from './useDashboardController';
import { NoticeBanner } from '../ui/NoticeBanner';
import { FormSection } from '../medications/form/FormSection';
import { AR_DAY, AR_DAY_AFTER, arCount } from '../../utils/arCount';
import { EarlyReminderBanner } from './EarlyReminderBanner';

export const LowStockAlertBanner: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onRefillMedication, onOpenAssistantWithPrompt, tomorrowAlert, lowEnergyActive, onToggleLowEnergyToday, purchaseMedId, setPurchaseMedId, purchaseAddDoses, setPurchaseAddDoses, purchaseMode, setPurchaseMode, purchaseAlertDays, setPurchaseAlertDays, openPurchaseRestockForm, lowStockMedications,
  } = d;
  // One medicine: title, name and buttons share one row. More: the title stands above the list.
  const single = lowStockMedications.length === 1;
  const title = (
    <div className="flex items-center gap-2 text-sm leading-[22px] font-semibold text-ink">
      <CircleAlert strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-warning)] shrink-0" aria-hidden="true" />
      <span>مخزون أدوية منخفض <bdi dir="ltr">({lowStockMedications.length})</bdi></span>
    </div>
  );
  return (
    <>
      <NoticeBanner tone="warning" show={lowStockMedications.length > 0} className="space-y-2">
          {!single && title}
          <div className="divide-y divide-[var(--dr-warning)]/15">
            {lowStockMedications.map(({ med, remainingDoses, daysLeftRounded, dailyRate, defaultPackSize }) => {
              const isOpen = purchaseMedId === med.id;
              const enteredQty = Math.max(0, Math.min(500, Math.round(Number(purchaseAddDoses) || 0)));
              const previewTotal =
                purchaseMode === 'add'
                  ? Math.min(500, remainingDoses + enteredQty)
                  : enteredQty;
              const previewDays = Math.ceil(previewTotal / Math.max(0.14, dailyRate));
              return (
                <div key={`top-low-${med.id}`} className="py-2 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 max-[379px]:flex-wrap">
                    <div className="min-w-0 flex-1 max-[379px]:basis-full">
                      {single && title}
                      <p className={`text-[13px] leading-5 ${single ? 'ps-6' : ''}`}>
                      <bdi className="font-semibold text-ink [overflow-wrap:anywhere]">{med.name}</bdi>{' '}
                      <span
                        className={`font-mono-tabular whitespace-nowrap ${
                          remainingDoses === 0 ? 'text-[var(--dr-danger)] font-semibold' : 'text-[var(--dr-warning-ink)]'
                        }`}
                      >
                        ·{' '}
                        {remainingDoses === 0
                          ? 'نفد المخزون'
                          : <>يكفي نحو <bdi>{daysLeftRounded === 1 ? 'يوم' : arCount(daysLeftRounded, AR_DAY_AFTER)}</bdi></>}
                      </span>
                      </p>
                    </div>
                    <div className={`flex shrink-0 items-center gap-1.5 sm:gap-2 ${single ? 'max-[379px]:ps-6' : ''}`}>
                      <GlassButton
                        variant="default" size="sm" aria-label={`عبوة جديدة (${defaultPackSize})، ${med.name}`}
                        onClick={() => {
                          onRefillMedication(med.id, defaultPackSize, med.refillAlertDays ?? 3, 'add');
                          if (purchaseMedId === med.id) setPurchaseMedId(null);
                        }}
                        title={`تعبئة عبوة جديدة (${defaultPackSize} جرعة)`}
                      >
                        <span>عبوة<span className="max-sm:hidden"> جديدة</span> <bdi dir="ltr">({defaultPackSize})</bdi></span>
                      </GlassButton>
                      <GlassButton
                        variant="primary" size="sm"
                        onClick={() => openPurchaseRestockForm(med)}
                      >
                        <ShoppingBag strokeWidth={1.75} className="w-4 h-4 max-sm:hidden" aria-hidden="true" />
                        <span>شراء</span>
                      </GlassButton>
                    </div>
                  </div>

                  <FormSection show={isOpen}>
                    <div className="pt-2">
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
                            الرصيد <bdi dir="ltr">{previewTotal}</bdi> · نحو <bdi>{arCount(previewDays, AR_DAY)}</bdi>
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
                                <bdi>{arCount(d, AR_DAY)}</bdi>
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
                    </div>
                  </FormSection>
                </div>
              );
            })}
          </div>
      </NoticeBanner>

      <NoticeBanner tone="success" show={lowEnergyActive} className="text-ink flex flex-wrap items-center justify-between gap-2">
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
      </NoticeBanner>

      {tomorrowAlert && <EarlyReminderBanner key={tomorrowAlert.tomorrowIso} alert={tomorrowAlert} />}
    </>
  );
};
