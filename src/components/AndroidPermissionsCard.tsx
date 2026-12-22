import React, { useEffect, useState, useCallback } from 'react';
import { GlassButton } from './ui/GlassButton';
import { Settings, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  type AndroidPermissionsStatus,
  getAndroidPermissionsStatus,
  isAndroidNative,
  openAppSystemSettings,
  requestEssentialAndroidPermissions,
} from '../services/androidPermissions';
import {
  AndroidPermissionRows,
  buildAndroidPermissionItems,
  type AndroidPermissionItem,
} from './AndroidPermissionRows';

export { AndroidPermissionRows, buildAndroidPermissionItems, type AndroidPermissionItem };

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

  const items = buildAndroidPermissionItems(status);
  const grantedCount = items.filter((i) => i.granted).length;
  const allGranted = grantedCount === items.length;

  return (
    <section className="p-4 rounded-2xl border border-hairline bg-[color-mix(in_srgb,var(--dr-well)_40%,var(--bg-canvas))] sun:bg-well/40 space-y-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {allGranted ? (
            <ShieldCheck strokeWidth={1.75} className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <ShieldAlert strokeWidth={1.75} className="w-5 h-5 text-amber-400 shrink-0" />
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-ink flex flex-wrap items-center gap-2">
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
          <GlassButton
            variant="primary"
            size="sm"
            onClick={requestEssentialAndroidPermissions}
            className="shrink-0"
          >
            طلب الأساسية
          </GlassButton>
        )}
      </div>

      <AndroidPermissionRows items={items} />

      <div className="pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-zinc-400 min-w-0">
          لهواتف OnePlus وXiaomi: فعّل التشغيل التلقائي بالخلفية
        </span>
        <button
          type="button"
          onClick={openAppSystemSettings}
          className="dr-press dr-press--chip min-h-11 px-3 py-1.5 rounded-xl border border-ink/15 bg-ink/5 text-zinc-300 hover:text-ink hover:bg-track text-xs font-medium cursor-pointer shrink-0 flex items-center gap-1.5"
        >
          <Settings strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
          <span>إعدادات التطبيق</span>
        </button>
      </div>
    </section>
  );
};
