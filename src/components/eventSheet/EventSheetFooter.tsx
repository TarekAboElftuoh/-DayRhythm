import React from 'react';
import { GlassButton } from '../ui/GlassButton';

export interface EventSheetFooterProps {
  primaryLabel: React.ReactNode;
  onPrimary: () => void;
  disabled?: boolean;
  busy?: boolean;
  onCancel: () => void;
  cancelLabel?: string;
}

/** Standard sticky footer pair: full-width primary action plus 44px cancel button. */
export const EventSheetFooter: React.FC<EventSheetFooterProps> = ({
  primaryLabel,
  onPrimary,
  disabled = false,
  busy = false,
  onCancel,
  cancelLabel = 'إلغاء',
}) => (
  <div className="flex items-center gap-2">
    <GlassButton
      variant="primary"
      disabled={disabled || busy}
      onClick={onPrimary}
      className="min-h-11 min-w-0 flex-1"
    >
      <span>{primaryLabel}</span>
    </GlassButton>
    <GlassButton
      disabled={busy}
      onClick={onCancel}
      className="min-h-11 min-w-11 shrink-0 px-4"
    >
      {cancelLabel}
    </GlassButton>
  </div>
);
