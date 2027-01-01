import { useEffect, useRef } from 'react';
import { CHOICE_OFF, CHOICE_ON } from '../../ui/choiceStyles';
import { FormSection } from './FormSection';
import type { MedPresetId } from './medPresets';
import type { DoseSchedule } from './useDoseSchedule';

const PRESETS: ReadonlyArray<{ id: MedPresetId; emoji: string; label: string; hint: string }> = [
  { id: 'once', emoji: '☀️', label: 'مرة يومياً', hint: 'موعد واحد' },
  { id: 'twice', emoji: '🌗', label: 'مرتين يومياً', hint: 'صباحاً ومساءً' },
  { id: 'every8', emoji: '🕗', label: 'كل 8 ساعات', hint: '3 جرعات في اليوم' },
  { id: 'prayers', emoji: '🕌', label: 'مع الصلوات', hint: 'تتبع الأذان كل يوم' },
  { id: 'sleep', emoji: '🌙', label: 'قبل النوم', hint: 'تتبع موعد نومك' },
  { id: 'custom', emoji: '✍️', label: 'مخصّص', hint: 'حتى 6 مواعيد' },
];

const CARD = 'dr-press flex min-h-[60px] w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-2 text-start transition-colors duration-200 ease-out focus-visible:-outline-offset-2';
const digits = (text: string) => text.split(/(\d+)/).map((part, i) => (i % 2 ? <bdi key={i} dir="ltr">{part}</bdi> : part));

function PresetText({ preset }: { preset: (typeof PRESETS)[number] }) {
  return (
    <>
      <span aria-hidden="true" className="text-xl leading-none">{preset.emoji}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-6 text-ink">{digits(preset.label)}</span>
        <span className="block text-[13px] font-normal leading-[18px] text-[var(--text-muted)]">{digits(preset.hint)}</span>
      </span>
    </>
  );
}

/** Six schedule cards that fold into the chosen one. */
export function PresetPicker({ schedule }: { schedule: DoseSchedule }) {
  const { preset, picking, choosePreset, openPicker } = schedule;
  const chosen = PRESETS.find((p) => p.id === preset);
  const open = picking || !chosen;
  const box = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;
    // The pressed card is gone: keep the focus inside the sheet.
    box.current?.querySelector<HTMLElement>(`[data-preset-view="${open ? 'all' : 'one'}"] button`)?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div ref={box} className="min-w-0">
      <FormSection view={open ? 'all' : 'one'}>
        {open ? (
          <div data-preset-view="all" role="group" aria-label="كيف تأخذه؟" className="grid gap-2">
            <h3 className="text-[13px] font-bold text-ink">كيف تأخذه؟</h3>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" aria-pressed={p.id === preset} onClick={() => choosePreset(p.id)}
                  className={`${CARD} ${p.id === preset ? CHOICE_ON : CHOICE_OFF}`}>
                  <PresetText preset={p} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div data-preset-view="one">
            <button type="button" aria-label={`${chosen.label}، تغيير`} onClick={openPicker} className={`${CARD} ${CHOICE_ON}`}>
              <PresetText preset={chosen} />
              <span className="shrink-0 text-[13px] font-bold text-[var(--dr-ink-on-wash)]">تغيير</span>
            </button>
          </div>
        )}
      </FormSection>
    </div>
  );
}
