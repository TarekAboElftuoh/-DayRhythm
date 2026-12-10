import React, { useState, useSyncExternalStore } from 'react';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { getEventOverlap, subscribeEventOverlap, toggleEventOverlap } from '../../engines/rhythm/eventOverlapPrefs';
import { cleanCalendarText, splitLeadingEmoji } from '../../services/api/blockDisplay';
import { resolveDisplayEventDescription } from '../../utils/eventDefaultDescription';
import { AllowOverlapRow } from '../tasks/AllowOverlapRow';
import { LinkifiedText } from '../tasks/LinkifiedText';
import { GlassButton } from '../ui/GlassButton';

export type UpdateEventDetails = (item: DayTimelinePlacedItem, details: { title: string; description?: string }) => Promise<boolean>;

const field = 'w-full rounded-xl border border-white/15 bg-black px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--dr-aqua)] focus:outline-none [html.theme-sun_&]:border-black/15 [html.theme-sun_&]:bg-white [html.theme-sun_&]:text-zinc-900 [html.theme-sun_&]:placeholder:text-zinc-400';

/** Inline event panel: title and description (Google events only) plus the overlap switch. */
export const EventDetailsEditor: React.FC<{
  item: DayTimelinePlacedItem;
  calendarConnected?: boolean;
  onUpdateEventDetails?: UpdateEventDetails;
  onSaved: () => void;
}> = ({ item, calendarConnected, onUpdateEventDetails, onSaved }) => {
  const raw = item.scheduleBlock?.description ?? '';
  const seedTitle = splitLeadingEmoji(item.title, '').cleanTitle || item.title;
  const fullText = cleanCalendarText(raw);
  // The block appends the event's location as a last "📍" line: it is not part of the description.
  const seedText = fullText.replace(/(^|\n)📍 [^\n]*$/, '');
  const [title, setTitle] = useState(seedTitle);
  const [text, setText] = useState(seedText);
  const [saving, setSaving] = useState(false);

  // Same key the timeline builder reads.
  const key = item.googleEventId ?? item.scheduleBlockId ?? '';
  const allowOverlap = useSyncExternalStore(subscribeEventOverlap, () => getEventOverlap(key));
  const editable = Boolean(
    onUpdateEventDetails && calendarConnected && !item.scheduleBlock?.isMidnightTail &&
    (item.googleEventId ?? item.scheduleBlock?.googleEventId)
  );

  const save = async () => {
    if (!onUpdateEventDetails || !title.trim()) return;
    setSaving(true);
    // An untouched description is not sent at all, so Google keeps its own text and formatting.
    const ok = await onUpdateEventDetails(item, { title, description: text === seedText ? undefined : text });
    setSaving(false);
    if (ok) onSaved();
  };

  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-[#18181B] p-2">
      {editable ? (
        <>
          <input type="text" aria-label="عنوان الموعد" value={title} onChange={(e) => setTitle(e.target.value)} className={`${field} min-h-[44px]`} />
          <textarea aria-label="وصف الموعد" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="الوصف..." className={`${field} py-2`} />
        </>
      ) : (
        <p className="whitespace-pre-wrap line-clamp-4 px-1 text-xs text-zinc-300 [overflow-wrap:anywhere]">
          <LinkifiedText text={resolveDisplayEventDescription(seedTitle, fullText)} />
        </p>
      )}
      <AllowOverlapRow checked={allowOverlap} onChange={(next) => { if (key && next !== getEventOverlap(key)) toggleEventOverlap(key); }} />
      {editable && (
        <GlassButton variant="primary" disabled={saving || !title.trim()} onClick={() => void save()} className="w-full min-h-[44px]!">
          {saving ? 'جارٍ الحفظ...' : 'حفظ التفاصيل'}
        </GlassButton>
      )}
    </div>
  );
};
