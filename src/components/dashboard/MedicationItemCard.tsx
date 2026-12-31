import React, { Suspense, lazy, useState } from 'react';
import { m, useReducedMotion } from 'framer-motion';
import type { ResolveMedicationDosesOptions } from '../../engines/rhythm/medicationSchedule';
import type { MedicationItem, TravelState } from '../../types/dayrhythm';
import { useDeferredSheet } from '../ui/useDeferredSheet';
import { MedRow } from '../medications/card/MedRow';
import { buildMedRowModel, type MedDay, type MedRowModel } from './medCardModel';

const loadMedDetailSheet = () => import('../medications/card/MedDetailSheet').then((m) => ({ default: m.MedDetailSheet }));
const MedDetailSheet = lazy(loadMedDetailSheet);

export interface MedicationItemCardProps {
  medications: MedicationItem[];
  days: ReadonlyArray<MedDay>;
  fallbackCtx: ResolveMedicationDosesOptions;
  nowMin: number;
  timeZone?: string;
  travelState?: TravelState;
  onToggleMedication: (id: string, doseTime24?: string) => void;
  onToggleMedicationDate: (id: string, dateIso: string) => void;
  onEditMedication: (id: string, section?: 'stock') => void;
  /** Opens the existing 2-step delete modal. */
  onRequestDelete: (med: MedicationItem) => void;
}

/** Due first, then upcoming, then settled. */
const rank = (row: MedRowModel): number =>
  row.takenToday || row.badgeState === 'skipped' ? 2 : row.badgeState === 'due' ? 0 : 1;

/** One MedRow per medication; details open in a sheet. */
export const MedicationItemCard = React.memo(function MedicationItemCard({
  medications, days, fallbackCtx, nowMin, timeZone, travelState,
  onToggleMedication, onToggleMedicationDate, onEditMedication, onRequestDelete,
}: MedicationItemCardProps) {
  const reduced = !!useReducedMotion();
  const [open, setOpen] = useState(false);
  // Kept after closing so the sheet can animate out with its content.
  const [shownId, setShownId] = useState<string | null>(null);
  const rows = medications
    .map((med) => ({ med, row: buildMedRowModel({ med, days, fallbackCtx, nowMin, travelState, timeZone }) }))
    .sort((a, b) => rank(a.row) - rank(b.row));
  const shown = rows.find((r) => r.med.id === shownId);
  const mountDetailSheet = useDeferredSheet(loadMedDetailSheet, Boolean(shown && open));
  const closeThen = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div className="grid gap-2.5">
      {rows.map(({ med, row }) => (
        <m.div key={med.id} layout={reduced ? false : 'position'}
          transition={{ layout: { duration: 0.2, ease: 'easeOut' } }}>
          <MedRow
            name={med.name}
            row={row}
            onOpen={() => { setShownId(med.id); setOpen(true); }}
            onStock={() => onEditMedication(med.id, 'stock')}
            onToggle={(doseKey) => onToggleMedication(med.id, doseKey)}
          />
        </m.div>
      ))}
      {shown && mountDetailSheet && (
        <Suspense fallback={null}>
          <MedDetailSheet
            open={open}
            name={shown.med.name}
            subtitle={shown.row.subtitle}
            onClose={() => setOpen(false)}
            med={shown.med}
            todayIso={days[days.length - 1]?.dateIso ?? ''}
            detail={{
              todayDoses: shown.row.todayDoses,
              onToggleDose: (doseId) => onToggleMedication(shown.med.id, doseId),
              weekCells: shown.row.weekCells,
              onToggleWeekDay: (dateIso) => onToggleMedicationDate(shown.med.id, dateIso),
              stock: shown.row.stock,
              safety: shown.row.safety,
              note: shown.med.doseNote,
              onBuy: shown.row.stock ? closeThen(() => onEditMedication(shown.med.id, 'stock')) : undefined,
              onEdit: closeThen(() => onEditMedication(shown.med.id)),
              onDelete: closeThen(() => onRequestDelete(shown.med)),
            }}
          />
        </Suspense>
      )}
    </div>
  );
});
