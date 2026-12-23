import React from 'react';
import { MessageSquare } from 'lucide-react';
import { checkDay } from '../../ai/insights/dayCheck';
import { getEventOverlap } from '../../engines/rhythm/eventOverlapPrefs';
import { trueNowMs } from '../../engines/trueClock';
import { loadRolloverMode } from '../dashboard/rolloverMode';
import { EmptyState } from '../ui/EmptyState';
import { DayCheckCard } from './DayCheckCard';
import type { ChatEmptyStateProps } from './types';

export const ChatEmptyState: React.FC<ChatEmptyStateProps> = ({ dayInsights }) => {
  const input = dayInsights && {
    ...dayInsights, rolloverMode: loadRolloverMode(), allowsEventOverlap: getEventOverlap,
  };
  return (
    <div dir="rtl" className="my-auto flex flex-col items-center justify-center px-4 py-4">
      <EmptyState
        icon={MessageSquare}
        title="رتّب يومك، اسأل عن معلومة، أو دوّر على مكان قريب"
      />
      {input && <DayCheckCard key={input.day.dateIso} input={input} check={checkDay(input, new Date(trueNowMs()))} />}
    </div>
  );
};
