import React from 'react';
import { m } from 'framer-motion';
import type { ActiveTab } from '../types/dayrhythm';

export interface DesktopNavItem {
  id: ActiveTab;
  label: string;
  mobileLabel: string;
}

interface TopBarDesktopNavProps {
  label: string;
  items: DesktopNavItem[];
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  borderless?: boolean;
  sunMode?: boolean;
}

export const TopBarDesktopNav: React.FC<TopBarDesktopNavProps> = ({
  items, label, activeTab, onSelectTab, borderless = false, sunMode = false,
}) => {
  const navCls = borderless
    ? 'hidden md:flex items-center gap-1 font-medium'
    : 'hidden md:flex items-center rounded-xl border border-hairline bg-well font-medium';
  const pillCls = borderless
    ? `absolute inset-0 rounded-lg ${sunMode ? 'bg-[var(--sun-accent-wash)]' : 'bg-[rgba(127,255,212,0.10)]'}`
    : 'dr-rim absolute inset-0.5 rounded-[10px] border border-[var(--dr-control-rim)] bg-[var(--dr-aqua)]/12';
  const idleCls = borderless
    ? sunMode ? 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-veil/4' : 'text-zinc-400 hover:text-zinc-100 hover:bg-ink/4'
    : 'text-zinc-400 hover:text-zinc-100';
  const activeCls = 'font-bold text-[var(--dr-ink-on-wash)]';
  const sizeCls = borderless ? 'px-2 lg:px-3 text-[13px] rounded-lg' : 'px-3 lg:px-5 py-2 text-[13px] rounded-xl';

  return (
    <nav className={navCls} dir="rtl" aria-label={label}>
      {items.map((item) => {
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            aria-current={active ? 'page' : undefined}
            className={`relative min-h-11 min-w-11 ${sizeCls} whitespace-nowrap shrink-0 dr-press cursor-pointer select-none ${active ? activeCls : idleCls}`}
          >
            {active && <m.div layoutId="topbar-desktop-active-pill" transition={{ type: 'spring', stiffness: 380, damping: 30 }} className={pillCls} />}
            <span className="relative z-10 lg:hidden">{item.mobileLabel}</span>
            <span className="relative z-10 hidden lg:inline">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
