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
          },
          required: ['operation', 'title'],
        },
      },
    },
    required: ['summaryAr', 'taskActions'],
  },
};
