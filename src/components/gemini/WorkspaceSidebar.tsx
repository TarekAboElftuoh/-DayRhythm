import React from 'react';
import { m } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import {
  BookOpen,
  Calendar,
  CheckSquare,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AppLanguage,
  GeoLocation,
  GoogleCalendarEventItem,
  DayTask,
  LifeProfile,
  MemoryCategory,
  MemoryItem,
} from '../../types/dayrhythm';
import { PermanentMemoryEditor } from '../lifeProfile/GeminiMemorySection';
import { WorkspaceSidebarLists } from './WorkspaceSidebarLists';
import type { SidebarTab } from './types';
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
}) => (
  <MotionMaxScope>
    <div className="space-y-4">
      <div role="tablist" aria-label="أقسام المساعد" className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[var(--bg-surface)] border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-xs">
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
              <Icon strokeWidth={1.75} className="relative z-10 w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="relative z-10 truncate font-mono-tabular">{label}</span>
            </button>
          );
        })}
      </div>

      {sidebarTab === 'memories' && (
        <div className="space-y-4">
          <div className="pb-3.5 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)]">الإعدادات اليومية</span>
              <GlassButton
                variant="ghost"
                size="sm"
                onClick={onOpenLifeProfile}
                className="text-[var(--dr-aqua)] whitespace-nowrap"
              >
                <SlidersHorizontal strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                <span>تعديل الإعدادات</span>
              </GlassButton>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)] font-mono-tabular">
              <span>الوزن {lifeProfile.weightKg} كجم</span>
              <span aria-hidden="true">·</span>
              <span>الكوب {lifeProfile.cupSizeMl} مل</span>
              <span aria-hidden="true">·</span>
              <span>النوم {(lifeProfile.sleepTargetMinutes / 60).toFixed(1)} س</span>
              <span aria-hidden="true">·</span>
              <span>{firestoreSynced ? 'متزامن سحابياً' : 'محفوظ محلياً'}</span>
            </div>
            {lifeProfile.priorityOrderAr && (
              <p className="text-xs text-[var(--text-muted)] leading-relaxed line-clamp-2">
                {lifeProfile.priorityOrderAr}
              </p>
            )}
          </div>

          <PermanentMemoryEditor
            memories={memories}
            onAddMemory={onAddMemory}
            onUpdateMemory={onUpdateMemory}
            onDeleteMemory={onDeleteMemory}
            variant="sidebar"
          />
        </div>
      )}

      {(sidebarTab === 'events' || sidebarTab === 'tasks') && (
        <div className="space-y-3">
          {needsAuth ? (
            <div className="space-y-3 text-xs text-[var(--text-muted)]">
              <p className="leading-relaxed">
                سجّل الدخول بحساب <bdi dir="ltr">Google</bdi> لعرض أحداثك ومهامك وإدارتها بعد تأكيدك
              </p>
              <GlassButton
                variant="default"
                size="md"
                onClick={onSignInClick}
                disabled={isLoggingIn}
                className="w-full"
              >
                <span>
                  {isLoggingIn ? 'جارٍ الاتصال' : <>تسجيل الدخول بحساب <bdi dir="ltr">Google</bdi></>}
                </span>
              </GlassButton>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 text-xs pb-2 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
                <span className="text-[var(--dr-success)] truncate">
                  {authUser?.email ? <bdi dir="ltr">{authUser.email}</bdi> : <>حساب <bdi dir="ltr">Google</bdi> متصل</>}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <GlassButton variant="ghost" size="icon" onClick={() => void onRefreshWorkspace()} title="تحديث التقويم والمهام" aria-label="تحديث التقويم والمهام">
                    <RefreshCw strokeWidth={1.75} className={`w-4 h-4 ${loadingEvents ? 'animate-spin' : ''}`} aria-hidden="true" />
                  </GlassButton>
                  <GlassButton variant="ghost" size="icon" onClick={() => void onGoogleSignOut()} className="hover:text-rose-400" title="تسجيل الخروج" aria-label="تسجيل الخروج">
                    <LogOut strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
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
