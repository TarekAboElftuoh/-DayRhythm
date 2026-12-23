import type { AiProviderMode } from '../../ai/providerMode';
import type { ProviderUnavailable } from '../../ai/providerRouter';
import type { AssistantMode, LaneOverride } from './types';

export const ENGINE_OPTIONS: ReadonlyArray<{ id: AiProviderMode; label: string }> = [
  { id: 'auto', label: 'تلقائي' },
  { id: 'local', label: 'محلي' },
  { id: 'cloud', label: 'Gemini' },
];

export type EngineTone = 'ok' | 'busy' | 'off';
export interface GeminiLink { online: boolean; checking: boolean; connected: boolean }

/** One line under the title: what answers right now. `localModel` is true only when its gate passed and the pack is ready. */
export function engineStatus(mode: AiProviderMode, link: GeminiLink, localModel: boolean): { tone: EngineTone; text: string } {
  const device = localModel ? 'المساعد المحلي' : 'الأوامر السريعة';
  if (mode === 'local') return { tone: 'ok', text: `${device} على جهازك، من غير إنترنت` };
  // Offline skips the probe, so the last known Gemini status says nothing.
  if (!link.online) return { tone: 'off', text: mode === 'cloud' ? 'مفيش إنترنت' : `مفيش إنترنت، ${device} شغالة` };
  if (link.checking) return { tone: 'busy', text: 'جارٍ فحص الاتصال بـ Gemini' };
  if (mode === 'cloud') return link.connected ? { tone: 'ok', text: 'Gemini متصل' } : { tone: 'off', text: 'Gemini غير متصل' };
  return link.connected
    ? { tone: 'ok', text: `${device} على جهازك، والباقي مع Gemini` }
    : { tone: 'off', text: `Gemini غير متصل، ${device} شغالة` };
}

export function composerPlaceholder(mode: AiProviderMode, lane: LaneOverride | null): string {
  if (lane === 'maps') return 'بتدوّر على مكان إيه؟';
  if (lane === 'search') return 'عايز تعرف عن إيه؟';
  if (mode === 'local') return 'اكتب أمر سريع…';
  return mode === 'cloud' ? 'اسأل Gemini…' : 'اسأل أو اطلب أي حاجة…';
}

export function pendingStatus(mode: AiProviderMode, lane: AssistantMode): string {
  if (mode === 'local') return 'جارٍ التنفيذ على جهازك';
  if (lane === 'maps') return 'جارٍ البحث في الخرائط حول موقعك';
  return lane === 'search' ? 'جارٍ البحث عن إجابة' : 'جارٍ إعداد الرد وفق إعداداتك وذاكرتك';
}

/** Never suggests a pack while its accuracy gate is off: downloading it would change nothing. */
export function unavailableText(
  reason: ProviderUnavailable, turn: { mode: AiProviderMode; lane: AssistantMode; online: boolean; localGate: boolean },
): string {
  if (reason === 'switch-local') return 'مش قادر أوصل لـ Gemini دلوقتي. اختار «محلي» من فوق وكمّل من غير إنترنت.';
  if (turn.mode !== 'local') return 'محتاج إنترنت للطلب ده. الأوامر السريعة زي «شربت كوباية» شغالة من غيره.';
  const next = turn.online ? 'اختار «تلقائي» من فوق وابعته تاني.' : 'لما الإنترنت يرجع، اختار «تلقائي» من فوق وابعته تاني.';
  if (turn.lane === 'maps') return `البحث عن الأماكن محتاج إنترنت. ${next}`;
  if (turn.lane === 'search') return `المعلومة دي محتاجة إنترنت. ${next}`;
  if (reason === 'pack' && turn.localGate) return `نزّل حزمة المساعد المحلي من الإعدادات عشان أرد على ده من غير إنترنت، أو ${next}`;
  return `الوضع المحلي بينفّذ الأوامر السريعة بس، زي «شربت كوباية» و«جدولي النهارده». ${next}`;
}
