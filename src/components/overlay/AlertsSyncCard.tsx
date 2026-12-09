import React, { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { BellRing, Power, Volume2, VolumeX } from 'lucide-react';
import type { QuietModeType } from '../../types/dayrhythm';
import { QUIET_MODE_LABELS } from '../../engines/i18n';
import { GlassButton } from '../ui/GlassButton';
import { GlassSwitch } from '../ui/GlassSwitch';

interface AlertsSyncCardProps {
  isNativeWindowsExe: boolean;
  webviewBridge?: { postMessage?: (msg: string) => void };
  quietMode: QuietModeType;
  stealthAudioOnly: boolean;
  onToggleStealthAudioOnly: () => void;
  alarmRinging: boolean;
  onTriggerRing: () => void;
  onDismissTwoWay: () => void;
}

/** Alerts + cross-device synced stop. */
export const AlertsSyncCard: React.FC<AlertsSyncCardProps> = ({
  isNativeWindowsExe, webviewBridge, quietMode, stealthAudioOnly,
  onToggleStealthAudioOnly, alarmRinging, onTriggerRing, onDismissTwoWay,
}) => {
  const [winAutoLaunch, setWinAutoLaunch] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return (window as Window & { __drWinAutoLaunch?: boolean }).__drWinAutoLaunch ?? true;
  });

  useEffect(() => {
    if (!isNativeWindowsExe) return;
    const onWinPrefs = (ev: Event) => {
      const detail = (ev as CustomEvent<{ autoLaunch?: boolean }>).detail;
      if (typeof detail?.autoLaunch === 'boolean') setWinAutoLaunch(detail.autoLaunch);
    };
    window.addEventListener('dayrhythm:win-prefs', onWinPrefs);
    try {
      webviewBridge?.postMessage?.('get-win-prefs');
    } catch {
      // ignore
    }
    return () => window.removeEventListener('dayrhythm:win-prefs', onWinPrefs);
  }, [isNativeWindowsExe, webviewBridge]);

  const onToggleAutoLaunch = (next: boolean) => {
    setWinAutoLaunch(next);
    try {
      webviewBridge?.postMessage?.(JSON.stringify({ type: 'set-auto-launch', enabled: next }));
    } catch {
      // ignore
    }
  };

  return (
    <section className="glass-card rounded-2xl border p-4 space-y-4">
      <div>
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <BellRing strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
          <span>التنبيهات والإيقاف المتزامن</span>
        </h2>
        <p className="text-xs text-zinc-400 mt-0.5">
          عند إغلاق أو تأجيل أي تنبيه من الكمبيوتر أو الهاتف يتوقف تلقائياً على الجهاز الآخر فوراً (حتى على شبكتين مختلفتين)
        </p>
      </div>

      <div className="glass-card rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div id="stealth-audio-label" className="text-xs font-semibold text-white flex items-center gap-1.5">
            {stealthAudioOnly ? (
              <Volume2 strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
            ) : (
              <VolumeX strokeWidth={1.75} className="w-4 h-4 text-zinc-400" />
            )}
            <span>وضع الصوت فقط (بدون نافذة منبثقة)</span>
          </div>
          <div className="text-xs text-zinc-400 mt-0.5">مفيد أثناء الاجتماعات أو مشاركة الشاشة</div>
        </div>
        <GlassSwitch checked={stealthAudioOnly} onChange={onToggleStealthAudioOnly} ariaLabelledBy="stealth-audio-label" />
      </div>

      {isNativeWindowsExe && (
        <div className="glass-card rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div id="win-autolaunch-label" className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Power strokeWidth={1.75} className={`w-4 h-4 ${winAutoLaunch ? 'text-[var(--dr-aqua)]' : 'text-zinc-400'}`} />
              <span>التشغيل تلقائياً مع ويندوز</span>
            </div>
            <div className="text-xs text-zinc-400 mt-0.5">
              يبدأ مصغّراً في شريط النظام لتبقى الكبسولة والتنبيهات 24/7
            </div>
          </div>
          <GlassSwitch checked={winAutoLaunch} onChange={onToggleAutoLaunch} ariaLabelledBy="win-autolaunch-label" />
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 px-1">
        <span>وضع الاجتماع الحالي</span>
        <span className="font-semibold text-zinc-200">{QUIET_MODE_LABELS[quietMode].ar}</span>
      </div>

      <div className="pt-3 border-t border-white/[0.06] flex flex-wrap gap-2">
        <GlassButton size="md" onClick={onTriggerRing} className="flex-1 text-xs font-bold">
          اختبار التنبيه المتزامن
        </GlassButton>
        <AnimatePresence>
          {alarmRinging && (
            <m.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="flex flex-1"
            >
              <GlassButton variant="success" size="md" onClick={onDismissTwoWay} className="flex-1 text-xs font-bold">
                إيقاف على الجهازين الآن
              </GlassButton>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
};
