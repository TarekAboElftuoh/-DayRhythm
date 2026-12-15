import React from 'react';
import { Droplets, Sun, Calendar, SquareCheckBig } from 'lucide-react';
import type {
  GeoLocation,
  MedicationItem,
  DynamicHabit,
  ScheduleBlock,
  TravelDeferrableCategory,
  TravelDurationMode,
  TravelState,
} from '../../types/dayrhythm';

/** Vaul content guard: only a tap on the drawer's own backdrop may dismiss, never one on a layer portaled above it. */
export function keepOpenUnlessOverlayTap(e: CustomEvent<{ originalEvent: PointerEvent }>): void {
  const target = e.detail.originalEvent.target;
  if (!(target instanceof Element) || !target.closest('[data-vaul-overlay]')) e.preventDefault();
}

export { useIsMobileViewport } from '../../hooks/useIsMobileViewport';

export interface TravelModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  travelState: TravelState;
  scheduleBlocks: ScheduleBlock[];
  medications?: MedicationItem[];
  habits?: DynamicHabit[];
  currentLocation?: GeoLocation;
  adhanLeadMinutes?: number;
  todayIso?: string;
  onApplyTravel: (nextState: TravelState) => void;
  onDisableTravel: () => void;
}

export const CATEGORY_ITEMS: ReadonlyArray<{
  id: TravelDeferrableCategory;
  labelAr: string;
  descAr: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'water', labelAr: 'الماء', descAr: 'تنبيهات أكواب الماء', Icon: Droplets },
  { id: 'sunlight', labelAr: 'الأشعة المفيدة', descAr: 'جلسات التعرّض للشمس', Icon: Sun },
  { id: 'calendar', labelAr: 'التقويم', descAr: 'مواعيد تقويم Google', Icon: Calendar },
  { id: 'tasks', labelAr: 'المهام', descAr: 'مهام Google المجدولة', Icon: SquareCheckBig },
];

export const DURATION_CHIPS: ReadonlyArray<{ id: TravelDurationMode; label: string }> = [
  { id: 'until_return', label: 'مفتوح حتى العودة' },
  { id: '1d', label: 'يوم' },
  { id: '2d', label: 'يومان' },
  { id: '7d', label: 'أسبوع' },
  { id: '14d', label: 'أسبوعان' },
  { id: 'custom_date', label: 'تاريخ محدد' },
];

export { addDaysIso, normalizeDurationMode } from '../../engines/schedule/travelPause';
