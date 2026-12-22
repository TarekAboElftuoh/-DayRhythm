export const PROPOSE_TASK_ACTIONS_TOOL = {
  name: 'propose_task_actions',
  description: 'اقتراح إنشاء أو تعديل أو إتمام أو إعادة فتح أو حذف مهام في Google Tasks API.',
  parameters: {
    type: 'OBJECT',
    properties: {
      summaryAr: { type: 'STRING', description: 'ملخص عربي مختصر للتغييرات المقترحة على مهام Google Tasks.' },
      taskActions: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            operation: { type: 'STRING', description: 'create أو update أو complete أو reopen أو delete' },
            taskId: { type: 'STRING', description: 'معرف المهمة الفعلي في Google Tasks.' },
            taskListId: { type: 'STRING', description: 'معرف قائمة المهام (افتراضياً @default).' },
            title: { type: 'STRING', description: 'عنوان المهمة.' },
            notes: { type: 'STRING', description: 'ملاحظات إضافية للمهمة.' },
            dueDateIso: { type: 'STRING', description: 'تاريخ الاستحقاق بصيغة YYYY-MM-DD.' },
            priority: { type: 'STRING', enum: ['high', 'medium', 'low'] },
            scheduledDate: { type: 'STRING', description: 'يوم التنفيذ على الجدول YYYY-MM-DD.' },
            scheduledTime: { type: 'STRING', description: 'وقت التنفيذ HH:MM.' },
            prayerAnchor: {
              type: 'OBJECT',
              description: 'ربط المهمة بصلاة بدلاً من وقت ثابت.',
              properties: {
                ref: { type: 'STRING', enum: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] },
                edge: { type: 'STRING', enum: ['before', 'after'] },
                offsetMin: { type: 'INTEGER' },
              },
              required: ['ref', 'edge', 'offsetMin'],
            },
            durationMin: { type: 'INTEGER', description: 'المدة بالدقائق.' },
            subtasks: {
              type: 'ARRAY',
              description: 'مهام فرعية تُضاف أو تُحدَّث بالعنوان. للاستبدال الكامل أضف subtasks إلى clear.',
              items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, title: { type: 'STRING' }, done: { type: 'BOOLEAN' } }, required: ['title'] },
            },
            recurrence: {
              type: 'OBJECT',
              properties: {
                freq: { type: 'STRING', enum: ['daily', 'weekly', 'monthly'] },
                interval: { type: 'INTEGER' },
                byWeekday: { type: 'ARRAY', items: { type: 'INTEGER' }, description: '0=الأحد .. 6=السبت.' },
                byMonthDay: { type: 'INTEGER' },
                until: { type: 'STRING', description: 'YYYY-MM-DD.' },
              },
              required: ['freq'],
            },
            allowOverlap: { type: 'BOOLEAN' },
            clear: {
              type: 'ARRAY',
              description: 'حقول مطلوب مسحها فقط. الحقل غير المرسل يبقى كما هو.',
              items: { type: 'STRING', enum: ['scheduledDate', 'scheduledTime', 'prayerAnchor', 'durationMin', 'subtasks', 'recurrence', 'allowOverlap'] },
            },
          },
          required: ['operation', 'title'],
        },
      },
    },
    required: ['summaryAr', 'taskActions'],
  },
};
