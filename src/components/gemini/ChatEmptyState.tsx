import React from 'react';
import { MessageSquare } from 'lucide-react';
import type { AiProviderMode } from '../../ai/providerMode';
import { EmptyState } from '../ui/EmptyState';

export const ChatEmptyState: React.FC<{ engine: AiProviderMode }> = ({ engine }) => (
  <div className="my-auto flex flex-1 items-center justify-center px-4 py-8">
    <EmptyState
      icon={MessageSquare}
      title={engine === 'local' ? 'أوامر سريعة لجدولك ومهامك ومائك، من غير إنترنت' : 'رتّب يومك، اسأل عن معلومة، أو دوّر على مكان قريب'}
    />
  </div>
);
