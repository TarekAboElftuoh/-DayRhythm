import React from 'react';
import { motion } from 'framer-motion';
import { Trash2, RotateCcw, Calendar, Plus, CheckSquare } from 'lucide-react';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { TomorrowSpecialTimeline } from './TomorrowSpecialTimeline';
import { TodayScheduleList } from './TodayScheduleList';
import { TasksTabPanel } from './TasksTabPanel';
import type { DashboardController } from './useDashboardController';
import { FluentEmoji } from '../FluentEmoji';

export const ScheduleAndTasksCard: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, useOfflineDemo, onToggleOfflineDemo, onRestoreBlock, onRestoreAllDeleted, hasUndoSnapshot, onUndoReflow, calendarConnected, googleTaskLists, cardSurface, showTrash, setShowTrash, scheduleCardMode, setScheduleCardMode, timelineFilter, setTimelineFilter, selectedTaskListId, setSelectedTaskListId, setNewEventModalOpen, setNewEvMinute, setNewEvConfirmStep, deletedBlocks, nonRoutineUpcomingEvents, dayTimelineModel, visibleTasks, openTasksCount,
  } = d;
  const isSchedule = scheduleCardMode === 'schedule';
  return (
    <>
          {/* 1. Today's Schedule + Google Tasks (Segmented Switch) */}
          <ErrorBoundary sectionTitle="جدول اليوم والمهام" compact>
          <section className={`relative rounded-2xl border p-4 sm:p-5 flex-1 ${cardSurface}`}>
            {/* Single header row: title (right) · switcher + actions (left). Nothing sits below the divider. */}
            <div className="flex flex-nowrap items-center justify-between gap-2 min-h-[44px] pb-3 border-b border-[var(--border-subtle)]">
              <h2 className="text-base md:text-lg font-bold text-white flex items-center gap-2 min-w-0 truncate">
                {isSchedule ? (
                  <Calendar strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
                ) : (
                  <CheckSquare strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
                )}
                <span className="truncate">{isSchedule ? 'جدول اليوم' : 'المهام'}</span>
                {!isSchedule && (
                  <span className="font-mono-tabular text-xs font-medium text-zinc-500 shrink-0">
                    · {visibleTasks.length}
                  </span>
                )}
              </h2>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Segmented Switch: الجدول | المهام */}
                <div
                  role="tablist"
                  aria-label="عرض الجدول أو المهام"
                  className="inline-flex items-center p-0.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSchedule}
                    onClick={() => setScheduleCardMode('schedule')}
                    className={`relative min-h-[36px] sm:min-h-[30px] px-2 sm:px-3 py-1 rounded-xl text-xs md:text-sm font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap select-none ${
                      isSchedule
                        ? 'text-[var(--dr-aqua)] font-semibold'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isSchedule && (
                      <motion.span
                        layoutId="schedule-tasks-switch-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                        className="absolute inset-0 rounded-xl bg-[var(--dr-aqua)]/12 border border-[var(--dr-aqua)]/25"
                      />
                    )}
                    <span className="relative z-10">الجدول</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!isSchedule}
                    onClick={() => setScheduleCardMode('tasks')}
                    className={`relative min-h-[36px] sm:min-h-[30px] px-2 sm:px-3 py-1 rounded-xl text-xs md:text-sm font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap select-none ${
                      !isSchedule
                        ? 'text-[var(--dr-aqua)] font-semibold'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {!isSchedule && (
                      <motion.span
                        layoutId="schedule-tasks-switch-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                        className="absolute inset-0 rounded-xl bg-[var(--dr-aqua)]/12 border border-[var(--dr-aqua)]/25"
                      />
                    )}
                    <span className="relative z-10">المهام</span>
                    {openTasksCount > 0 && (
                      <span
                        className={`relative z-10 px-1.5 py-0.2 rounded-full text-xs font-mono-tabular font-bold ${
                          !isSchedule
                            ? 'bg-[var(--dr-aqua)]/25 text-[var(--dr-aqua)]'
                            : 'bg-white/[0.08] text-zinc-300'
                        }`}
                      >
                        {openTasksCount}
                      </span>
                    )}
                  </button>
                </div>

                {isSchedule && calendarConnected && (
                  <button
                    type="button"
                    aria-label="إضافة حدث"
                    title="إضافة حدث"
                    onClick={() => {
                      setNewEvConfirmStep(false);
                      setNewEvMinute('');
                      setNewEventModalOpen(true);
                    }}
                    className="min-h-[36px] min-w-[36px] px-2 sm:px-3 py-1 rounded-xl bg-[var(--dr-aqua)] text-black text-xs font-bold hover:bg-[var(--dr-aqua-strong)] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Plus strokeWidth={2} className="w-4 h-4" />
                    <span className="hidden sm:inline">حدث</span>
                  </button>
                )}
                {isSchedule && hasUndoSnapshot && (
                  <button
                    type="button"
                    aria-label="استعادة آخر تعديل"
                    title="استعادة"
                    onClick={onUndoReflow}
                    className="min-h-[36px] min-w-[36px] rounded-xl border border-amber-400/35 text-amber-300 hover:bg-amber-400/10 flex items-center justify-center cursor-pointer"
                  >
                    <RotateCcw strokeWidth={1.75} className="w-4 h-4" />
                  </button>
                )}
                {isSchedule && deletedBlocks.length > 0 && (
                  <button
                    type="button"
                    aria-label={`المحذوفات (${deletedBlocks.length})`}
                    title="المحذوفات"
                    onClick={() => setShowTrash((v) => !v)}
                    className="relative min-h-[36px] min-w-[36px] rounded-xl border border-[var(--border-subtle)] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 strokeWidth={1.75} className="w-4 h-4" />
                    <span className="absolute -top-1 -left-1 min-w-[16px] h-4 px-1 rounded-full bg-zinc-800 border border-white/10 text-[10px] leading-4 text-center font-mono-tabular text-zinc-200">
                      {deletedBlocks.length}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {!isSchedule && calendarConnected && googleTaskLists.length > 1 && (
              <div className="flex flex-wrap gap-1 pt-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedTaskListId('all')}
                  className={`px-2.5 py-1 rounded-xl text-xs cursor-pointer transition-colors ${
                    selectedTaskListId === 'all'
                      ? 'bg-white/12 text-white font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  الكل
                </button>
                {googleTaskLists
                  .filter((list) => list.title !== '[DayRhythm Sync Vault]')
                  .map((list) => (
                    <button
                      key={list.id}
                      type="button"
                      onClick={() => setSelectedTaskListId(list.id)}
                      className={`px-2.5 py-1 rounded-xl text-xs cursor-pointer transition-colors ${
                        selectedTaskListId === list.id
                          ? 'bg-white/12 text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {list.title}
                    </button>
                  ))}
              </div>
            )}

            {isSchedule ? (
              <>
            {/* Clean Segmented Filter */}
            <div className="mt-2.5 grid grid-cols-4 w-full p-0.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              {(
                [
                  { id: 'today', label: 'اليوم' },
                  { id: 'tomorrow', label: 'غداً' },
                  { id: 'special', label: 'المميز', count: nonRoutineUpcomingEvents.length },
                  { id: 'done', label: 'المنتهي' },
                ] as const
              ).map((tab) => {
                const active = timelineFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTimelineFilter(tab.id)}
                    className={`relative min-h-[42px] sm:min-h-[36px] px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm cursor-pointer transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 select-none ${
                      active ? 'text-[var(--dr-aqua)] font-semibold' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="schedule-filter-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                        className="absolute inset-0 rounded-xl bg-[var(--dr-aqua)]/10 border border-[var(--dr-aqua)]/20"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                    {'count' in tab && tab.count > 0 && (
                      <span className="relative z-10 font-mono-tabular text-xs opacity-75">
                        {tab.count}
                      </span>
                    )}
                    {tab.id === 'today' && dayTimelineModel.unplacedBlocks.length > 0 && (
                      <span
                        aria-label={`${dayTimelineModel.unplacedBlocks.length} عناصر تحتاج توظيف`}
                        className="relative z-10 px-1.5 py-0.2 rounded-full bg-amber-400/20 text-amber-300 text-xs font-mono-tabular font-bold"
                      >
                        {dayTimelineModel.unplacedBlocks.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Clean Trash Drawer */}
            {showTrash && deletedBlocks.length > 0 && (
              <div className="mt-3 rounded-xl border border-white/[0.08] bg-black/50 p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-zinc-200">محذوفات اليوم</span>
                  <button
                    type="button"
                    onClick={onRestoreAllDeleted}
                    className="text-xs text-[var(--dr-aqua)] hover:underline cursor-pointer"
                  >
                    استعادة الكل
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {deletedBlocks.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onRestoreBlock(b.id)}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-white/10 bg-white/[0.03] text-xs text-zinc-200 hover:border-[var(--dr-aqua)]/50 cursor-pointer"
                    >
                      <FluentEmoji emoji={b.emojiPair} size={16} />
                      <span className="font-mono-tabular text-zinc-400">
                        {formatMinutes12h(b.startMin, language)}
                      </span>
                      <RotateCcw strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Disconnected Empty Prompt */}
            {!calendarConnected && !useOfflineDemo && (
              <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-zinc-300">
                  سجّل الدخول بحساب Google لعرض جدولك ومهامك الفعلية.
                </div>
                <button
                  type="button"
                  onClick={onToggleOfflineDemo}
                  className="px-3 py-1.5 rounded-xl border border-white/15 text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  عرض نموذج مؤقت
                </button>
              </div>
            )}

            {/* Tomorrow Prep View */}
              {timelineFilter === 'tomorrow' || timelineFilter === 'special' ? (
                <TomorrowSpecialTimeline d={d} />
              ) : (
                <TodayScheduleList d={d} />
              )}
            </>
            ) : (
              <TasksTabPanel d={d} />
            )}
          </section>
          </ErrorBoundary>
    </>
  );
};
