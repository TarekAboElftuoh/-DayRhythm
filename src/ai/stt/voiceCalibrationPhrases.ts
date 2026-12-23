/** Six everyday Egyptian phrases. Ids and text match `scripts/stt-bench/prompts_eg.json`,
 *  so an exported `<id>.wav` feeds `bench_stt.mjs` as is. */
export interface VoiceCalibrationPhrase {
  id: string;
  labelAr: string;
  text: string;
}

export const VOICE_CALIBRATION_PHRASES: readonly VoiceCalibrationPhrase[] = [
  { id: 'stt_task_01', labelAr: 'مهمة', text: 'ضيف مهمة أشحن كارت الكهربا النهارده' },
  { id: 'stt_alarm_01', labelAr: 'منبه', text: 'صحيني بكرا الساعة سبعة الصبح' },
  { id: 'stt_water_01', labelAr: 'مية', text: 'سجل إني شربت كوباية مية' },
  { id: 'stt_med_01', labelAr: 'دوا', text: 'أخدت برشامة الضغط' },
  { id: 'stt_focus_01', labelAr: 'تركيز', text: 'ابدأ تركيز خمسة وعشرين دقيقة' },
  { id: 'stt_schedule_01', labelAr: 'جدول', text: 'ورايا إيه النهارده بعد الضهر' },
];
