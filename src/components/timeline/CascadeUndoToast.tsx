import React from 'react';
import { haptic } from '../../services/hapticBridge';
import { UndoPill } from '../ui/UndoPill';

export interface CascadeUndoToastState {
  readonly movedCount: number;
  readonly overflowCount: number;
}

/** Lives in the shared undo dock, so an alert card never covers it. */
export const CascadeUndoToast: React.FC<{ undoToast: CascadeUndoToastState | null; onUndo: () => void }> = ({ undoToast, onUndo }) => (
  <UndoPill
    id={undoToast ? `cascade-${undoToast.movedCount}-${undoToast.overflowCount}` : null}
    label={undoToast && (
      <>
        تمت إزاحة <bdi dir="ltr">{undoToast.movedCount}</bdi>
        {undoToast.overflowCount > 0 && <> · فائض <bdi dir="ltr">{undoToast.overflowCount}</bdi></>}
      </>
    )}
    onUndo={() => { haptic('click'); onUndo(); }}
  />
);
