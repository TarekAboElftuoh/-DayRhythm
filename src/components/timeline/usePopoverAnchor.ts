import { useId, type CSSProperties } from 'react';

/** Native anchor positioning follows scrolling and resizing through the body portal. */
export function usePopoverAnchor(side: 'block-start' | 'block-end') {
  const id = useId();
  const anchorName = '--popover-' + id.replace(/[^a-z0-9-]/gi, '');
  const anchorStyle: CSSProperties = { anchorName };
  const panelStyle: CSSProperties = {
    position: 'fixed',
    positionAnchor: anchorName,
    positionArea: side + ' span-inline-start',
    positionTryFallbacks: 'flip-block, flip-inline',
    justifySelf: 'end',
  };
  return { anchorStyle, panelStyle };
}
