import React, { useEffect, useMemo, useState } from 'react';
import { LayoutGrid, List } from 'lucide-react';
import { formatMinutes24h, getTimeZoneUtcOffsetHours } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { isBlockingAnchor } from '../../engines/rhythm/timelineTypes';
import { buildTomorrowTimeline } from '../../engines/rhythm/tomorrowTimeline';
import { isTravelActiveOn, resolveLocationOn } from '../../engines/schedule/travelPause';
import { loadSpecialFastDecisions, SPECIAL_FAST_DECISION_EVENT } from '../../utils/specialFastDecisions';
import { TimeGrid } from '../timeline/TimeGrid';
import { useTimelineViewMode } from '../timeline/useTimelineViewMode';
import { TimelineNodes } from '../timeline/TimelineNodes';
import { getStoredShowSystemEvents, isBackgroundTimelineItem, type TimelineRenderNode } from '../timeline/types';
import type { DashboardController } from './useDashboardController';

/** غداً: the full grid / list for tomorrow. Read-only, except quick-add which targets tomorrow's date. */
export const TomorrowTimeline: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, activeTimeZone, travelState, lifeProfile, habits, medications, googleTasks, calendarEvents,
    calendarConnected, dayTasks, sunlightSessions, tomorrowCairoIso, formatCairoDayHeading, onOpenAssistantWithPrompt,
  } = d;
  const [viewMode, setViewMode] = useTimelineViewMode();
  const [showSystem, setShowSystem] = useState(getStoredShowSystemEvents);
  const [decisions, setDecisions] = useState(loadSpecialFastDecisions);
  useEffect(() => {
    const sync = () => setDecisions(loadSpecialFastDecisions());
    window.addEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
    return () => window.removeEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
  }, []);

  const { model } = useMemo(() => {
    const location = resolveLocationOn(travelState, {
      id: 'profile_loc',
      nameAr: lifeProfile.currentCityName,
      nameEn: lifeProfile.currentCityName,
      lat: lifeProfile.currentLat,
      lng: lifeProfile.currentLng,
      tzOffsetHours: getTimeZoneUtcOffsetHours(lifeProfile.currentTimeZone),
      timeZone: lifeProfile.currentTimeZone,
    }, tomorrowCairoIso);
    return buildTomorrowTimeline({
      tomorrowIso: tomorrowCairoIso, location, timeZone: activeTimeZone, profile: lifeProfile, habits, medications,
      googleTasks, calendarEvents, dayTasks: dayTasks.tasks, specialFastDecisions: decisions, sunSessions: sunlightSessions, travelState,
    });
  }, [tomorrowCairoIso, travelState, activeTimeZone, lifeProfile, habits, medications, googleTasks, calendarEvents, dayTasks.tasks, decisions, sunlightSessions]);

  const nodes = useMemo<TimelineRenderNode[]>(() => [
    ...model.lockedBlocks.filter((b) => showSystem || isBlockingAnchor(b)).map((b) => ({ kind: 'locked' as const, sortMin: (b.startMin - model.wakeMin + 1440) % 1440, data: b })),
    ...model.placedBlocks.filter((p) => showSystem || !isBackgroundTimelineItem(p)).map((p) => ({ kind: 'placed' as const, sortMin: (p.startMin - model.wakeMin + 1440) % 1440, data: p })),
  ].sort((a, b) => a.sortMin - b.sortMin), [model, showSystem]);

  const calendarPaused = isTravelActiveOn(travelState, tomorrowCairoIso) && travelState.deferredCategories?.includes('calendar');
  const allDayEvents = calendarPaused ? [] : d.tomorrowEvents.filter((ev) => ev.isAllDay);
  const toggleSystem = () => setShowSystem((prev) => {
    try { localStorage.setItem('dayrhythm_show_system_events', String(!prev)); } catch { /* ignore */ }
    return !prev;
  });
  const pill = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 max-sm:min-h-[44px] cursor-pointer transition-colors ${active ? 'glass-pill-active text-[var(--dr-aqua)]' : 'text-[#94B8B2] hover:text-white'}`;

  return (
    <div className="mt-3.5 space-y-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-zinc-200">{formatCairoDayHeading(tomorrowCairoIso)}</div>
        <button
          type="button"
          onClick={() => onOpenAssistantWithPrompt(`راجع مواعيد الغد (${tomorrowCairoIso}) من تقويمي وساعدني في التجهيز المسبق وترتيب الأولويات بهدوء.`)}
          className="text-xs text-[var(--dr-aqua)] font-semibold hover:underline cursor-pointer whitespace-nowrap"
        >
          جهّز الغد مع Gemini ←
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl border glass-card px-3.5 py-2.5 text-xs">
        <div role="group" className="glass-pill inline-flex items-center p-0.5 font-semibold">
          <button type="button" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')} className={pill(viewMode === 'list')}>
            <List className="w-3.5 h-3.5 shrink-0" /><span>{language === 'ar' ? 'عرض القائمة' : 'List'}</span>
          </button>
          <button type="button" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')} className={pill(viewMode === 'grid')}>
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" /><span>{language === 'ar' ? 'الشبكة' : 'Grid'}</span>
          </button>
        </div>
        {viewMode === 'list' && (
          <button type="button" aria-pressed={showSystem} onClick={toggleSystem} className={`glass-pill px-2.5 py-1 font-medium cursor-pointer ${showSystem ? 'text-[var(--dr-aqua)]' : ''}`}>
            {language === 'ar' ? 'مواعيد النظام' : 'System items'}
          </button>
        )}
      </div>

      {allDayEvents.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {allDayEvents.map((ev) => (
            <span key={`${ev.calendarId ?? 'primary'}-${ev.id}`} className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-zinc-200">
              {d.resolveCalendarEventText(ev).title} · طوال اليوم
            </span>
          ))}
        </div>
      )}

      {model.unplacedBlocks.length > 0 && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/[0.06] px-3.5 py-2.5 text-xs">
          <div className="font-semibold text-amber-300">تحتاج توظيف · {model.unplacedBlocks.length}</div>
          {model.unplacedBlocks.map((item) => (
            <div key={item.id} className="mt-1 text-zinc-300">
              {item.emoji} {item.title} <span className="text-zinc-500">· {formatDurationAr(item.durationMin)}</span>
            </div>
          ))}
        </div>
      )}

      {viewMode === 'grid' ? (
        <TimeGrid
          futureDay model={model} language={language} nowMinutes={0}
          showBackgroundEvents={showSystem} onToggleBackgroundEvents={toggleSystem}
          onSelectFreeGap={calendarConnected ? (gap) => {
            d.setNewEvConfirmStep(false);
            d.setNewEvDate(tomorrowCairoIso);
            d.applyTime24To12hPicker(formatMinutes24h(gap.startMin), d.setNewEvHour12, d.setNewEvMinute, d.setNewEvPeriod);
            d.setNewEvDuration(Math.max(5, Math.min(480, Math.round(gap.durationMin / 5) * 5)));
            d.setNewEventModalOpen(true);
          } : undefined}
        />
      ) : (
        <TimelineNodes nodes={nodes} language={language} nowMinutes={-1} />
      )}
    </div>
  );
};
