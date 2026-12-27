import type { AssistantMode, LaneOverride } from './types';

export type EngineTone = 'ok' | 'busy' | 'off';
export interface GeminiLink {
  online: boolean;
  checking: boolean;
  connected: boolean;
  status?: 'online' | 'degraded' | 'offline' | 'checking' | 'no_key';
  hasKey?: boolean;
}

export const OFFLINE_REPLY = 'مفيش إنترنت دلوقتي. لما الاتصال يرجع ابعته تاني.';

/** One line under the title. Offline skips the probe, so the last known Gemini status says nothing. */
export function engineStatus(link: GeminiLink): { tone: EngineTone; text: string } {
  if (link.status === 'no_key' || link.hasKey === false) return { tone: 'off', text: 'أضف مفتاح Gemini من الإعدادات' };
  if (!link.online) return { tone: 'off', text: 'مفيش إنترنت' };
  if (link.checking) return { tone: 'busy', text: 'جارٍ فحص الاتصال بـ Gemini' };
  if (link.status === 'degraded') return { tone: 'busy', text: 'Gemini مزدحم مؤقتاً' };
  return link.connected ? { tone: 'ok', text: 'Gemini متصل' } : { tone: 'off', text: 'Gemini غير متصل' };
}

export function composerPlaceholder(lane: LaneOverride | null): string {
  if (lane === 'maps') return 'بتدوّر على مكان إيه؟';
  return lane === 'search' ? 'عايز تعرف عن إيه؟' : 'اسأل Gemini…';
}

export function pendingStatus(lane: AssistantMode): string {
  if (lane === 'maps') return 'جارٍ البحث في الخرائط حول موقعك';
  return lane === 'search' ? 'جارٍ البحث عن إجابة' : 'جارٍ إعداد الرد وفق إعداداتك وذاكرتك';
}
