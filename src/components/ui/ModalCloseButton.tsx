import { X } from 'lucide-react';
import { GlassButton } from './GlassButton';

export function ModalCloseButton({ onClose }: { onClose: () => void }) {
  return (
    <GlassButton
      variant="ghost"
      size="icon"
      className="dr-press--chip ms-auto size-11 shrink-0 focus-visible:-outline-offset-4"
      aria-label="إغلاق"
      onClick={onClose}
    >
      <X className="size-5" strokeWidth={1.75} aria-hidden="true" />
    </GlassButton>
  );
}
