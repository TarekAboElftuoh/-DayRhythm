import { X } from 'lucide-react';
import { GlassButton } from './GlassButton';
import { useTr } from '../../engines/i18nLive';

export function ModalCloseButton({ onClose }: { onClose: () => void }) {
  const tr = useTr();
  return (
    <GlassButton
      variant="ghost"
      size="icon"
      className="ms-auto -me-2.5 size-11 shrink-0 focus-visible:-outline-offset-4"
      aria-label={tr('إغلاق', 'Close')}
      onClick={onClose}
    >
      <X className="size-5" strokeWidth={1.75} aria-hidden="true" />
    </GlassButton>
  );
}
