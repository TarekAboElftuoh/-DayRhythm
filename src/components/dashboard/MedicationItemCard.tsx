import React, { useState } from 'react';
import type { ResolveMedicationDosesOptions } from '../../engines/rhythm/medicationSchedule';
import type { MedicationItem, TravelState } from '../../types/dayrhythm';
import { MedRow } from '../medications/card/MedRow';
import { buildMedRowModel, type MedDay } from './medCardModel';

export interface MedicationItemCardProps {
  medications: MedicationItem[];
  days: ReadonlyArray<MedDay>;
  fallbackCtx: ResolveMedicationDosesOptions;
  nowMin: number;
  timeZone?: string;
  travelState?: TravelState;
  onToggleMedication: (id: string, doseTime24?: string) => void;
  onToggleMedicationDate: (id: string, dateIso: string) => void;
  onEditMedication: (id: string) => void;
  /** Opens the existing 2-step delete modal. */
  onRequestDelete: (med: MedicationItem) => void;
}

/** One MedRow per medication; only one row is expanded at a time. */
export const MedicationItemCard = React.memo(function MedicationItemCard({
  medications, days, fallbackCtx, nowMin, timeZone, travelState,
  onToggleMedication, onToggleMedicationDate, onEditMedication, onRequestDelete,
}: MedicationItemCardProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      {medications.map((med) => {
        const row = buildMedRowModel({ med, days, fallbackCtx, nowMin, travelState, timeZone });
        return (
          <MedRow
            key={med.id}
            name={med.name}
            subtitle={row.subtitle}
            badgeState={row.badgeState}
            takenToday={row.takenToday}
            isExpanded={expandedId === med.id}
            onToggleExpand={() => setExpandedId((cur) => (cur === med.id ? null : med.id))}
            onTake={() => onToggleMedication(med.id)}
            todayDoses={row.todayDoses}
            onToggleDose={(doseId) => onToggleMedication(med.id, doseId)}
            weekCells={row.weekCells}
            onToggleWeekDay={(dateIso) => onToggleMedicationDate(med.id, dateIso)}
            stock={row.stock}
            safety={row.safety}
            note={med.doseNote}
            onBuy={() => onEditMedication(med.id)}
            onEdit={() => onEditMedication(med.id)}
            onDelete={() => onRequestDelete(med)}
          />
        );
      })}
    </div>
  );
});
