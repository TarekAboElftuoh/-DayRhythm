import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Bell,
  Clock,
  BatteryCharging,
  Maximize2,
  Volume2,
  MapPin,
  Settings,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import {
  type AndroidPermissionsStatus,
  getAndroidPermissionsStatus,
  isAndroidNative,
  openAppSystemSettings,
  openBatteryOptimizationSettings,
  openDndSettings,
  openExactAlarmSettings,
  openFullScreenIntentSettings,
  openLiveAlertSettings,
  requestEssentialAndroidPermissions,
} from '../services/androidPermissions';

export const AndroidPermissionsCard: React.FC = () => {
  const [status, setStatus] = useState<AndroidPermissionsStatus | null>(() =>
    getAndroidPermissionsStatus()
  );

  const refreshStatus = useCallback(() => {
    const s = getAndroidPermissionsStatus();
    if (s) setStatus(s);
  }, []);

  useEffect(() => {
    refreshStatus();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshStatus();
      }
    };

    window.addEventListener('dayrhythm:permissions-changed', refreshStatus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('dayrhythm:permissions-changed', refreshStatus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshStatus]);

  if (!isAndroidNative() || !status) {
    return null;
  }

  const items = [
    {
      id: 'exactAlarm',
      title: 'المنبه الدقيق',
      desc: 'رنين بالثانية دون تأخير من النظام',
      granted: status.exactAlarm,
      icon: Clock,
      action: openExactAlarmSettings,
      actionLabel: 'تفعيل المنبه',
    },
    {
      id: 'batteryOptimization',
      title: 'استثناء البطارية',
      desc: 'منع إيقاف الكبسولة في الخلفية',
      granted: status.batteryOptimization,
      icon: BatteryCharging,
      action: openBatteryOptimizationSettings,
      actionLabel: 'فتح الإعدادات',
    },
    {
      id: 'fullScreenIntent',
      title: 'الظهور فوق القفل',
      desc: 'فتح شاشة الرنين أثناء قفل الهاتف',
      granted: status.fullScreenIntent,
      icon: Maximize2,
      action: openFullScreenIntentSettings,
      actionLabel: 'تفعيل الظهور',
    },
    {
      id: 'dndPolicy',
      title: 'تجاوز وضع الصامت',
      desc: 'رنين الأذان والتنبيهات في الصامت',
      granted: status.dndPolicy,
      icon: Volume2,
      action: openDndSettings,
      actionLabel: 'عدم الإزعاج',
    },
    {
      id: 'promotedAlerts',
      title: 'الكبسولة المباشرة',
      desc: 'عرض العدّاد والشحن في شريط الحالة',
      granted: Boolean(status.promotedAlerts ?? status.notifications),
      icon: Sparkles,
      action: openLiveAlertSettings,
      actionLabel: 'تفعيل الكبسولة',
    },
    {
      id: 'notifications',
      title: 'الإشعارات',
      desc: 'إشعارات الكبسولة والأدوية والصلوات',
      granted: status.notifications,
      icon: Bell,
      action: requestEssentialAndroidPermissions,
      actionLabel: 'منح الإذن',
    },
    {
      id: 'location',
      title: 'الموقع الجغرافي',
      desc: 'حساب مواقيت الصلاة والقبلة بدقة',
      granted: status.location,
      icon: MapPin,
      action: requestEssentialAndroidPermissions,
      actionLabel: 'منح الموقع',
    },
  ];

  const grantedCount = items.filter((i) => i.granted).length;
  const allGranted = grantedCount === items.length;

  return (
    <section className="p-4 rounded-2xl border border-white/10 bg-black/40 space-y-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {allGranted ? (
            <ShieldCheck strokeWidth={1.75} className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <ShieldAlert strokeWidth={1.75} className="w-5 h-5 text-amber-400 shrink-0" />
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
              <span>صلاحيات أندرويد</span>
              <span
                className={`text-xs font-mono-tabular px-2 py-0.5 rounded-full border shrink-0 ${
                  allGranted
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                }`}
              >
                {grantedCount} / {items.length} مفعلة
              </span>
            </h3>
            <p className="text-xs text-zinc-400">
              صلاحيات النظام لعمل المنبه والكبسولة بدون انقطاع
            </p>
          </div>
        </div>

        {!allGranted && (
          <button
            type="button"
            onClick={requestEssentialAndroidPermissions}
            className="px-3 py-1.5 rounded-xl bg-[var(--dr-aqua)] text-black text-xs font-bold hover:bg-[var(--dr-aqua-strong)] cursor-pointer transition shrink-0"
          >
            طلب الأساسية
          </button>
        )}
      </div>

      <div className="space-y-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.id}
              className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 overflow-hidden transition ${
                item.granted
                  ? 'border-emerald-500/20 bg-emerald-950/10'
                  : 'border-amber-500/30 bg-amber-950/20'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <div
                  className={`p-2 rounded-xl mt-0.5 shrink-0 ${
                    item.granted
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : 'bg-amber-500/10 text-amber-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-white">
                      {item.title}
                    </span>
                    {item.granted ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-medium shrink-0">
                        <CheckCircle2 strokeWidth={1.75} className="w-3.5 h-3.5" />
                        مفعل
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-400 font-medium shrink-0">
                        <AlertTriangle strokeWidth={1.75} className="w-3.5 h-3.5" />
                        غير مفعل
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 leading-snug">
                    {item.desc}
                  </p>
                </div>
              </div>

              {!item.granted && (
                <button
                  type="button"
                  onClick={item.action}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 text-xs font-medium cursor-pointer transition shrink-0 flex items-center gap-1 max-w-full"
                >
                  <span>{item.actionLabel}</span>
                  <ExternalLink strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-zinc-400 min-w-0">
          لهواتف OnePlus وXiaomi: فعّل التشغيل التلقائي بالخلفية
        </span>
        <button
          type="button"
          onClick={openAppSystemSettings}
          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-white/15 bg-white/5 text-zinc-300 hover:text-white hover:bg-white/10 text-xs font-medium cursor-pointer transition shrink-0 flex items-center gap-1.5"
        >
          <Settings strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
          <span>إعدادات التطبيق</span>
        </button>
      </div>
    </section>
  );
};
