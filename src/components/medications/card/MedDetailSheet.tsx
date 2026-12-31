import React from 'react';
import { Pill } from 'lucide-react';
import { TITLE_ICON } from '../../ui/choiceStyles';
import type { MedicationItem } from '../../../types/dayrhythm';
import { addDaysUtc, formatArabicShortDate, parseIsoUtc } from '../chartHelpers';
import { MedSheetShell } from '../form/MedSheetShell';
import { MedRowDetail, type MedRowDetailProps, type MedRowStock } from './MedRowDetail';

/** "Buy before" date: the day stock reaches the medication's alert lead. */
export function buyLabelFor(med: MedicationItem, stock: MedRowStock | null | undefined, todayIso: string): string | undefined {
  if (!stock || !todayIso) return undefined;
  const buyIn = Math.floor(stock.daysLeft) - (med.refillAlertDays ?? 3);
  if (buyIn <= 0) return 'اشترِ الآن';
  return `اشترِ قبل ${formatArabicShortDate(addDaysUtc(parseIsoUtc(todayIso), buyIn))}`;
}

export const MedDetailSheet: React.FC<{
  open: boolean;
  name: string;
  subtitle: string;
  onClose: () => void;
  med?: MedicationItem;
  todayIso?: string;
  detail: MedRowDetailProps;
}> = ({ open, name, subtitle, onClose, med, todayIso, detail }) => {
  const buyLabel = detail.buyLabel ?? (med ? buyLabelFor(med, detail.stock, todayIso ?? '') : undefined);
  // A short note ("every 8 hours") reads with the dose count; a long one keeps its own line below.
  const note = detail.note?.trim() ?? '';
  const inline = note.length > 0 && note.length <= 28;
  return (
    <MedSheetShell open={open} title={name} subtitle={inline ? <>{subtitle} · <bdi>{note}</bdi></> : subtitle}
      icon={<Pill className={TITLE_ICON} strokeWidth={1.75} aria-hidden="true" />} onClose={onClose} className="lg:max-w-md!">
      <div className="lg:col-span-2 min-w-0">
        <MedRowDetail {...detail} note={inline ? undefined : detail.note} buyLabel={buyLabel} className="border-t-0 px-0! py-0!" />
      </div>
    </MedSheetShell>
  );
};
