import React from 'react';
import type { TaskSoundCategory } from '../../types/dayrhythm';
import type { SoundFamily } from '../../engines/audio/soundRegistry';

/** Options a settings preview may pass to triggerTaskAlert. Previews never carry real ids. */
export interface PreviewAlertOptions {
  bypassSanctuary?: boolean;
  privacyEmoji?: string;
  displayTitle?: string;
  description?: string;
  sourceLabel?: string;
  soundFamily?: SoundFamily;
  isWakeElectrolyte?: boolean;
  isTest?: boolean;
}

type Trigger = (title: string, category: TaskSoundCategory, options?: PreviewAlertOptions) => void;

interface Preview {
  label: string;
  emoji: string;
  title: string;
  category: TaskSoundCategory;
  soundFamily?: SoundFamily;
  description?: string;
  source?: string;
  isWakeElectrolyte?: boolean;
}

const WAKE_CUP = { title: '⚡💧 كوب الاستيقاظ #1', body: 'تعويض سوائل النوم (ماء + إلكترولايت اختياري)' };

const PREVIEWS: Preview[] = [
  { label: '⚡ كوب الاستيقاظ (إلكترولايت)', emoji: '💧', title: WAKE_CUP.title, category: 'water', description: WAKE_CUP.body, source: 'ترطيب يومي', isWakeElectrolyte: true },
  { label: '⏰ منبه الاستيقاظ والسحور', emoji: '⏰', title: 'منبه الاستيقاظ والسحور', category: 'general', soundFamily: 'wake', description: 'حان وقت الاستيقاظ والسحور قبل الفجر', source: 'منبه الاستيقاظ' },
  { label: '🌅 منبه الاستيقاظ', emoji: '⏰', title: 'منبه الاستيقاظ', category: 'general', soundFamily: 'wake', description: 'حان وقت الاستيقاظ لبداية يومك', source: 'منبه الاستيقاظ' },
  { label: '😴 نهاية القيلولة', emoji: '🔋', title: 'نهاية القيلولة', category: 'general', soundFamily: 'wake', description: 'انتهاء قيلولة الظهر', source: 'منبه القيلولة' },
  { label: '☀️ بداية جلسة الشمس (صباح)', emoji: '🌅', title: 'ابدأ جلسة شمس الصباح الآن', category: 'general', soundFamily: 'sunrise', source: 'الأشعة المفيدة' },
  { label: '🌤️ جلسة الشمس (ظهر)', emoji: '🌤️', title: 'ابدأ جلسة شمس الظهيرة الآن', category: 'general', soundFamily: 'noon_sun', source: 'الأشعة المفيدة' },
  { label: '🌇 الشمس الحمراء / الغروب', emoji: '🌇', title: 'الشمس الحمراء · الساعة الذهبية', category: 'general', soundFamily: 'sunset', source: 'مواقيت شمسية' },
  { label: '✨ انتهاء جلسة الشمس', emoji: '✨', title: 'انتهت جلسة الشمس', category: 'general', soundFamily: 'sunlight_end', description: 'اكتملت مدة التعرّض للشمس اليوم', source: 'الأشعة المفيدة' },
  { label: '✅ عادة يومية', emoji: '✅', title: 'عادة يومية', category: 'walk_health', soundFamily: 'habit_done', source: 'العادات' },
];

function fire(trigger: Trigger, p: Preview): void {
  trigger(p.title, p.category, {
    isTest: true,
    bypassSanctuary: true,
    privacyEmoji: p.emoji,
    displayTitle: p.title,
    description: p.description,
    sourceLabel: p.source,
    soundFamily: p.soundFamily,
    ...(p.isWakeElectrolyte && { isWakeElectrolyte: true }),
  });
}

/** Back-to-back previews: the second queues behind the first ("+1 في الانتظار"), then promotes on dismiss. */
function fireDual(trigger: Trigger): void {
  trigger('حان الآن موعد أذان الظهر', 'prayer', {
    isTest: true, bypassSanctuary: true, privacyEmoji: '🕌', displayTitle: 'حان الآن موعد أذان الظهر', sourceLabel: 'مواقيت الصلاة',
  });
  fire(trigger, PREVIEWS[0]);
}

export const AlertExtraPreviews: React.FC<{ onTrigger?: Trigger }> = ({ onTrigger }) => {
  if (!onTrigger) return null;
  const cls = 'min-h-[44px] sm:min-h-0 rounded-xl border border-white/10 px-2 py-1.5 text-xs text-zinc-200 hover:border-[var(--dr-aqua)] hover:text-[var(--dr-aqua)] cursor-pointer transition-colors text-start';
  return (
    <div className="pt-2 space-y-1.5">
      <div className="text-xs font-semibold text-zinc-300">معاينة تنبيهات إضافية (اختبار فقط)</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        <button type="button" className={cls} onClick={() => fireDual(onTrigger)}>🔔 تنبيه مزدوج (+1 في الانتظار)</button>
        {PREVIEWS.map((p) => (
          <button key={p.label} type="button" className={cls} onClick={() => fire(onTrigger, p)}>{p.label}</button>
        ))}
      </div>
    </div>
  );
};
