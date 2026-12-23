/** Engine failures as typed codes, plus the Arabic line that says what actually went wrong. */
export class LocalLlmError extends Error {
  constructor(readonly code: string) {
    super(`local llm: ${code}`);
    this.name = 'LocalLlmError';
  }
}

const NOT_READY = 'حزمة المساعد المحلي مش جاهزة على الجهاز. افتح الإعدادات ← المساعد المحلي ونزّلها أو افحصها.';
const LOAD_FAILED = 'المساعد المحلي ما قدرش يحمّل الموديل. غالبًا الرام مش مكفية: اقفل برامج تقيلة وجرّب تاني.';
const TIMED_OUT = 'المساعد المحلي أخد وقت أطول من اللازم ووقف. جرّب تاني برسالة أقصر.';
const STOPPED = 'الرد المحلي وقف في النص. ابعت الرسالة تاني.';

const TEXTS: Record<string, string> = {
  pack_not_ready: NOT_READY,
  pack_unavailable: NOT_READY,
  engine_unavailable: 'محرك المساعد المحلي ما اشتغلش على الجهاز. افحص الحزمة من الإعدادات أو اقفل التطبيق وافتحه تاني.',
  bridge_unavailable: 'التطبيق مش واصل بمحرك المساعد المحلي. اقفله وافتحه تاني.',
  model_load_failed: LOAD_FAILED,
  start_timeout: 'الموديل المحلي أخد وقت طويل في التحميل. استنى شوية وجرّب تاني.',
  engine_crashed: 'محرك المساعد المحلي وقف فجأة، غالبًا بسبب الرام. اقفل برامج تقيلة وجرّب تاني.',
  timeout: TIMED_OUT,
  busy: 'المساعد المحلي لسه بيرد على رسالة تانية. استنى ثواني وجرّب تاني.',
  alarm_active: 'المنبه شغال دلوقتي. اقفله الأول وابعت الرسالة تاني.',
  context_length: 'الرسالة طويلة على المساعد المحلي. اختصرها وابعتها تاني.',
  aborted: STOPPED,
  empty: 'المساعد المحلي رجّع رد فاضي. ابعت الرسالة تاني.',
};

export function localErrorText(error: unknown): string {
  const code = error instanceof LocalLlmError ? error.code : 'unknown';
  return Object.hasOwn(TEXTS, code) ? TEXTS[code] : `حصل عطل في محرك المساعد المحلي (${code}). جرّب تاني.`;
}
