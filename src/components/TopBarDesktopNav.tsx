import React from 'react';
import { m } from 'framer-motion';
import type { ActiveTab } from '../types/dayrhythm';

export interface DesktopNavItem {
  id: ActiveTab;
  label: string;
}

interface TopBarDesktopNavProps {
  items: DesktopNavItem[];
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  borderless?: boolean;
  sunMode?: boolean;
}

export const TopBarDesktopNav: React.FC<TopBarDesktopNavProps> = ({
  items, activeTab, onSelectTab, borderless = false, sunMode = false,
}) => {
  const navCls = borderless
    ? 'hidden md:flex items-center gap-0.5 font-medium'
    : 'hidden md:flex items-center gap-1 p-1 rounded-2xl border border-[var(--border-subtle)] bg-white/[0.02] text-sm font-medium';
  const pillCls = borderless
    ? `absolute inset-0 rounded-lg ${sunMode ? 'bg-[rgba(10,122,97,0.10)]' : 'bg-[rgba(127,255,212,0.10)]'}`
    : 'absolute inset-0 rounded-xl glass-pill-active';
  const idleCls = borderless
    ? sunMode ? 'text-[#4b4b55] hover:text-[#18181b] hover:bg-[rgba(0,0,0,0.04)]' : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
    : 'text-zinc-400 hover:text-zinc-100';
  const activeCls = borderless
    ? sunMode ? 'text-[#0a7a61] font-semibold' : 'text-[var(--dr-aqua)] font-semibold'
    : 'text-[var(--dr-aqua)] font-semibold';
  const sizeCls = borderless ? 'h-8 px-3 text-[13px] rounded-lg flex items-center' : 'min-h-[38px] px-4 py-1.5 rounded-xl';

  return (
    <nav className={navCls} dir="rtl" aria-label="Desktop navigation">
      {items.map((item) => {
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            aria-current={active ? 'page' : undefined}
            className={`relative ${sizeCls} whitespace-nowrap shrink-0 transition-colors cursor-pointer select-none ${active ? activeCls : idleCls}`}
          >
            {active && <m.div layoutId="topbar-desktop-active-pill" transition={{ type: 'spring', stiffness: 380, damping: 30 }} className={pillCls} />}
            <span className="relative z-10">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
