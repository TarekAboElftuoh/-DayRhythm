import React from 'react';
import { PillGroup } from '../ui/scrub/PillGroup';
import { AnimatePresence, m } from 'framer-motion';
import {
  BatteryCharging,
  CheckCircle2,
  ExternalLink,
  AlertTriangle,
  Clock,
  Sparkles,
} from 'lucide-react';
import { type LiveAlertsLeadMinutes } from '../../firebase';
import { openLiveAlertSettings } from '../../services/androidPermissions';
import type { MobilePreviewViewProps } from './types';

import { PersistentCountdownToggleCard } from './PersistentCountdownToggleCard';
import { GlassSwitch } from '../ui/GlassSwitch';

export const LiveAlertsSection: React.FC<{
  deviceSettings: MobilePreviewViewProps['deviceSettings'];
  onUpdateDeviceSettings: MobilePreviewViewProps['onUpdateDeviceSettings'];
  isAndroid: boolean;
  promotedGranted: boolean | null;
  alwaysOn: boolean;
  showChargingPill: boolean;
  persistentEnabled: boolean;
}> = ({
  deviceSettings,
  onUpdateDeviceSettings,
  isAndroid,
  promotedGranted,
  alwaysOn,
  showChargingPill,
  persistentEnabled,
}) => {
  return (
    <>
      {/* Primary Section 1: OnePlus 12R Dynamic Island (Live Alerts) + Persistent Countdown Notification */}
      <section className="glass-card rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] p-4 space-y-4 text-[var(--text-primary)]">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="live-alerts-label" className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Sparkles strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
              <span>كبسولة شريط الحالة (Live Alerts)</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              تظهر تلقائياً في شريط حالة OnePlus 12R (بجوار الكاميرا) قبل الموعد بـ {deviceSettings.liveAlertsLeadMinutes} دقائق أو طوال الوقت مع الإيموجي والعدّاد التنازلي وحالة الشحن.
            </p>
          </div>
          <GlassSwitch
            ariaLabelledBy="live-alerts-label"
            checked={deviceSettings.liveAlertsEnabled}
            onChange={(checked) => onUpdateDeviceSettings({ liveAlertsEnabled: checked })}
            className="shrink-0"
          />
        </div>

        {/* Android 16 / OxygenOS 16 Live Alerts System Permission Diagnostic Banner */}
        {isAndroid && promotedGranted === false && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertTriangle strokeWidth={1.75} className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="text-xs text-[var(--text-primary)] leading-relaxed">
                <span className="font-bold block text-amber-300 [html.theme-sun_&]:text-amber-700">إذن النظام مطلوب لإظهار Live Alerts</span>
                فعّل خيار «التنبيهات المباشرة / Promoted Notifications» للتطبيق في إعدادات أندرويد 16 حتى تظهر الكبسولة أعلى الشاشة.
              </div>
            </div>
            <button
              type="button"
              onClick={openLiveAlertSettings}
              className="min-h-[44px] px-3.5 rounded-xl bg-amber-400 text-black text-xs font-bold hover:bg-amber-300 transition-colors cursor-pointer shrink-0 flex items-center gap-1.5"
            >
              <span>تفعيل من النظام</span>
              <ExternalLink strokeWidth={1.75} className="w-4 h-4" />
            </button>
          </div>
        )}

        {isAndroid && promotedGranted === true && deviceSettings.liveAlertsEnabled && (
          <div className="rounded-xl border border-[#4ADE80]/25 bg-[#4ADE80]/8 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--dr-success)] font-semibold flex items-center gap-1.5">
              <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              <span>إذن Live Alerts مفعّل في النظام ✓</span>
            </span>
            <button
              type="button"
              onClick={openLiveAlertSettings}
              className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-xl text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] transition-colors cursor-pointer flex items-center gap-1"
            >
              <span>فتح الإعدادات</span>
              <ExternalLink strokeWidth={1.75} className="w-4 h-4" />
            </button>
          </div>
        )}

        <AnimatePresence initial={false}>
          {deviceSettings.liveAlertsEnabled && (
            <m.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="space-y-4 pt-1">
                {/* Lead time options: 5 / 10 / 15 / 20 / 30 min + Always On */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Clock strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                      <span>تبدأ الكبسولة بالظهور قبل الموعد بـ</span>
                    </span>
                    <span className="font-mono-tabular text-xs font-medium text-[var(--dr-aqua)]">
                      {alwaysOn ? 'ظهور مستمر طوال اليوم' : `قبل ${deviceSettings.liveAlertsLeadMinutes} دقائق`}
                    </span>
                  </div>

                  <PillGroup
                    layoutId="mobile-lead-minute-pill" label="وقت ظهور الكبسولة"
                    options={[5, 10, 15, 20, 30, 0].map((m) => ({ id: m, label: m === 0 ? 'دائماً' : `${m} د` }))}
                    value={alwaysOn ? 0 : deviceSettings.liveAlertsLeadMinutes}
                    onChange={(m) =>
                      m === 0
                        ? onUpdateDeviceSettings({ liveAlertsAlwaysOn: !alwaysOn })
                        : onUpdateDeviceSettings({ liveAlertsLeadMinutes: m as LiveAlertsLeadMinutes, liveAlertsAlwaysOn: false })
                    }
                  />
                </div>

                {/* Charging Capsule Toggle */}
                <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-[#ffffff] px-4 py-3">
                  <div className="min-w-0">
                    <div id="live-alerts-charging-label" className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <BatteryCharging strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
                      <span>إظهار كبسولة الشحن المباشرة</span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      تعرض نسبة البطارية والوقت المتبقي للحد المحدد في شريط الحالة عند توصيل الشاحن
                    </div>
                  </div>
                  <GlassSwitch
                    ariaLabelledBy="live-alerts-charging-label"
                    checked={showChargingPill}
                    onChange={(checked) => onUpdateDeviceSettings({ liveAlertsShowCharging: checked })}
                    className="shrink-0"
                  />
                </div>
              </div>
            </m.div>
          )}
        </AnimatePresence>

        <PersistentCountdownToggleCard
          persistentEnabled={persistentEnabled}
          onUpdateDeviceSettings={onUpdateDeviceSettings}
        />
      </section>

    </>
  );
};
