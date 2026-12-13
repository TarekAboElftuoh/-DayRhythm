import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import {
  Columns2,
  EyeOff,
  LayoutDashboard,
  PictureInPicture2,
  Rows2,
} from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { FluentEmoji } from '../FluentEmoji';
import { CapsuleQuickActions, type CapsuleQuickActionsProps } from './CapsuleQuickActions';
import { resolveDigitalClock, type CapsulePrefs, type CapsuleTrackInfo } from './types';

export { CapsuleQuickActions, type CapsuleQuickActionsProps };

export const CapsuleShapeControls: React.FC<{
  prefs: CapsulePrefs;
  onUpdatePrefs: (patch: Partial<CapsulePrefs>) => void;
}> = ({ prefs, onUpdatePrefs }) => (
  <div className="space-y-3 border-b border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] pb-3">
    <div className="space-y-2">
      <div className="px-1 text-xs font-semibold text-[var(--text-muted)]">اتجاه الكبسولة</div>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 [html.theme-sun_&]:bg-[var(--sun-hover)] border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] p-1">
        <GlassButton
          variant={prefs.orientation === 'horizontal' ? 'pill-active' : 'pill'} size="sm"
          onClick={() => onUpdatePrefs({ orientation: 'horizontal' })}
          className="font-semibold"
        >
          <Columns2 strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>أفقي</span>
        </GlassButton>
        <GlassButton
          variant={prefs.orientation === 'vertical' ? 'pill-active' : 'pill'} size="sm"
          onClick={() => onUpdatePrefs({ orientation: 'vertical' })}
          className="font-semibold"
        >
          <Rows2 strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>رأسي</span>
        </GlassButton>
      </div>
    </div>

    <div className="space-y-2">
      <div className="px-1 text-xs font-semibold text-[var(--text-muted)]">حجم الكبسولة</div>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/40 [html.theme-sun_&]:bg-[var(--sun-hover)] border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] p-1">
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
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="glass-elevated max-h-[30dvh] w-64 overflow-y-auto rounded-2xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] p-3 text-xs text-[var(--text-primary)] space-y-3"
      >
        <CapsuleQuickActions
          quickDoneFlash={quickDoneFlash}
          onFlashQuickDone={onFlashQuickDone}
          onQuickLogWater={onQuickLogWater}
          nextMedicationQuick={nextMedicationQuick}
          onQuickTakeMedication={onQuickTakeMedication}
        />

        <CapsuleShapeControls prefs={prefs} onUpdatePrefs={onUpdatePrefs} />

        {upcomingQueue.length > 0 && (
          <div className="border-b border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] pb-3 space-y-2">
            <div className="px-1 text-xs font-semibold text-[var(--text-muted)]">القادم خلال اليوم</div>
            {upcomingQueue.slice(0, 4).map((item, idx) => (
              <div
                key={`${item.title}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black/40 [html.theme-sun_&]:bg-[var(--sun-hover)] px-3 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FluentEmoji emoji={item.emoji} size={16} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">{item.title}</div>
                    {item.clockLabel && (
                      <bdi className="block text-xs text-[var(--text-muted)] font-mono-tabular">
                        {item.clockLabel}
                      </bdi>
                    )}
                  </div>
                </div>
                <bdi
                  dir="ltr"
                  className={`font-mono-tabular text-xs font-semibold shrink-0 ${
                    item.isUrgent
                      ? 'text-[#FF6B6B] [html.theme-sun_&]:text-rose-700'
                      : item.isNow
                        ? 'text-[var(--dr-success)] [html.theme-sun_&]:text-emerald-700'
                        : item.emoji === '💧'
                          ? 'text-sky-300 [html.theme-sun_&]:text-sky-700'
                          : 'text-[var(--dr-aqua)]'
                  }`}
                >
                  {resolveDigitalClock(item.targetEpochMs, item.countdownText, nowTickMs)}
                </bdi>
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
              <PictureInPicture2 strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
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
            <LayoutDashboard strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>فتح لوحة التحكم</span>
          </GlassButton>
          <GlassButton
            variant="ghost" size="sm"
            onClick={onHideCapsule}
            className="w-full !justify-start text-start"
          >
            <EyeOff strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>إخفاء الكبسولة</span>
          </GlassButton>
        </div>
      </m.div>
    )}
  </AnimatePresence>
);
