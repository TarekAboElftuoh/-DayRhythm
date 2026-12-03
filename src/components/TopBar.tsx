import React, { useEffect, useState } from 'react';
import { m } from 'framer-motion';
import {
  Globe,
  LayoutDashboard,
  Smartphone,
  Monitor,
  MessageSquare,
  RefreshCw,
  Sun,
  Moon,
} from 'lucide-react';
import { ActiveTab, AppLanguage } from '../types/dayrhythm';
import { t } from '../engines/i18n';
import { PWAInstallButton } from './PWAInstallButton';
import type { UpdateCheckResult } from '../services/updateCheckService';
import { TopBarUpdateBanner } from './TopBarUpdateBanner';
import { Pressable } from './ui/Pressable';
import { MotionMaxScope } from './ui/MotionMaxScope';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenCatchUp: () => void;
  language: AppLanguage;
  onToggleLanguage: () => void;
  brandLogoSrc?: string | null;
  onCheckAppUpdates?: () => void;
  isCheckingUpdates?: boolean;
  availableUpdate?: UpdateCheckResult | null;
  onDismissUpdate?: () => void;
  sunMode?: boolean;
  onToggleSunMode?: () => void;
}

import { isMobileDevice } from '../services/platform';

function detectIsMobileEnvironment(): boolean {
  return isMobileDevice();
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenCatchUp,
  language,
  onToggleLanguage,
  brandLogoSrc,
  onCheckAppUpdates,
  isCheckingUpdates = false,
  availableUpdate = null,
  onDismissUpdate,
  sunMode = false,
  onToggleSunMode,
}) => {
  const [isMobileEnv, setIsMobileEnv] = useState<boolean>(detectIsMobileEnvironment);

  useEffect(() => {
    const onResize = () => setIsMobileEnv(detectIsMobileEnvironment());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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
      <header className="sticky top-0 z-40 border-b glass-elevated glass-bar pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-3 sm:gap-6 px-4 sm:px-6 h-[60px]">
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
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton language={language} />

            {onCheckAppUpdates && (
              <button
                type="button"
                onClick={onCheckAppUpdates}
                disabled={isCheckingUpdates}
                className="relative min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] sm:w-10 sm:h-10 rounded-xl text-zinc-400 hover:text-[var(--dr-aqua)] hover:bg-white/[0.05] flex items-center justify-center transition-[transform,color,background-color] active:scale-95 cursor-pointer shrink-0 disabled:opacity-60"
                title={
                  availableUpdate?.hasUpdate
                    ? language === 'ar'
                      ? `يتوفر إصدار جديد ${availableUpdate.latestVersion}`
                      : `New version ${availableUpdate.latestVersion} available`
                    : language === 'ar'
                      ? 'فحص التحديثات الآن'
                      : 'Check for updates'
                }
                aria-label={language === 'ar' ? 'فحص التحديثات' : 'Check for updates'}
              >
                <RefreshCw strokeWidth={1.75}
                  className={`w-4 h-4 ${isCheckingUpdates ? 'animate-spin text-[var(--dr-aqua)]' : ''}`}
                />
                {availableUpdate?.hasUpdate && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2 end-2 w-2 h-2 rounded-full bg-[var(--dr-aqua)] ring-2 ring-[var(--bg-surface)]"
                  />
                )}
              </button>
            )}

            {onToggleSunMode && (
              <button
                type="button"
                onClick={onToggleSunMode}
                className="min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] sm:w-10 sm:h-10 rounded-xl text-zinc-400 hover:text-[var(--dr-aqua)] hover:bg-white/[0.05] flex items-center justify-center transition-[transform,color,background-color] active:scale-95 cursor-pointer shrink-0"
                title={sunMode ? 'الرجوع للوضع الليلي' : 'الوضع النهاري (للقراءة في النور)'}
                aria-label={sunMode ? 'الوضع الليلي' : 'الوضع النهاري'}
                aria-pressed={sunMode}
              >
                {sunMode ? <Moon strokeWidth={1.75} className="w-4 h-4" /> : <Sun strokeWidth={1.75} className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleLanguage}
              className="min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] text-zinc-200 hover:border-white/20 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-[transform,color,background-color,border-color] active:scale-95"
              title="عربي ↔ English"
            >
              <Globe strokeWidth={1.75} className="w-4 h-4 text-zinc-400 shrink-0" />
              <span className="sm:hidden">{language === 'ar' ? 'EN' : 'ع'}</span>
              <span className="hidden sm:inline">{t(language, 'langSwitchLabel')}</span>
            </button>

            <Pressable
              type="button"
              onClick={onOpenCatchUp}
              className="min-h-[44px] sm:min-h-[40px] px-3.5 sm:px-4 py-1.5 text-xs font-bold rounded-xl bg-[var(--dr-aqua)] text-black hover:bg-[var(--dr-aqua-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="sm:hidden">{language === 'ar' ? 'تدارك' : 'Catch-Up'}</span>
              <span className="hidden sm:inline">{t(language, 'ctaCatchUp').replace(/⚡\s*/g, '')}</span>
            </Pressable>
          </div>
        </div>
      </header>

      {availableUpdate?.hasUpdate && (
        <TopBarUpdateBanner
          language={language}
          availableUpdate={availableUpdate}
          isMobileEnv={isMobileEnv}
          onDismissUpdate={onDismissUpdate}
        />
      )}

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t glass-elevated glass-bar px-3 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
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
    </MotionMaxScope>
  );
};
