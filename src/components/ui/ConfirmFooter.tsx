import type { ReactNode } from 'react';
import { GlassActionButton, type GlassActionButtonProps, type GlassActionStatus } from './GlassActionButton';
import { GlassButton } from './GlassButton';
import { tr } from '../../engines/i18nLive';

export interface ConfirmFooterProps {
  onCancel: () => void;
  cancelLabel?: ReactNode;
  onConfirm: () => void;
  /** Explicit Arabic verbs: what the button will do, and what it is doing. */
  labels: GlassActionButtonProps['labels'];
  status?: GlassActionStatus;
  tone: 'primary' | 'danger';
  disabled?: boolean;
}

/** Confirm-dialog footer: Cancel first (right in RTL), then the explicit verb. */
export function ConfirmFooter({
  onCancel, cancelLabel = tr('إلغاء', 'Cancel'), onConfirm, labels, status = 'idle', tone, disabled,
}: ConfirmFooterProps) {
  return (
    <div className="flex items-center gap-2">
      <GlassButton disabled={status === 'pending'} onClick={onCancel} className="min-w-11 shrink-0">
        {cancelLabel}
      </GlassButton>
      <GlassActionButton
        variant={tone}
        status={status}
        labels={labels}
        disabled={disabled}
        onClick={onConfirm}
        className="min-w-0 flex-1"
      />
    </div>
  );
}
