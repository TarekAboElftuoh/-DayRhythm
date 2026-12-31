import React from 'react';
import { m } from 'framer-motion';
import { LayoutDashboard, Smartphone, Monitor, MessageSquare } from 'lucide-react';
import { ActiveTab, AppLanguage, QuietModeType } from '../types/dayrhythm';
import { t } from '../engines/i18n';
import { TopBarActions } from './TopBarActions';
import type { UpdateCheckResult } from '../services/updateCheckService';
import { SyncPulseDot } from './ui/SyncPulseDot';
import { resolveNavPlatform } from '../services/platform';
import { WindowControls, postWindowMessage, supportsBorderlessWindow } from './WindowControls';
import { TopBarDesktopNav } from './TopBarDesktopNav';
import { SCRUB_SPRING } from './ui/scrub/tokens';
import { haptic } from '../services/hapticBridge';

const NO_DRAG = 'button, a, input, [role="button"]';

interface TopBarProps {
  activeTab: ActiveTab;
  isMobileKeyboardOpen: boolean;
  onSelectTab: (tab: ActiveTab) => void;
  language: AppLanguage;
  quietMode: QuietModeType;
  onSetQuietMode: (mode: QuietModeType, durationMinutes: number) => void;
  onOpenSettings: () => void;
  brandLogoSrc?: string | null;
  availableUpdate?: UpdateCheckResult | null;
  sunMode?: boolean;
  onToggleSunMode?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  isMobileKeyboardOpen,
  onSelectTab,
  language,
  quietMode,
  onSetQuietMode,
  onOpenSettings,
  brandLogoSrc,
  availableUpdate = null,
  sunMode = false,
  onToggleSunMode,
}) => {
  const isMobileEnv = resolveNavPlatform() === 'mobile';
  const navLabel = language === 'ar' ? 'التنقل الرئيسي' : 'Main navigation';
  const hasBorderlessWindow = supportsBorderlessWindow();
  const onDragDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || !(e.target instanceof Element) || e.target.closest(NO_DRAG)) return;
    postWindowMessage('window-start-drag');
  };
  const onDragDouble = (e: React.MouseEvent) => {
    if (!(e.target instanceof Element) || e.target.closest(NO_DRAG)) return;
    postWindowMessage('window-toggle-maximize');
  };

  // Platform-aware navigation: centre slot is intentionally Today/Dashboard; zero cross-platform clutter
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    mobileLabel: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { id: 'assistant', label: t(language, 'navAssistant'), mobileLabel: t(language, 'navAssistant'), Icon: MessageSquare },
    { id: 'dashboard', label: t(language, 'navDashboard'), mobileLabel: language === 'ar' ? 'اليوم' : 'Today', Icon: LayoutDashboard },
    isMobileEnv
      ? { id: 'mobile', label: language === 'ar' ? 'الهاتف' : 'Phone', mobileLabel: language === 'ar' ? 'الهاتف' : 'Phone', Icon: Smartphone }
      : { id: 'overlay', label: language === 'ar' ? 'وضع الكمبيوتر' : 'Desktop', mobileLabel: language === 'ar' ? 'ويندوز' : 'Desktop', Icon: Monitor },
  ];

  const brandLockup = (
    <div
      className={hasBorderlessWindow ? 'flex items-center gap-1 ps-2 sm:ps-4 min-w-0' : 'flex items-center gap-1 min-w-0'}
      dir={hasBorderlessWindow ? 'ltr' : undefined}
    >
      <button
        type="button"
        onClick={() => onSelectTab('dashboard')}
        aria-label={t(language, 'brand')}
        dir={language === 'ar' ? 'rtl' : 'ltr'}
        className={
          hasBorderlessWindow
            ? 'text-sm font-semibold text-ink hover:text-[var(--dr-aqua)] dr-press cursor-pointer min-h-11 min-w-11 inline-flex items-center justify-center gap-2'
            : 'text-sm sm:text-base font-bold text-ink hover:text-[var(--dr-aqua)] dr-press cursor-pointer min-h-11 min-w-11 flex items-center gap-2'
        }
      >
        {brandLogoSrc && (
          <img
            src={brandLogoSrc}
            alt={language === 'ar' ? 'شعار إيقاع اليوم' : 'DayRhythm logo'}
            referrerPolicy="no-referrer"
            className={hasBorderlessWindow ? 'w-6 h-6 rounded-[6px] object-cover ring-1 ring-hairline shrink-0' : 'w-7 h-7 rounded-xl object-cover ring-1 ring-hairline shrink-0'}
          />
        )}
        {hasBorderlessWindow && !brandLogoSrc && <LayoutDashboard aria-hidden="true" className="size-5 min-[520px]:hidden" />}
        <span className={`truncate lg:hidden ${hasBorderlessWindow ? 'max-[520px]:hidden' : ''}`}>
          {language === 'ar' ? 'إيقاع اليوم' : <bdi dir="ltr">DayRhythm</bdi>}
        </span>
        <span className="hidden lg:inline truncate">
          {language === 'ar' ? <>إيقاع اليوم · <bdi dir="ltr">DayRhythm</bdi></> : <bdi dir="ltr">DayRhythm</bdi>}
        </span>
      </button>
      <SyncPulseDot sunMode={sunMode} />
    </div>
  );

  const desktopNav = (
    <TopBarDesktopNav
      label={navLabel}
      items={navItems}
      activeTab={activeTab}
      onSelectTab={onSelectTab}
      borderless={hasBorderlessWindow}
      sunMode={sunMode}
    />
  );

  const actions = (
    <TopBarActions
      language={language}
      quietMode={quietMode}
      onSetQuietMode={onSetQuietMode}
      onOpenSettings={onOpenSettings}
      hasUpdate={Boolean(availableUpdate?.hasUpdate)}
      sunMode={sunMode}
      onToggleSunMode={onToggleSunMode}
      borderless={hasBorderlessWindow}
    />
  );

  return (
    <>
      {hasBorderlessWindow ? (
        <header
          onMouseDown={onDragDown}
          onDoubleClick={onDragDouble}
          dir="ltr"
          className="relative z-40 shrink-0 h-12 w-full border-b glass-bar grid grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[1fr_auto_1fr] items-stretch select-none cursor-default"
        >
          {brandLockup}
          <div className="hidden md:flex items-center justify-center px-2">{desktopNav}</div>
          <div className="flex items-stretch justify-end">
            <div className="flex items-center me-2">{actions}</div>
            <WindowControls sunMode={sunMode} />
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-40 isolate flex items-stretch border-b glass-elevated glass-bar pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex flex-1 min-w-0 max-w-[1380px] items-center justify-between gap-2 lg:gap-6 px-[28px] md:px-5 h-[60px]">
            {brandLockup}
            {desktopNav}
            {actions}
          </div>
        </header>
      )}

      {/* Mobile Bottom Thumb-Zone Navigation (hidden while soft keyboard is open) */}
      <m.nav
        // Fixed nav: without both props a page scroll throws the pill off screen and springs it back (Motion 15 needs the pair).
        layoutRoot
        layoutScroll
        aria-label={navLabel}
        inert={isMobileKeyboardOpen}
        className={`md:hidden fixed bottom-0 inset-x-0 z-40 isolate border-t glass-elevated glass-bar glass-bar--bottom px-[28px] pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] transition-[translate] duration-200 ease-out motion-reduce:transition-none ${
          isMobileKeyboardOpen ? 'translate-y-full pointer-events-none' : 'translate-y-0'
        }`}
      >
        <div className="grid grid-cols-3 gap-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { if (!active) haptic('tick'); onSelectTab(item.id); }}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[48px] px-2 py-1 rounded-xl flex flex-col items-center justify-center gap-1 dr-press cursor-pointer select-none ${
                  active ? 'text-[var(--dr-aqua)] font-semibold' : 'text-[var(--text-muted)] font-semibold hover:text-zinc-200'
                }`}
              >
                {active && (
                  <m.div
                    layoutId="topbar-mobile-active-pill"
                    transition={SCRUB_SPRING}
                    className="absolute inset-0 rounded-xl glass-pill-active"
                  />
                )}
                <Icon strokeWidth={active ? 2.25 : 1.75} className="relative z-10 w-5 h-5 shrink-0" />
                <span className="relative z-10 text-[13px] leading-4 truncate max-w-full">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </m.nav>
    </>
  );
};
