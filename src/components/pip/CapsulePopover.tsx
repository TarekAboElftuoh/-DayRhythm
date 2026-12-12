import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import {
  Check,
  Columns2,
  Droplets,
  EyeOff,
  LayoutDashboard,
  PictureInPicture2,
  Pill,
  Rows2,
} from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { FluentEmoji } from '../FluentEmoji';
import { resolveDigitalClock, type CapsulePrefs, type CapsuleTrackInfo } from './types';

export const CapsuleShapeControls: React.FC<{
  prefs: CapsulePrefs;
  onUpdatePrefs: (patch: Partial<CapsulePrefs>) => void;
}> = ({ prefs, onUpdatePrefs }) => (
  <div className="space-y-2.5 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] pb-2.5">
    <div className="space-y-1.5">
      <div className="px-0.5 text-xs font-semibold text-[var(--text-muted)]">اتجاه الكبسولة</div>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 [html.theme-sun_&]:bg-[var(--sun-hover)] border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] p-1">
        <GlassButton
          variant={prefs.orientation === 'horizontal' ? 'pill-active' : 'pill'} size="sm"
          onClick={() => onUpdatePrefs({ orientation: 'horizontal' })}
          className="font-semibold"
        >
          <Columns2 strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
          <span>عرضي</span>
        </GlassButton>
        <GlassButton
          variant={prefs.orientation === 'vertical' ? 'pill-active' : 'pill'} size="sm"
          onClick={() => onUpdatePrefs({ orientation: 'vertical' })}
          className="font-semibold"
        >
          <Rows2 strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
          <span>طولي</span>
        </GlassButton>
      </div>
    </div>

    <div className="space-y-1.5">
      <div className="px-0.5 text-xs font-semibold text-[var(--text-muted)]">حجم الكبسولة</div>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/40 [html.theme-sun_&]:bg-[var(--sun-hover)] border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] p-1">
        {(
          [
            { id: 'sm', label: 'صغير' },
            { id: 'md', label: 'متوسط' },
            { id: 'lg', label: 'كبير' },
          ] as const
        ).map((opt) => (
          <GlassButton
            key={opt.id}
            variant={prefs.size === opt.id ? 'pill-active' : 'pill'} size="sm"
            onClick={() => onUpdatePrefs({ size: opt.id })}
            className="font-semibold"
          >
            {opt.label}
          </GlassButton>
        ))}
      </div>
    </div>
  </div>
);

