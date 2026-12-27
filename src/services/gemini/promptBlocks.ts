import type { ChatRequestPayload } from './config';

const DUP_SECTION_RE = /(?:^|\n)===[^\n]*(?:نوافذ الفراغ|ذاكرة المستخدم|LIVE_STATE|الأحداث القادمة)[^\n]*===[\s\S]*?(?=\n===|$)/g;

function compactProfileContext(raw: string | undefined, cap: number): string {
  if (!raw) return '';
  return raw.replace(DUP_SECTION_RE, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, cap);
}

export function promptContext(payload: ChatRequestPayload, lean: boolean): string {
  const profile = compactProfileContext(payload.contextSummary, lean ? 400 : 800);
  // Keep learned examples in their own block outside the profile slice (D5).
  const learned = payload.learnedContext?.trim().slice(0, lean ? 600 : 1000);
  if (profile && learned) return `${profile}\n\n=== الأسلوب والأمثلة ===\n${learned}`;
  return learned ? `=== الأسلوب والأمثلة ===\n${learned}` : profile;
}
