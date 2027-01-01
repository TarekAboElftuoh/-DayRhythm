import { useState } from 'react';
import { CalendarDays, ChevronDown, Moon, Package, Pill, Settings2, StickyNote, Timer, type LucideIcon } from 'lucide-react';
import { ARABIC_WEEKDAYS, formatDurationAr } from '../../../engines/rhythm/constants';
import { DayPaintRow } from '../../dashboard/medForm/WeekdayFastingControls';
import { CHOICE, CHOICE_OFF, CHOICE_ON } from '../../ui/choiceStyles';
import { GlassButton } from '../../ui/GlassButton';
import { NumberScrub } from '../../ui/scrub/NumberScrub';
import { DoseAmountField, FreeNoteField } from './DoseNoteFields';
import { formatAmount, parseDoseNote } from './doseNote';
import { FASTING_LABEL, FastingPolicyPicker } from './FastingPolicyPicker';
import { FormSection } from './FormSection';
import { parseMinimumDoseInterval, parseStock } from './medDraft';
import { MedFormSmart } from './MedFormSmart';
import type { MedDraftForm } from './useMedDraft';

type DetailId = 'amount' | 'days' | 'stock' | 'fasting' | 'gap' | 'note';
interface Detail { id: DetailId; label: string; Icon: LucideIcon; /** Shown in place of the label once it is set. */ set: string }

const BOX = 'rounded-xl border border-hairline bg-well p-3';
const digits = (text: string) => text.split(/(\d+(?:\.\d+)?)/).map((part, i) => (i % 2 ? <bdi key={i} dir="ltr">{part}</bdi> : part));

function daysLabel(days: readonly number[]): string {
  if (!days.length) return '';
  if (days.length > 2) return days.length === 7 ? 'كل الأيام' : `${days.length} أيام`;
  return ARABIC_WEEKDAYS.filter((day) => days.includes(day.id)).map((day) => day.fullAr).join('، ');
}

function detailsOf({ draft }: MedDraftForm): Detail[] {
  const { amount, unit, note } = parseDoseNote(draft.doseNote);
  const stock = parseStock(draft.remainingDoses);
  const gap = parseMinimumDoseInterval(draft.minimumDoseIntervalMinutes);
  return [
    { id: 'amount', label: 'الجرعة', Icon: Pill, set: amount === null ? '' : `${formatAmount(amount)} ${unit}` },
    { id: 'days', label: 'الأيام', Icon: CalendarDays, set: daysLabel(draft.daysOfWeek) },
    { id: 'stock', label: 'المخزون', Icon: Package, set: stock < 0 ? '' : `${stock} جرعة` },
    { id: 'fasting', label: 'الصيام', Icon: Moon, set: draft.fastingPolicy === 'auto-nearest' ? '' : FASTING_LABEL[draft.fastingPolicy] },
    { id: 'gap', label: 'أقل فاصل', Icon: Timer, set: gap === null ? '' : `فاصل ${formatDurationAr(gap)}` },
    { id: 'note', label: 'ملاحظة', Icon: StickyNote, set: note },
  ];
}

function DetailPanel({ id, form, focusStock }: { id: DetailId; form: MedDraftForm; focusStock: boolean }) {
  const { draft } = form;
  const changeNote = (next: string) => form.changeField('doseNote', next);
  switch (id) {
    case 'amount': return <div className={BOX}><DoseAmountField value={draft.doseNote} onChange={changeNote} /></div>;
    case 'note': return <div className={BOX}><FreeNoteField value={draft.doseNote} onChange={changeNote} /></div>;
    case 'stock': return <MedFormSmart form={form} focusStock={focusStock} />;
    case 'fasting': return <FastingPolicyPicker form={form} />;
    case 'days': return (
      <div className={`${BOX} grid gap-2`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-bold text-ink">أيام التكرار</h3>
          <GlassButton size="sm" aria-pressed={!draft.daysOfWeek.length} variant={draft.daysOfWeek.length ? 'pill' : 'pill-active'}
            onClick={() => form.changeField('daysOfWeek', [])}>كل يوم</GlassButton>
        </div>
        <DayPaintRow days={draft.daysOfWeek} setDays={(next) => form.updateDraft((previous) => ({
          ...previous, daysOfWeek: typeof next === 'function' ? next(previous.daysOfWeek) : next,
        }))} />
      </div>
    );
    case 'gap': return (
      <div className={`${BOX} grid gap-2`}>
        <h3 className="text-[13px] font-bold text-ink">أقل فاصل حسب الوصفة</h3>
        <NumberScrub min={0} max={2880} step={5} value={Number(draft.minimumDoseIntervalMinutes) || 0} label="الفاصل بين الجرعات" unit="دقيقة"
          onChange={(n) => form.changeField('minimumDoseIntervalMinutes', n ? String(n) : '')} />
      </div>
    );
  }
}

/** Everything optional, folded. A detail that is set shows its value even while folded. */
export function MedDetails({ form, focusStock = false, onAskGemini }: { form: MedDraftForm; focusStock?: boolean; onAskGemini: () => void }) {
  const [open, setOpen] = useState(focusStock);
  const [panel, setPanel] = useState<DetailId | null>(focusStock ? 'stock' : null);
  const details = detailsOf(form);
  const summary = details.map((d) => d.set).filter(Boolean).join(' · ');
  return (
    <div className="min-w-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="dr-press flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2 text-start text-[13px] font-semibold text-[var(--dr-ink-on-wash)]">
        <Settings2 aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
        <span className="shrink-0">تفاصيل اختيارية</span>
        {!open && summary && <span className="min-w-0 truncate font-medium text-[var(--text-muted)]">{digits(summary)}</span>}
        <ChevronDown aria-hidden="true" strokeWidth={1.75}
          className={`size-4 shrink-0 text-[var(--text-muted)] motion-safe:transition-transform motion-safe:duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <FormSection show={open}>
        <div className="pt-1">
          <div role="group" aria-label="تفاصيل اختيارية" className="flex flex-wrap gap-2">
            {details.map(({ id, label, Icon, set }) => (
              <button key={id} type="button" aria-expanded={panel === id} aria-label={set ? `${label}: ${set}` : label}
                onClick={() => setPanel((current) => (current === id ? null : id))}
                className={`${CHOICE} focus-visible:-outline-offset-2 inline-flex max-w-full items-center gap-1.5 px-3 ${set || panel === id ? CHOICE_ON : CHOICE_OFF}`}>
                <Icon aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
                <span className="max-w-[160px] truncate">{set ? digits(set) : label}</span>
              </button>
            ))}
            <button type="button" onClick={onAskGemini}
              className="dr-press min-h-11 cursor-pointer px-1 text-[13px] font-semibold text-[var(--dr-ink-on-wash)]">
              اسأل <bdi dir="ltr">Gemini</bdi>
            </button>
          </div>
          <FormSection show={panel !== null} view={panel ?? 'none'}>
            {panel && <div className="pt-2"><DetailPanel id={panel} form={form} focusStock={focusStock} /></div>}
          </FormSection>
        </div>
      </FormSection>
    </div>
  );
}
