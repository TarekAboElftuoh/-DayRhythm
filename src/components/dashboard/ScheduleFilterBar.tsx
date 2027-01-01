import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { RotateCcw, Trash2 } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { FluentEmoji } from '../FluentEmoji';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { ScheduleToolbarSlot } from './ScheduleToolbarSlot';
import { TimeText } from '../ui/TimeText';
import { SegmentPill, SteadyLabel } from '../ui/SegmentedTabs';
import { haptic } from '../../services/hapticBridge';
import { FormSection } from '../medications/form/FormSection';

interface Props {
  d: DashboardController;
  setTarget: React.RefCallback<HTMLDivElement>;
}

export const ScheduleFilterBar: React.FC<Props> = ({ d, setTarget }) => {
  const {
    language, onRestoreBlock, onRestoreAllDeleted, showTrash,
    setShowTrash, timelineFilter, setTimelineFilter, deletedBlocks, nonRoutineUpcomingEvents,
  } = d;
  const available = nonRoutineUpcomingEvents.length > 0;
  const reduced = useReducedMotion();
  const sweep = { duration: reduced ? 0 : 0.2, ease: 'easeOut' } as const;
  const today = React.useRef<HTMLButtonElement>(null);
  const special = React.useRef<HTMLDivElement>(null);
  const previous = React.useRef(timelineFilter);
  React.useLayoutEffect(() => {
    if (!available && (special.current?.contains(document.activeElement)
      || (previous.current === 'special' && document.activeElement === document.body))) {
      today.current?.focus({ preventScroll: true });
    }
    previous.current = timelineFilter;
  }, [available, timelineFilter]);
  const tabs = [
    { id: 'today', label: 'اليوم', count: 0 },
    { id: 'tomorrow', label: 'غدًا', count: 0 },
    { id: 'special', label: 'المميز', count: nonRoutineUpcomingEvents.length },
    { id: 'done', label: 'المنتهي', count: 0 },
  ] as const;
  const showToolbarRow = (timelineFilter !== 'done' && timelineFilter !== 'special') || deletedBlocks.length > 0;
  return (
    <>
      <div className="mt-2" role="group" aria-label="أدوات الجدول">
        <div role="tablist" aria-label="تصفية الجدول" style={{ gridTemplateColumns: available ? '1fr 1fr 1fr 1fr' : '1fr 1fr 0fr 1fr' }}
          className="grid motion-safe:transition-[grid-template-columns] duration-200 ease-out min-w-0 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] sun:border-hairline">
          {tabs.map((tab) => {
            const active = timelineFilter === tab.id;
            const featured = tab.id === 'special';
            const button = (
              <button
                ref={tab.id === 'today' ? today : undefined}
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => { if (!active) haptic('tick'); setTimelineFilter(tab.id); }}
                className={`dr-press px-1 relative flex min-h-[44px] min-w-[44px] w-full items-center justify-center gap-1 rounded-xl py-1 dr-phone-meta text-xs md:text-sm font-medium cursor-pointer transition-colors whitespace-nowrap select-none ${active ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)] hover:text-ink sun:hover:bg-[var(--sun-hover)]'}`}
              >
                {active && (
                  <SegmentPill layoutId="schedule-filter-pill" layoutDependency={timelineFilter} className="rounded-[10px]" />
                )}
                <SteadyLabel active={active}>{tab.label}</SteadyLabel>
                {tab.count > 0 && <bdi dir="ltr" className={`relative z-10 font-mono-tabular text-xs ${active ? 'font-bold' : ''}`}>{tab.count}</bdi>}
              </button>
            );
            if (!featured) return button;
            return (
              <div key={tab.id} ref={special} inert={!available} aria-hidden={!available}
                className={`min-w-0 overflow-clip ${available ? '' : 'pointer-events-none'}`}>
                <AnimatePresence initial={false}>
                  {available && (
                    <m.div key="featured" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                      transition={sweep} className="min-w-[44px]">
                      {button}
                    </m.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
        {/* «المنتهي» و«المميز» have no view tools: collapse smoothly without abrupt vertical jumps. */}
        <div
          aria-hidden={!showToolbarRow}
          inert={!showToolbarRow}
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:duration-0 ${
            showToolbarRow ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
          }`}
        >
          <div className="min-h-0 overflow-clip">
            <div className="flex h-11 max-[379px]:h-auto! items-center gap-2 mt-2">
              <ScheduleToolbarSlot setTarget={setTarget} />
              {deletedBlocks.length > 0 && (
                <GlassButton variant="pill" size="icon" aria-label={`المحذوفات (${deletedBlocks.length})`} title="المحذوفات" aria-expanded={showTrash} onClick={() => setShowTrash((v) => !v)} className="relative size-11 shrink-0 overflow-visible rounded-xl!">
                  <Trash2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                  <bdi dir="ltr" aria-hidden="true" className="absolute -top-1 -start-1 min-w-[16px] h-4 max-sm:min-h-[24px] max-sm:content-center px-1 rounded-full bg-well sun:bg-[var(--bg-surface)] border border-hairline dr-phone-meta text-[11px] leading-4 text-center font-mono-tabular text-ink">
                    {deletedBlocks.length}
                  </bdi>
                </GlassButton>
              )}
            </div>
          </div>
        </div>
      </div>

      <FormSection show={showTrash && deletedBlocks.length > 0} size={deletedBlocks.length}>
        <div className="mt-3 rounded-xl border border-hairline bg-well sun:bg-[var(--bg-surface)] p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="dr-phone-meta text-xs font-semibold text-ink">محذوفات اليوم</span>
            <GlassButton variant="ghost" size="sm" onClick={onRestoreAllDeleted}>استعادة الكل</GlassButton>
          </div>
          <div className="flex flex-wrap gap-2">
            {deletedBlocks.map((b) => (
              <GlassButton key={b.id} size="sm" className="min-h-[44px] max-w-full min-w-0" onClick={() => onRestoreBlock(b.id)}>
                <FluentEmoji emoji={b.emojiPair} size={16} />
                <span className="truncate max-w-[120px]">{language === 'en' ? (b.categoryEn || b.categoryAr) : b.categoryAr}</span>
                <TimeText className="shrink-0 font-mono-tabular text-[var(--text-muted)]" value={formatMinutes12h(b.startMin, language)} />
                <RotateCcw strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              </GlassButton>
            ))}
          </div>
        </div>
      </FormSection>
    </>
  );
};
