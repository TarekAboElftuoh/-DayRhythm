import React from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Maximize2,
  Sparkles,
  Volume2,
  type LucideIcon,
} from 'lucide-react';
import {
  type AndroidPermissionsStatus,
  openBatteryOptimizationSettings,
  openDndSettings,
  openExactAlarmSettings,
  openFullScreenIntentSettings,
  openLiveAlertSettings,
  requestEssentialAndroidPermissions,
} from '../services/androidPermissions';

export interface AndroidPermissionItem {
  id: string;
  title: string;
  desc: string;
  granted: boolean;
  icon: LucideIcon;
  action: () => void;
  actionLabel: string;
}

export function buildAndroidPermissionItems(
  status: AndroidPermissionsStatus
): AndroidPermissionItem[] {
  return [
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
}

export const AndroidPermissionRows: React.FC<{
  items: AndroidPermissionItem[];
}> = ({ items }) => (
  <div className="space-y-2">
    {items.map((item) => {
      const Icon = item.icon;
      return (
        <div
          key={item.id}
          className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 overflow-hidden transition-colors ${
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
                <span className="text-xs font-semibold text-ink">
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
              className="dr-press dr-press--chip min-h-11 px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 text-xs font-medium cursor-pointer shrink-0 flex items-center gap-1 max-w-full"
            >
              <span>{item.actionLabel}</span>
              <ExternalLink strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      );
    })}
  </div>
);
