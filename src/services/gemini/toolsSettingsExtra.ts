const session = {
  type: 'OBJECT',
  properties: { enabled: { type: 'BOOLEAN' }, autoDuration: { type: 'BOOLEAN' }, customMinutes: { type: 'INTEGER', description: '1 إلى 60.' } },
};

/** Extra `update_app_settings.patch` keys (P1.6b), merged in toolsSettings.ts. */
export const EXTRA_SETTINGS_PROPERTIES = {
  sunlightSettings: {
    type: 'OBJECT',
    description: 'إعدادات التعرض للشمس؛ أرسل المطلوب تغييره فقط.',
    properties: {
      enabled: { type: 'BOOLEAN' },
      leadMinutes: { type: 'INTEGER', description: 'التنبيه قبل الجلسة (0 إلى 15).' },
      skinTone: { type: 'STRING', enum: ['fair', 'wheat', 'dark'] },
      exposureMode: { type: 'STRING', enum: ['auto', 'face_hands', 'arms_light'] },
      sessions: { type: 'OBJECT', properties: { morning: session, noon: session, evening: session } },
    },
  },
  enableWakeAlarm: { type: 'BOOLEAN', description: 'منبه الاستيقاظ اليومي.' },
  workDayNapPolicy: { type: 'STRING', enum: ['nap_25', 'skip', 'after_work'], description: 'قيلولة أيام العمل.' },
  sunnahNapMin: { type: 'INTEGER', description: '0 (إيقاف) أو 20.' },
  habitPause: {
    type: 'OBJECT',
    description: 'إيقاف مؤقت للعادات. kind=none لإنهاء الإيقاف.',
    properties: {
      kind: { type: 'STRING', enum: ['travel', 'illness', 'fasting', 'rest', 'none'] },
      startDate: { type: 'STRING', description: 'YYYY-MM-DD' },
      endDate: { type: 'STRING', description: 'YYYY-MM-DD' },
    },
    required: ['kind'],
  },
  ringPauseSeconds: { type: 'NUMBER', description: 'ثوانٍ بين الرنات (1 إلى 6).' },
  vibrateSoundFamilies: {
    type: 'ARRAY',
    description: 'القائمة الكاملة للتنبيهات التي يظل لها صوت في وضع الاهتزاز.',
    items: { type: 'STRING', enum: ['wake', 'fajr', 'prayer', 'medication', 'water', 'sleep', 'pomodoro', 'meeting', 'charge', 'urgent', 'general'] },
  },
  timelineView: { type: 'STRING', enum: ['grid', 'list'] },
  showSystemEvents: { type: 'BOOLEAN' },
};
