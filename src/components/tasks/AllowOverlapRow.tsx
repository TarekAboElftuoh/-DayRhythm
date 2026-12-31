import React from 'react';
import { LockMergeToggle } from '../dashboard/habitForm/LockMergeToggle';

/** "السماح بالتداخل" for tasks and events: the same switch habits use. Hard locks still apply. */
export const AllowOverlapRow: React.FC<{ checked: boolean; onChange: (next: boolean) => void }> = ({ checked, onChange }) => (
  <LockMergeToggle compact locked={!checked} onChange={(locked) => onChange(!locked)} />
);
