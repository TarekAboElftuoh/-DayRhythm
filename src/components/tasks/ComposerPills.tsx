import React, { useMemo, useState } from 'react';
import { LayoutGroup } from 'framer-motion';
import { Calendar, Clock, Flag, List, Repeat, Timer } from 'lucide-react';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { formatTime24To12h } from '../../engines/prayer/formatting';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { CreateEventDatePicker } from '../dashboard/CreateEventDatePicker';
import { DurationPicker, chipClass } from './DurationPicker';
import { RecurrencePicker } from './RecurrencePicker';
import { DateScrubTrack, TimeScrubTrack } from './ScrubTracks';
import type { NewTaskDraft } from './taskTypes';
import { PRIORITY_HEX, PRIORITY_LABEL, QUICK_DATES, type BusySpan } from './taskScrub';

export function useQuickDates(tz: string, todayIso: string): string[] {
  return useMemo(
    () => QUICK_DATES.map((c) => (c.days === null ? '' : getDateIsoInTimeZone(tz, new Date(Date.now() + c.days * 86_400_000)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tz, todayIso]
  );
}

/** Quick dates plus a calendar for any other day. `''` = no date. */
export const AnyDateRow: React.FC<{ id: string; dates: string[]; value: string; todayIso: string; onChange: (iso: string) => void }> = ({ id, dates, value, todayIso, onChange }) => (
  <div className="space-y-1">
    {/* Scoped so two mounted date tracks never share one sliding thumb. */}
    <LayoutGroup id={id}><DateScrubTrack dates={dates} value={value} onChange={onChange} /></LayoutGroup>
    <div className="h-11 w-32 [&>div]:h-full">
      <CreateEventDatePicker value={value || todayIso} todayIso={todayIso} onPick={onChange} />
    </div>
  </div>
);

export type ComposerFields = Pick<NewTaskDraft, 'listId' | 'priority' | 'scheduledDate' | 'scheduledTime' | 'durationMin' | 'recurrence'>;
type Panel = 'duration' | 'date' | 'time' | 'list' | 'priority' | 'recurrence';

export const ComposerPills: React.FC<{
  value: ComposerFields;
  onChange: (changes: Partial<ComposerFields>) => void;
  lists: string[];
  dates: string[];
  todayIso: string;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
}> = ({ value, onChange, lists, dates, todayIso, anchors, busy }) => {
  const [panel, setPanel] = useState<Panel | null>(null);
  useBackPressHandler(panel !== null, () => setPanel(null), 'sheet');
  const { scheduledDate: date = '', scheduledTime: time = '', durationMin, recurrence, priority, listId } = value;
  const quick = dates.indexOf(date);

  const pills: ReadonlyArray<{ id: Panel; icon: typeof Clock; label: React.ReactNode; set: boolean }> = [
    { id: 'date', icon: Calendar, set: !!date, label: !date ? 'التاريخ' : quick > 0 ? QUICK_DATES[quick].label : <bdi dir="ltr">{date.slice(5)}</bdi> },
    { id: 'time', icon: Clock, set: !!time, label: time ? formatTime24To12h(time, 'ar') : 'الوقت' },
    { id: 'duration', icon: Timer, set: !!durationMin, label: durationMin ? <><bdi dir="ltr">{durationMin}</bdi> د</> : 'المدة' },
    { id: 'list', icon: List, set: false, label: listId },
    { id: 'priority', icon: Flag, set: priority !== 'medium', label: PRIORITY_LABEL[priority] },
    { id: 'recurrence', icon: Repeat, set: !!recurrence, label: recurrence ? 'متكررة' : 'التكرار' },
  ];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {pills.map(({ id, icon: Icon, label, set }) => (
          <button key={id} type="button" aria-expanded={panel === id} onClick={() => setPanel((p) => (p === id ? null : id))} className={`${chipClass(set || panel === id)} gap-1.5`}>
            <Icon strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" style={id === 'priority' ? { color: PRIORITY_HEX[priority] } : undefined} />
            <span className="max-w-[96px] truncate">{label}</span>
          </button>
        ))}
      </div>
      {panel && (
        <div className="rounded-2xl border border-white/15 bg-zinc-900 p-2">
          {panel === 'date' && <AnyDateRow id="composer-date" dates={dates} value={date} todayIso={todayIso} onChange={(iso) => onChange({ scheduledDate: iso, ...(!iso && { scheduledTime: undefined }) })} />}
          {panel === 'time' && <TimeScrubTrack value={time} onChange={(t) => onChange({ scheduledTime: t || undefined })} anchors={anchors} busy={!date || date === todayIso ? busy : undefined} />}
          {panel === 'duration' && <DurationPicker value={durationMin} onChange={(min) => onChange({ durationMin: min })} />}
          {panel === 'recurrence' && <RecurrencePicker value={recurrence} onChange={(rec) => onChange({ recurrence: rec })} anchorIso={date || todayIso} todayIso={todayIso} />}
          {panel === 'list' && (
            <div className="flex flex-wrap gap-1">
              {lists.map((l) => (
                <button key={l} type="button" aria-pressed={l === listId} onClick={() => { onChange({ listId: l }); setPanel(null); }} className={chipClass(l === listId)}>{l}</button>
              ))}
            </div>
          )}
          {panel === 'priority' && (
            <div className="flex gap-1">
              {(['high', 'medium', 'low'] as const).map((p) => (
                <button key={p} type="button" aria-pressed={p === priority} onClick={() => { onChange({ priority: p }); setPanel(null); }} className={`${chipClass(p === priority)} flex-1 gap-1.5`}>
                  <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: PRIORITY_HEX[p] }} />
                  {PRIORITY_LABEL[p]}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
