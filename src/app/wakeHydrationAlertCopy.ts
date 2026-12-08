export function wakeHydrationAlertCopy(isFastingToday: boolean) {
  return {
    title: '⚡💧 كوب الاستيقاظ #1',
    body: isFastingToday
      ? 'تعويض سوائل النوم قبل الصيام (ماء + إلكترولايت خفيف)'
      : 'تعويض سوائل النوم (ماء + إلكترولايت اختياري)',
  };
}
