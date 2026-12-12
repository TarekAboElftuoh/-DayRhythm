import React from 'react';
import { Plus } from 'lucide-react';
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
      className="flex-1 min-h-11"
    >
      <Plus strokeWidth={2} className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{primaryLabel}</span>
    </GlassButton>
    <GlassButton
      disabled={busy}
      onClick={onCancel}
      className="min-h-11 px-4"
    >
      {cancelLabel}
    </GlassButton>
  </div>
);
