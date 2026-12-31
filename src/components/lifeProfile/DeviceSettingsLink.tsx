import React from 'react';
import { ChevronLeft, SlidersHorizontal } from 'lucide-react';

/** Row that leaves Settings for the page of device-only options. */
export const DeviceSettingsLink: React.FC<{ label: string; onOpen: () => void }> = ({ label, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="dr-press flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border border-hairline bg-well px-4 text-ink text-start cursor-pointer"
  >
    <span className="flex items-center gap-2 text-sm font-semibold">
      <SlidersHorizontal strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
    <ChevronLeft strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
  </button>
);
