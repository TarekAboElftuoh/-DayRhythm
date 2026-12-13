import React from 'react';
import { MapPin, MessageSquare, Search } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import type { AssistantMode } from './types';

const MODE_EMPTY_STATE: Record<AssistantMode, { icon: typeof MessageSquare; title: string }> = {
  chat: {
    icon: MessageSquare,
    title: 'ابدأ محادثة لإدارة جدولك ومهامك وأدويتك',
  },
  maps: {
    icon: MapPin,
    title: 'ابحث عن أقرب مسجد أو صيدلية أو مكان حول موقعك',
  },
  search: {
    icon: Search,
    title: 'ابحث عن الطقس أو المواقيت أو أي معلومة مع مصادرها',
  },
};

export const ChatEmptyState: React.FC<{ mode: AssistantMode }> = ({ mode }) => {
  const { icon, title } = MODE_EMPTY_STATE[mode];
  return (
    <div className="my-auto flex flex-1 items-center justify-center px-4 py-8">
      <EmptyState icon={icon} title={title} />
    </div>
  );
};
