import React from 'react';
import { ChevronLeft, SlidersHorizontal } from 'lucide-react';

/** Row that leaves Settings for the page of device-only options. */
export const DeviceSettingsLink: React.FC<{ label: string; onOpen: () => void }> = ({ label, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="dr-press w-full min-h-[44px] flex items-center justify-between gap-2 border-t border-hairline py-2 text-start text-ink hover:text-[var(--dr-aqua)] transition-colors cursor-pointer"
  >
    <span className="flex items-center gap-2 dr-phone-meta font-semibold">
      <SlidersHorizontal strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
    <ChevronLeft strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
  </button>
);
