import React from 'react';
import { PillGroup } from '../../ui/scrub/PillGroup';

const REFILL_DAY_OPTIONS = [1, 2, 3, 5, 7, 14].map((days) => ({
  id: days,
  label: `${days} ي`,
}));

export interface RefillAlertPickerProps {
  value: number;
  onChange: (days: number) => void;
  layoutId?: string;
  className?: string;
}

/**
 * Single unified PillGroup for refill alert threshold in days [1, 2, 3, 5, 7, 14].
 */
export const RefillAlertPicker: React.FC<RefillAlertPickerProps> = ({
  value,
  onChange,
  layoutId = 'med-refill-alert-days',
  className = '',
}) => (
  <PillGroup
    options={REFILL_DAY_OPTIONS}
    value={value}
    onChange={onChange}
    layoutId={layoutId}
    label="تنبيه قبل النفاد"
    className={className}
  />
);
