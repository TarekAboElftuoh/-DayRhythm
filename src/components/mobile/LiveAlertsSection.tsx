import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import {
  BatteryCharging,
  ExternalLink,
  TriangleAlert,
  Clock,
  Smartphone,
} from 'lucide-react';
import { type LiveAlertsLeadMinutes } from '../../firebase';
import { openLiveAlertSettings } from '../../services/androidPermissions';
import type { MobilePreviewViewProps } from './types';

import { PersistentCountdownToggleCard } from './PersistentCountdownToggleCard';
import { GlassSelect } from '../ui/GlassSelect';
import { GlassSwitch } from '../ui/GlassSwitch';

const LEAD_MINUTE_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: '5', label: '5 د' },
  { id: '10', label: '10 د' },
  { id: '15', label: '15 د' },
  { id: '20', label: '20 د' },
  { id: '30', label: '30 د' },
  { id: '0', label: 'دائماً' },
];

function formatLeadMinutesAr(minutes: number): string {
  return minutes >= 3 && minutes <= 10 ? `${minutes} دقائق` : `${minutes} دقيقة`;
}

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
  const leadMinutesText = formatLeadMinutesAr(deviceSettings.liveAlertsLeadMinutes);

  return (
    <section className="glass-card rounded-2xl border border-hairline p-4 space-y-4 text-ink">
      <label
        htmlFor="live-alerts-switch"
        className="flex min-h-[44px] items-start justify-between gap-4 text-start cursor-pointer"
      >
        <div className="space-y-1 min-w-0">
          <h2 id="live-alerts-label" className="text-sm font-semibold text-ink flex items-center gap-2">
            <Smartphone strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
            <span>
              كبسولة شريط الحالة (<bdi dir="ltr">Live Alerts</bdi>)
            </span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            تظهر في شريط الحالة قبل الموعد بـ {leadMinutesText} أو طوال اليوم مع العدّاد وحالة الشحن
          </p>
        </div>
        <GlassSwitch
          id="live-alerts-switch"
          ariaLabelledBy="live-alerts-label"
          checked={deviceSettings.liveAlertsEnabled}
          onChange={(checked) => onUpdateDeviceSettings({ liveAlertsEnabled: checked })}
          className="shrink-0"
        />
      </label>

      {isAndroid && promotedGranted === false && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <TriangleAlert strokeWidth={1.75} className="w-4 h-4 text-amber-300 sun:text-amber-700 shrink-0 mt-1" aria-hidden="true" />
            <div className="text-xs text-ink leading-relaxed">
              <span className="font-semibold block text-amber-300 sun:text-amber-700">
                إذن النظام مطلوب لإظهار <bdi dir="ltr">Live Alerts</bdi>
              </span>
              فعّل «التنبيهات المباشرة» (<bdi dir="ltr">Promoted Notifications</bdi>) من إعدادات أندرويد
            </div>
          </div>
          <button
            type="button"
            onClick={openLiveAlertSettings}
            className="dr-press min-h-[44px] px-4 rounded-xl bg-amber-400 sun:bg-amber-700 text-on-accent text-xs font-semibold hover:bg-amber-300 sun:hover:bg-amber-800 cursor-pointer shrink-0 flex items-center gap-2"
          >
            <span>تفعيل من النظام</span>
            <ExternalLink strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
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
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-ink flex items-center gap-2">
                  <Clock strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
                  <span>تظهر قبل الموعد</span>
                </span>
                <GlassSelect
                  label="تظهر قبل الموعد"
                  value={String(alwaysOn ? 0 : deviceSettings.liveAlertsLeadMinutes)}
                  options={LEAD_MINUTE_OPTIONS}
                  onChange={(id) =>
                    id === '0'
                      ? onUpdateDeviceSettings({ liveAlertsAlwaysOn: true })
                      : onUpdateDeviceSettings({ liveAlertsLeadMinutes: Number(id) as LiveAlertsLeadMinutes, liveAlertsAlwaysOn: false })
                  }
                  className="min-w-28 font-mono-tabular"
                />
              </div>

              <label
                htmlFor="live-alerts-charging-switch"
                className="glass-card flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-hairline px-3 py-3 text-start cursor-pointer"
              >
                <div className="min-w-0">
                  <div id="live-alerts-charging-label" className="text-xs font-semibold text-ink flex items-center gap-2">
                    <BatteryCharging strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
                    <span>إظهار كبسولة الشحن المباشرة</span>
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                    تعرض نسبة البطارية والوقت المتبقي في شريط الحالة أثناء الشحن
                  </div>
                </div>
                <GlassSwitch
                  id="live-alerts-charging-switch"
                  ariaLabelledBy="live-alerts-charging-label"
                  checked={showChargingPill}
                  onChange={(checked) => onUpdateDeviceSettings({ liveAlertsShowCharging: checked })}
                  className="shrink-0"
                />
              </label>
            </div>
          </m.div>
        )}
      </AnimatePresence>

      <PersistentCountdownToggleCard
        persistentEnabled={persistentEnabled}
        onUpdateDeviceSettings={onUpdateDeviceSettings}
      />
    </section>
  );
};
