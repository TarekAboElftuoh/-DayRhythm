import React from 'react';
import { m } from 'framer-motion';
import { LayoutDashboard, Smartphone, Monitor, MessageSquare } from 'lucide-react';
import { ActiveTab, AppLanguage, QuietModeType } from '../types/dayrhythm';
import { t } from '../engines/i18n';
import { TopBarActions } from './TopBarActions';
import type { UpdateCheckResult } from '../services/updateCheckService';
import { TopBarUpdateBanner } from './TopBarUpdateBanner';
import { MotionMaxScope } from './ui/MotionMaxScope';
import { SyncPulseDot } from './ui/SyncPulseDot';
import { resolveNavPlatform } from '../services/platform';
import { useMobileKeyboardOpen } from '../hooks/useMobileKeyboardOpen';
import { WindowControls, postWindowMessage, supportsBorderlessWindow } from './WindowControls';

const NO_DRAG = 'button, a, input, [role="button"]';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  language: AppLanguage;
  quietMode: QuietModeType;
  onSetQuietMode: (mode: QuietModeType, durationMinutes: number) => void;
  onOpenSettings: () => void;
  brandLogoSrc?: string | null;
  availableUpdate?: UpdateCheckResult | null;
  onDismissUpdate?: () => void;
  sunMode?: boolean;
  onToggleSunMode?: () => void;
  syncPulseSeq?: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  language,
  quietMode,
  onSetQuietMode,
  onOpenSettings,
  brandLogoSrc,
  availableUpdate = null,
  onDismissUpdate,
  sunMode = false,
  onToggleSunMode,
  syncPulseSeq = 0,
}) => {
  const isMobileEnv = resolveNavPlatform() === 'mobile';
  const hasBorderlessWindow = supportsBorderlessWindow();
  const onDragDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || !(e.target instanceof Element) || e.target.closest(NO_DRAG)) return;
    postWindowMessage('window-start-drag');
  };
  const onDragDouble = (e: React.MouseEvent) => {
    if (!(e.target instanceof Element) || e.target.closest(NO_DRAG)) return;
    postWindowMessage('window-toggle-maximize');
  };
  const isMobileKeyboardOpen = useMobileKeyboardOpen();

  // Platform-aware navigation: zero cross-platform clutter, zero technical architecture tab
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    mobileLabel: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = isMobileEnv
    ? [
        {
          id: 'dashboard',
          label: t(language, 'navDashboard'),
          mobileLabel: language === 'ar' ? 'اليوم' : 'Today',
          Icon: LayoutDashboard,
        },
        {
          id: 'assistant',
          label: t(language, 'navAssistant'),
          mobileLabel: 'Gemini',
          Icon: MessageSquare,
        },
        {
          id: 'mobile',
          label: language === 'ar' ? 'الهاتف' : 'Phone',
          mobileLabel: language === 'ar' ? 'الهاتف' : 'Phone',
          Icon: Smartphone,
        },
      ]
    : [
        {
          id: 'dashboard',
          label: t(language, 'navDashboard'),
          mobileLabel: language === 'ar' ? 'اليوم' : 'Today',
          Icon: LayoutDashboard,
        },
        {
          id: 'assistant',
          label: t(language, 'navAssistant'),
          mobileLabel: 'Gemini',
          Icon: MessageSquare,
        },
        {
          id: 'overlay',
          label: language === 'ar' ? 'وضع الكمبيوتر' : 'Desktop',
          mobileLabel: language === 'ar' ? 'ويندوز' : 'Desktop',
          Icon: Monitor,
        },
      ];

  return (
    <MotionMaxScope>
      <header
        onMouseDown={hasBorderlessWindow ? onDragDown : undefined}
        onDoubleClick={hasBorderlessWindow ? onDragDouble : undefined}
        className="sticky top-0 z-40 isolate flex items-stretch border-b glass-elevated glass-bar pt-[env(safe-area-inset-top)]"
      >
        <div className="mx-auto flex flex-1 min-w-0 max-w-[1380px] items-center justify-between gap-3 sm:gap-6 px-4 sm:px-6 h-[60px]">
          {/* Zone 1: Brand Lockup */}
          <div className="flex items-center gap-2 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => onSelectTab('dashboard')}
              className="text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-[var(--dr-aqua)] transition-colors cursor-pointer min-h-[44px] sm:min-h-[40px] flex items-center gap-2"
            >
              {brandLogoSrc && (
                <img
                  src={brandLogoSrc}
                  alt="شعار إيقاع اليوم"
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-xl object-cover ring-1 ring-white/10 shrink-0"
                />
              )}
              <span className="sm:hidden">
                {language === 'ar' ? 'إيقاع اليوم' : 'DayRhythm'}
              </span>
              <span className="hidden sm:inline">{t(language, 'brand')}</span>
            </button>
            <SyncPulseDot pulseSeq={syncPulseSeq} sunMode={sunMode} />
          </div>

          {/* Zone 2: Clean Single-Line Navigation (Desktop) with Motion Layout Pill */}
          <nav
            className="hidden md:flex items-center gap-1 p-1 rounded-2xl border border-[var(--border-subtle)] bg-white/[0.02] text-sm font-medium"
            aria-label="Desktop navigation"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative min-h-[38px] px-4 py-1.5 rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer select-none ${
                    active
                      ? 'text-[var(--dr-aqua)] font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {active && (
                    <m.div
                      layoutId="topbar-desktop-active-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl glass-pill-active"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Action & Compact Utilities */}
          <TopBarActions
            language={language}
            quietMode={quietMode}
            onSetQuietMode={onSetQuietMode}
            onOpenSettings={onOpenSettings}
            hasUpdate={Boolean(availableUpdate?.hasUpdate)}
            sunMode={sunMode}
            onToggleSunMode={onToggleSunMode}
          />
        </div>
        {hasBorderlessWindow && <WindowControls sunMode={sunMode} />}
      </header>

      {availableUpdate?.hasUpdate && (
        <TopBarUpdateBanner
          language={language}
          availableUpdate={availableUpdate}
          isMobileEnv={isMobileEnv}
          onDismissUpdate={onDismissUpdate}
        />
      )}

      {/* Mobile Bottom Thumb-Zone Navigation (hidden while soft keyboard is open) */}
      {!isMobileKeyboardOpen && (
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 isolate border-t glass-elevated glass-bar px-3 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-3 gap-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[48px] px-2 py-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors active:scale-[0.97] cursor-pointer select-none ${
                  active ? 'text-[var(--dr-aqua)] font-bold' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {active && (
                  <m.div
                    layoutId="topbar-mobile-active-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl glass-pill-active"
                  />
                )}
                <Icon strokeWidth={active ? 2.25 : 1.75} className="relative z-10 w-5 h-5 shrink-0" />
                <span className="relative z-10 text-xs leading-none truncate max-w-full">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
      )}
    </MotionMaxScope>
  );
};