export const CapsulePopover: React.FC<{
  isOpen: boolean;
  prefs: CapsulePrefs;
  onUpdatePrefs: (patch: Partial<CapsulePrefs>) => void;
  quickDoneFlash: string | null;
  onFlashQuickDone: (msg: string) => void;
  onQuickLogWater?: () => void;
  nextMedicationQuick?: { id: string; name: string; doseTime24?: string; timeLabel?: string } | null;
  onQuickTakeMedication?: (id: string, doseTime24?: string) => void;
  upcomingQueue: CapsuleTrackInfo[];
  nowTickMs: number;
  supportsDesktopPopout: boolean;
  onOpenPopout: () => void;
  onOpenDashboard: () => void;
  onHideCapsule: () => void;
  onCloseMenu: () => void;
}> = ({
  prefs,
  onUpdatePrefs,
  quickDoneFlash,
  onFlashQuickDone,
  onQuickLogWater,
  nextMedicationQuick,
  onQuickTakeMedication,
  upcomingQueue,
  nowTickMs,
  supportsDesktopPopout,
  onOpenPopout,
  onOpenDashboard,
  onHideCapsule,
  onCloseMenu,
  isOpen,
}) => (
  <AnimatePresence>
    {isOpen && (
      <m.div
        key="capsule-popover"
        initial={{ opacity: 0, scale: 0.96, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 6 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="glass-elevated max-h-[30dvh] w-64 overflow-y-auto rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] p-3 text-xs text-[var(--text-primary)] space-y-2.5"
      >
    {(onQuickLogWater || (nextMedicationQuick && onQuickTakeMedication)) && (
      <div className="space-y-1.5 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] pb-2.5">
        <div className="px-0.5 text-xs font-semibold text-[var(--text-muted)]">تسجيل سريع</div>
        {quickDoneFlash && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
            <Check strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
            <span>{quickDoneFlash}</span>
          </div>
        )}
        <div className="space-y-1.5">
          {onQuickLogWater && (
            <GlassButton
              variant="default" size="sm"
              onClick={() => {
                onQuickLogWater();
                onFlashQuickDone('تم تسجيل كوب ماء ✓');
              }}
              className="w-full !justify-between text-start"
            >
              <span className="flex items-center gap-1.5">
                <Droplets strokeWidth={1.75} className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span>سجّل كوب ماء</span>
              </span>
              <span className="font-digits text-xs text-sky-300">+1</span>
            </GlassButton>
          )}
          {nextMedicationQuick && onQuickTakeMedication && (
            <GlassButton
              variant="default" size="sm"
              onClick={() => {
                onQuickTakeMedication(nextMedicationQuick.id, nextMedicationQuick.doseTime24);
                onFlashQuickDone(`تم تسجيل ${nextMedicationQuick.name} ✓`);
              }}
              className="w-full min-w-0 !justify-between text-start"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Pill strokeWidth={1.75} className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                <span className="truncate">أخذت {nextMedicationQuick.name}</span>
              </span>
              {nextMedicationQuick.timeLabel && (
                <span className="font-digits text-xs text-rose-300 shrink-0">
                  {nextMedicationQuick.timeLabel}
                </span>
              )}
            </GlassButton>
          )}
        </div>
      </div>
    )}

    <CapsuleShapeControls prefs={prefs} onUpdatePrefs={onUpdatePrefs} />

    {upcomingQueue.length > 0 && (
      <div className="border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] pb-2.5 space-y-1.5">
        <div className="px-0.5 text-xs font-semibold text-[var(--text-muted)]">القادم خلال اليوم</div>
        {upcomingQueue.slice(0, 4).map((item, idx) => (
          <div
            key={`${item.title}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black/40 [html.theme-sun_&]:bg-[var(--sun-hover)] px-2.5 py-1.5"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <FluentEmoji emoji={item.emoji} size={15} className="shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--text-primary)] truncate">{item.title}</div>
                {item.clockLabel && (
                  <div className="text-xs text-[var(--text-muted)] font-digits">{item.clockLabel}</div>
                )}
              </div>
            </div>
            <span
              dir="ltr"
              className={`font-digits text-xs font-bold shrink-0 ${
                item.isUrgent
                  ? 'text-[#FF6B6B]'
                  : item.isNow
                    ? 'text-[var(--dr-success)]'
                    : item.emoji === '💧'
                      ? 'text-sky-300'
                      : 'text-[var(--dr-aqua)]'
              }`}
            >
              {resolveDigitalClock(item.targetEpochMs, item.countdownText, nowTickMs)}
            </span>
          </div>
        ))}
      </div>
    )}

    <div className="space-y-1">
      {supportsDesktopPopout && (
        <GlassButton
          variant="primary" size="sm"
          onClick={onOpenPopout}
          className="w-full !justify-start text-start"
        >
          <PictureInPicture2 strokeWidth={1.75} className="w-3.5 h-3.5" />
          <span>فصلها خارج المتصفح</span>
        </GlassButton>
      )}
      <GlassButton
        variant="default" size="sm"
        onClick={() => {
          onOpenDashboard();
          onCloseMenu();
        }}
        className="w-full !justify-start text-start"
      >
        <LayoutDashboard strokeWidth={1.75} className="w-3.5 h-3.5" />
        <span>فتح لوحة التحكم</span>
      </GlassButton>
      <GlassButton
        variant="ghost" size="sm"
        onClick={onHideCapsule}
        className="w-full !justify-start text-start"
      >
        <EyeOff strokeWidth={1.75} className="w-3.5 h-3.5" />
        <span>إخفاء الكبسولة</span>
      </GlassButton>
    </div>
      </m.div>
    )}
  </AnimatePresence>
);
