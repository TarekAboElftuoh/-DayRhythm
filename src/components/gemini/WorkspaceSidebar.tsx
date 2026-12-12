import React, { useState } from 'react';
import { m } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import {
  BookOpen,
  Calendar,
  CheckSquare,
  LogOut,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { WorkspaceSidebarLists } from './WorkspaceSidebarLists';
import type { User } from 'firebase/auth';
import { MemoryList } from '../MemoryList';
import type {
  AppLanguage,
  GeoLocation,
  GoogleCalendarEventItem,
  DayTask,
  LifeProfile,
  MemoryCategory,
  MemoryItem,
} from '../../types/dayrhythm';
import { MEMORY_CATEGORY_LABELS } from '../../engines/lifeRhythmEngine';
import { formatIsoTo12h } from '../../engines/prayerEngine';
import { cleanCalendarText } from '../../services/apiClient';
import { MEMORY_CATEGORIES, type SidebarTab } from './types';
import { GlassButton } from '../ui/GlassButton';

export const WorkspaceSidebar: React.FC<{
  sidebarTab: SidebarTab;
  setSidebarTab: (t: SidebarTab) => void;
  memories: MemoryItem[];
  calendarEvents: GoogleCalendarEventItem[];
  dayTasks: DayTask[];
  pendingTasks: DayTask[];
  lifeProfile: LifeProfile;
  activeLocation: GeoLocation;
  language: AppLanguage;
  firestoreSynced: boolean;
  needsAuth: boolean;
  authUser: User | null;
  isLoggingIn: boolean;
  loadingEvents: boolean;
  onOpenLifeProfile: () => void;
  onAddMemory: (input: { category: MemoryCategory; ruleText: string; source?: MemoryItem['source'] }) => void;
  onUpdateMemory: (id: string, patch: { category: MemoryCategory; ruleText: string }) => void;
  onDeleteMemory: (id: string) => void;
  onSignInClick: () => void;
  onRefreshWorkspace: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
}> = ({
  sidebarTab,
  setSidebarTab,
  memories,
  calendarEvents,
  dayTasks,
  pendingTasks,
  lifeProfile,
  activeLocation,
  language,
  firestoreSynced,
  needsAuth,
  authUser,
  isLoggingIn,
  loadingEvents,
  onOpenLifeProfile,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onSignInClick,
  onRefreshWorkspace,
  onGoogleSignOut,
}) => {
  const [newMemoryCat, setNewMemoryCat] = useState<MemoryCategory>('priority');
  const [newMemoryRule, setNewMemoryRule] = useState('');

  const handleQuickAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMemoryRule.trim();
    if (!trimmed) return;
    onAddMemory({ category: newMemoryCat, ruleText: trimmed, source: 'user' });
    setNewMemoryRule('');
  };

  return (
    <MotionMaxScope>
      <div className="space-y-4">
      <div role="tablist" aria-label="تبويبات مساحة العمل" className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[var(--bg-surface)] border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-xs">
        {(
          [
            { id: 'memories', label: `الذاكرة (${memories.length})`, Icon: BookOpen },
            { id: 'events', label: `التقويم (${calendarEvents.length})`, Icon: Calendar },
            { id: 'tasks', label: `المهام (${pendingTasks.length})`, Icon: CheckSquare },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = sidebarTab === id;
          return (
            <button
              key={id}
              type="button" role="tab" aria-selected={active}
              onClick={() => setSidebarTab(id)}
              className={`relative flex min-h-[44px] sm:min-h-[34px] min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-1 cursor-pointer transition-colors select-none ${active ? 'text-[var(--dr-aqua)] [html.theme-sun_&]:text-[var(--sun-accent-ink)] font-bold' : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] [html.theme-sun_&]:hover:bg-[var(--sun-hover)]'}`}
            >
              {active && (
                <m.span
                  layoutId="gemini-sidebar-tab-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                  className="pointer-events-none absolute inset-0 rounded-xl bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]"
                />
              )}
              <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" />
              <span className="relative z-10 truncate font-mono-tabular">{label}</span>
            </button>
          );
        })}
      </div>

      {sidebarTab === 'memories' && (
        <div className="space-y-4">
          <div className="pb-3.5 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)]">الدستور الشخصي النشط</span>
              <GlassButton
                variant="ghost"
                size="sm"
                onClick={onOpenLifeProfile}
                className="text-[var(--dr-aqua)] whitespace-nowrap"
              >
                <SlidersHorizontal strokeWidth={1.75} className="w-4 h-4" />
                <span>تعديل الدستور</span>
              </GlassButton>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)] font-mono-tabular">
              <span>الوزن {lifeProfile.weightKg} كجم</span>
              <span aria-hidden="true">·</span>
              <span>الكوب {lifeProfile.cupSizeMl} مل</span>
              <span aria-hidden="true">·</span>
              <span>النوم {(lifeProfile.sleepTargetMinutes / 60).toFixed(1)} س</span>
              <span aria-hidden="true">·</span>
              <span>{firestoreSynced ? 'متزامن سحابياً مع الحساب' : 'محفوظ محلياً'}</span>
            </div>
            {lifeProfile.priorityOrderAr && (
              <p className="text-xs text-[var(--text-muted)] leading-relaxed line-clamp-2">
                {lifeProfile.priorityOrderAr}
              </p>
            )}
          </div>

          <form onSubmit={handleQuickAddMemory} className="space-y-2 pb-3.5 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="quick-mem-input" className="text-xs font-semibold text-[var(--text-primary)]">
                إضافة قاعدة دائمة للذاكرة
              </label>
              <select
                value={newMemoryCat}
                onChange={(e) => setNewMemoryCat(e.target.value as MemoryCategory)}
                aria-label="تصنيف القاعدة"
                className="min-h-[44px] sm:min-h-[36px] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--dr-aqua)]"
              >
                {MEMORY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{MEMORY_CATEGORY_LABELS[cat]}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="quick-mem-input"
                type="text"
                value={newMemoryRule}
                onChange={(e) => setNewMemoryRule(e.target.value)}
                placeholder="مثال: لا تضع مهام ثقيلة بعد 9 مساءً..."
                maxLength={280}
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-[38px] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--dr-aqua)]"
              />
              <GlassButton
                type="submit"
                variant="primary"
                size="sm"
                disabled={!newMemoryRule.trim()}
                aria-label="حفظ في الذاكرة"
                className="shrink-0 whitespace-nowrap [html.theme-sun_&]:border-[var(--border-active)] [html.theme-sun_&]:bg-[var(--bg-surface)] [html.theme-sun_&]:text-[color:var(--text-primary)] [html.theme-sun_&]:disabled:bg-[var(--bg-card-elevated)] [html.theme-sun_&]:disabled:opacity-100"
              >
                <Plus strokeWidth={1.75} className="w-4 h-4" />
                <span>حفظ</span>
              </GlassButton>
            </div>
          </form>

          <MemoryList memories={memories} onSave={onUpdateMemory} onDelete={onDeleteMemory} variant="sidebar" />
        </div>
      )}

      {(sidebarTab === 'events' || sidebarTab === 'tasks') && (
        <div className="space-y-3">
          {needsAuth ? (
            <div className="space-y-3 text-xs text-[var(--text-muted)]">
              <p className="leading-relaxed">سجّل الدخول بحساب Google ليقرأ الشات أحداثك الفعلية ومهامك ويعدّلها بعد تأكيدك.</p>
              <GlassButton
                variant="default"
                size="md"
                onClick={onSignInClick}
                disabled={isLoggingIn}
                className="w-full"
              >
                <span>{isLoggingIn ? 'جارٍ الاتصال...' : 'تسجيل الدخول بحساب Google'}</span>
              </GlassButton>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 text-xs pb-2 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
                <span className="text-[var(--dr-success)] truncate">{authUser?.email ?? 'حساب Google متصل'}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <GlassButton variant="ghost" size="icon" onClick={() => void onRefreshWorkspace()} title="تحديث التقويم والمهام" aria-label="تحديث التقويم والمهام">
                    <RefreshCw strokeWidth={1.75} className={`w-4 h-4 ${loadingEvents ? 'animate-spin' : ''}`} />
                  </GlassButton>
                  <GlassButton variant="ghost" size="icon" onClick={() => void onGoogleSignOut()} className="hover:text-rose-400" title="تسجيل الخروج" aria-label="تسجيل الخروج">
                    <LogOut strokeWidth={1.75} className="w-4 h-4" />
                  </GlassButton>
                </div>
              </div>

              <WorkspaceSidebarLists
                sidebarTab={sidebarTab}
                calendarEvents={calendarEvents}
                dayTasks={dayTasks}
                language={language}
                activeLocation={activeLocation}
                lifeProfile={lifeProfile}
              />
            </>
          )}
        </div>
      )}
    </div>
    </MotionMaxScope>
  );
};
