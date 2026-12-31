import React from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import type { BackgroundGridItem } from './types';
import { SystemCapsule } from './SystemCapsule';

/** A system pill inside a user card. Positioned relative to the card, so it moves with it. */
export interface DockedSystemView {
  key: string;
  item: BackgroundGridItem;
  relTopPx: number;
  isNow: boolean;
}

export const DockedSystemPills: React.FC<{ pills?: DockedSystemView[]; language: AppLanguage }> = ({ pills, language }) => (
  <>
    {pills?.map((d) => (
      <SystemCapsule
        key={d.key} item={d.item} isNow={d.isNow} language={language}
        style={{ top: `${Math.max(2, d.relTopPx - 1)}px`, insetInlineEnd: '5px', maxWidth: '50%', zIndex: 10 }}
      />
    ))}
  </>
);
