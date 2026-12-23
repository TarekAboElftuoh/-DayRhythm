import React from 'react';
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
  return (
    <MedSheetShell open={open} title={name} subtitle={subtitle} onClose={onClose} className="lg:max-w-md!">
      <div className="lg:col-span-2 min-w-0">
        <MedRowDetail {...detail} buyLabel={buyLabel} className="border-t-0 px-0! py-0!" />
      </div>
    </MedSheetShell>
  );
};
