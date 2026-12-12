import React from 'react';
import { eventSheetTokens } from './eventSheetTokens';

export interface EventSheetLayoutProps {
  titleId?: string;
  header: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  onDragHandlePointerDown?: React.PointerEventHandler<HTMLDivElement>;
  className?: string;
}

/**
 * Shared flex-column sheet frame (fixed header + mobile drag handle, scrollable body, sticky footer).
 * Intentionally renders no backdrop and registers no back-press handler; host modals own those.
 */
export const EventSheetLayout: React.FC<EventSheetLayoutProps> = ({
  titleId,
  header,
  footer,
  children,
  onDragHandlePointerDown,
  className = '',
}) => (
  <div
    dir="rtl"
    aria-labelledby={titleId}
    className={`${eventSheetTokens.panel} ${className}`.trim()}
  >
    <div
      className="flex h-8 shrink-0 touch-none items-center justify-center sm:hidden"
      aria-hidden="true"
      onPointerDown={onDragHandlePointerDown}
    >
      <div className="h-1 w-10 rounded-full bg-[var(--border-active)]" />
    </div>
    <div className={eventSheetTokens.header}>{header}</div>
    <div className={eventSheetTokens.body}>{children}</div>
    {footer && <div className={eventSheetTokens.footer}>{footer}</div>}
  </div>
);
