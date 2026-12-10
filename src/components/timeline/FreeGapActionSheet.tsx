import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { CalendarPlus, Plus, Repeat, X, type LucideIcon } from 'lucide-react';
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

interface Props {
  d: DashboardController;
  dateIso: string;
  slot: GapSlot | null;
  onClose: () => void;
}

const ACTION_BASE = 'flex min-h-12 min-w-12 items-center justify-center rounded-2xl border transition-colors cursor-pointer lg:flex-1 lg:gap-2 lg:px-3';
const ACTION_IDLE = 'border-white/[0.08] bg-[#18181B] [html.theme-sun_&]:bg-white [html.theme-sun_&]:border-black/10';
const ACTION_ACTIVE = 'border-[var(--dr-aqua)] bg-[#7FFFD4]/10';

const ActionBtn: React.FC<{ icon: LucideIcon; label: string; active?: boolean; expanded?: boolean; onClick: () => void }> = ({
  icon: Icon, label, active, expanded, onClick,
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-expanded={expanded}
    onClick={onClick}
    className={`${ACTION_BASE} ${active ? ACTION_ACTIVE : ACTION_IDLE}`}
  >
    <Icon strokeWidth={1.75} className="w-5 h-5 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
    <span className="max-lg:sr-only text-sm font-semibold">{label}</span>
  </button>
);

const SheetBody: React.FC<Props & { slot: GapSlot }> = ({ d, dateIso, slot, onClose }) => {
  const [taskOpen, setTaskOpen] = useState(false);
  const [title, setTitle] = useState('');
  const defaultMin = Math.min(slot.lengthMin, 30);
  const [durationMin, setDurationMin] = useState(defaultMin);
  const chips = [...new Set([15, 30, 45, 60, defaultMin])].filter((v) => v <= slot.lengthMin).sort((a, b) => a - b);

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
    <div className="space-y-3 overflow-y-auto px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex justify-center gap-3 lg:gap-2">
        {d.calendarConnected && (
          <ActionBtn icon={CalendarPlus} label="إضافة حدث" onClick={() => { onClose(); openEventAt(d, dateIso, slot.startMin); }} />
        )}
        <ActionBtn icon={Plus} label="إضافة مهمة" active={taskOpen} expanded={taskOpen} onClick={() => setTaskOpen((v) => !v)} />
        {d.onAddHabit && (
          <ActionBtn icon={Repeat} label="إضافة عادة" onClick={() => { onClose(); d.openHabitAt(slot.startMin, defaultMin); }} />
        )}
      </div>

      {taskOpen && (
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
