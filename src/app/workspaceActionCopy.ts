export const workspaceActionCopy = {
  queued: {
    auth: 'انتهت الجلسة، حُفظ التعديل وسيُزامن تلقائيًا بعد تجديد ربط Google',
    offline: 'انقطع الاتصال، حُفظ التعديل وسيُزامن مع Google عند عودة الاتصال',
  },
  restored: 'استُعيدت المهمة',
  deleted: 'حُذفت المهمة، يمكنك التراجع الآن',
  updated: (count: number) => `حُدّثت المهام · عدد العمليات: ${count}`,
  synced: (count: number) => `تمت المزامنة مع Google · عدد التعديلات: ${count}`,
  restoreFailed: {
    task: 'تعذرت استعادة المهمة',
    calendar: 'تعذرت الاستعادة، تحقّق من ربط حساب Google',
  },
};
