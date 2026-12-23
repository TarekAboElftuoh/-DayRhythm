import React from 'react';
import { MessageSquare } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';

export const ChatEmptyState: React.FC = () => (
  <div className="my-auto flex flex-1 items-center justify-center px-4 py-8">
    <EmptyState
      icon={MessageSquare}
      title="رتّب يومك، اسأل عن معلومة، أو دوّر على مكان قريب"
    />
  </div>
);
