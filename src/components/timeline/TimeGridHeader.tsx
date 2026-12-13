import React from 'react';
import type { AppLanguage } from '../../types/dayrhythm';

interface TimeGridHeaderProps {
  language: AppLanguage;
  showBackgroundEvents?: boolean;
  backgroundCount?: number;
  onToggleBackgroundEvents?: () => void;
}

// The enclosing grid supplies its accessible label. View tools live in the schedule bar.
export const TimeGridHeader: React.FC<TimeGridHeaderProps> = () => null;
