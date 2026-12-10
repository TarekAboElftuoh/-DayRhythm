import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { CalendarPlus, Inbox, Plus, Repeat, X, type LucideIcon } from 'lucide-react';
import { formatMinutes12h, formatMinutes24h } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { refineSavedEmoji } from '../../services/gemini/eventEmoji';
import { localEventEmoji } from '../../utils/emojiRules';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { DEFAULT_LISTS } from '../dashboard/dayTaskModel';
import { openEventAt } from '../dashboard/openEventAt';
import type { DashboardController } from '../dashboard/useDashboardController';
import type { GapSlot } from '../dashboard/useFreeGapPicker';
import { buildNewDayTask } from '../tasks/newDayTask';
import { SCRUB_SPRING } from '../ui/scrub/tokens';
import { GapInboxList } from './GapInboxList';

interface Props {
  d: DashboardController;
  dateIso: string;
  slot: GapSlot | null;
  onClose: () => void;
}

const OPTION = 'flex w-full min-h-[52px] items-center gap-3 rounded-2xl border border-white/[0.08] [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-white px-3 py-2 text-start cursor-pointer';

const Option: React.FC<{ icon: LucideIcon; label: string; note?: string; expanded?: boolean; onClick: () => void }> = ({ icon: Icon, label, note, expanded, onClick }) => (
  <button type="button" aria-expanded={expanded} onClick={onClick} className={OPTION}>
    <Icon strokeWidth={1.75} className="w-5 h-5 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
    <span className="min-w-0">
      <span className="block text-sm font-semibold">{label}</span>
      {note && <span className="block text-xs text-[var(--text-muted)]">{note}</span>}
    </span>
  </button>
);

const SheetBody: React.FC<Props & { slot: GapSlot }> = ({ d, dateIso, slot, onClose }) => {
  const [panel, setPanel] = useState<'inbox' | 'new' | null>(null);
  const [title, setTitle] = useState('');
  const defaultMin = Math.min(slot.lengthMin, 30);
  const [durationMin, setDurationMin] = useState(defaultMin);
  const chips = [...new Set([15, 30, 45, 60, defaultMin])].filter((v) => v <= slot.lengthMin).sort((a, b) => a - b);
  const toggle = (next: 'inbox' | 'new') => setPanel((cur) => (cur === next ? null : next));

  const saveTask = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const emoji = localEventEmoji(clean);
    const task = buildNewDayTask({
      title: clean, listId: DEFAULT_LISTS[0], priority: 'medium', emoji,
      scheduledDate: dateIso, scheduledTime: formatMinutes24h(slot.startMin), durationMin,
    });
    d.dayTasks.upsert(task);
    void refineSavedEmoji(clean, emoji, (next) => d.dayTasks.patch(task.id, { emoji: next }));
    onClose();
  };

  return (
    <div className="space-y-2 overflow-y-auto px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <Option icon={Inbox} label="إدراج مهمة من الوارد" expanded={panel === 'inbox'} onClick={() => toggle('inbox')} />
      {panel === 'inbox' && <GapInboxList tasks={d.dayTasks.tasks} dateIso={dateIso} slot={slot} onPatch={d.dayTasks.patch} onDone={onClose} />}

      <Option icon={Plus} label="مهمة جديدة هنا" expanded={panel === 'new'} onClick={() => toggle('new')} />
      {panel === 'new' && (
        <form onSubmit={saveTask} className="space-y-2">
          <input
            autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="اسم المهمة" aria-label="اسم المهمة"
            className="w-full min-h-[44px] rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-transparent px-3 text-sm outline-none focus:border-[var(--dr-aqua)]"
          />
          <div role="group" aria-label="المدة" className="flex flex-wrap gap-2">
            {chips.map((v) => (
              <button
                key={v} type="button" aria-pressed={durationMin === v} onClick={() => setDurationMin(v)}
                className={`min-h-[44px] min-w-[56px] rounded-full border px-3 text-xs font-semibold cursor-pointer ${durationMin === v ? 'border-[var(--dr-aqua)] text-[var(--dr-aqua)]' : 'border-white/10 [html.theme-sun_&]:border-black/10 text-[var(--text-muted)]'}`}
              >
                {formatDurationAr(v)}
              </button>
            ))}
          </div>
          <button type="submit" disabled={!title.trim()} className="w-full min-h-[44px] rounded-xl bg-[#7FFFD4] text-sm font-bold text-black cursor-pointer disabled:opacity-40">
            حفظ المهمة
          </button>
        </form>
      )}

      {d.onAddHabit && (
        <Option icon={Repeat} label="إضافة عادة" note="العادة بتتكرر يومياً في نفس الوقت" onClick={() => { onClose(); d.openHabitAt(slot.startMin, defaultMin); }} />
      )}
      {d.calendarConnected && (
        <Option icon={CalendarPlus} label="حدث كالندر" onClick={() => { onClose(); openEventAt(d, dateIso, slot.startMin); }} />
      )}
    </div>
  );
};

/** What to do with a tapped free gap: bottom sheet on mobile, centered card on desktop. */
export const FreeGapActionSheet: React.FC<Props> = (props) => {
  const { d, slot, onClose } = props;
  const open = slot !== null;
  const panelRef = useRef<HTMLDivElement | null>(null);
  const pressOnScrim = useRef(false);
  useBackPressHandler(open, onClose, 'sheet');

  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {slot && (
        <m.div
          dir="rtl" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/75 lg:p-6"
          onPointerDown={(e) => { pressOnScrim.current = e.target === e.currentTarget; }}
          onClick={(e) => { if (pressOnScrim.current && e.target === e.currentTarget) onClose(); }}
        >
          <m.div
            ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="free-gap-sheet-title"
            initial={{ y: 36, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 28, opacity: 0 }} transition={SCRUB_SPRING}
            className="flex w-full lg:max-w-[440px] max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl lg:rounded-2xl border border-white/[0.08] [html.theme-sun_&]:border-black/10 bg-black [html.theme-sun_&]:bg-[#eef1f4] text-[var(--text-primary)] outline-none"
          >
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] [html.theme-sun_&]:border-black/10 px-4 py-3">
              <div className="min-w-0">
                <h2 id="free-gap-sheet-title" className="text-base font-bold">وقت فاضي · {formatDurationAr(slot.lengthMin)}</h2>
                <div className="text-xs text-[var(--text-muted)]">
                  من <bdi>{formatMinutes12h(slot.startMin, d.language)}</bdi> إلى <bdi>{formatMinutes12h(slot.startMin + slot.lengthMin, d.language)}</bdi>
                </div>
              </div>
              <button type="button" onClick={onClose} aria-label="إغلاق" className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 cursor-pointer">
                <X strokeWidth={1.75} className="w-5 h-5" />
              </button>
            </header>
            <SheetBody {...props} slot={slot} />
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
