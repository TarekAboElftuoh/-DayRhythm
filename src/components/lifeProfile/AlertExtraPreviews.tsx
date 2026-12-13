import React from 'react';
import {
  AlarmClock,
  Bell,
  CheckCircle2,
  Droplets,
  Moon,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
} from 'lucide-react';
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
type PreviewIcon = React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>;

interface Preview {
  label: string;
  Icon: PreviewIcon;
  emoji: string;
  title: string;
  category: TaskSoundCategory;
  soundFamily?: SoundFamily;
  description?: string;
  source?: string;
  isWakeElectrolyte?: boolean;
}

const WAKE_CUP = { title: 'كوب الاستيقاظ #1', body: 'تعويض سوائل النوم (ماء + إلكترولايت اختياري)' };

const PREVIEWS: Preview[] = [
  { label: 'كوب الاستيقاظ (إلكترولايت)', Icon: Droplets, emoji: '💧', title: WAKE_CUP.title, category: 'water', description: WAKE_CUP.body, source: 'ترطيب يومي', isWakeElectrolyte: true },
  { label: 'منبه الاستيقاظ والسحور', Icon: AlarmClock, emoji: '⏰', title: 'منبه الاستيقاظ والسحور', category: 'general', soundFamily: 'wake', description: 'حان وقت الاستيقاظ والسحور قبل الفجر', source: 'منبه الاستيقاظ' },
  { label: 'منبه الاستيقاظ', Icon: Sunrise, emoji: '⏰', title: 'منبه الاستيقاظ', category: 'general', soundFamily: 'wake', description: 'حان وقت الاستيقاظ لبداية يومك', source: 'منبه الاستيقاظ' },
  { label: 'نهاية القيلولة', Icon: Moon, emoji: '🔋', title: 'نهاية القيلولة', category: 'general', soundFamily: 'wake', description: 'انتهاء قيلولة الظهر', source: 'منبه القيلولة' },
  { label: 'بداية جلسة الشمس (صباح)', Icon: Sunrise, emoji: '🌅', title: 'ابدأ جلسة شمس الصباح الآن', category: 'general', soundFamily: 'sunrise', source: 'الأشعة المفيدة' },
  { label: 'جلسة الشمس (ظهر)', Icon: Sun, emoji: '🌤️', title: 'ابدأ جلسة شمس الظهيرة الآن', category: 'general', soundFamily: 'noon_sun', source: 'الأشعة المفيدة' },
  { label: 'الشمس الحمراء / الغروب', Icon: Sunset, emoji: '🌇', title: 'الشمس الحمراء · الساعة الذهبية', category: 'general', soundFamily: 'sunset', source: 'مواقيت شمسية' },
  { label: 'انتهاء جلسة الشمس', Icon: Sparkles, emoji: '✨', title: 'انتهت جلسة الشمس', category: 'general', soundFamily: 'sunlight_end', description: 'اكتملت مدة التعرّض للشمس اليوم', source: 'الأشعة المفيدة' },
  { label: 'عادة يومية', Icon: CheckCircle2, emoji: '✅', title: 'عادة يومية', category: 'walk_health', soundFamily: 'habit_done', source: 'العادات' },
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
  const cls =
    'min-h-[44px] sm:min-h-[36px] flex items-center gap-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] hover:border-[var(--dr-aqua)] hover:text-[var(--dr-aqua)] cursor-pointer transition-colors text-start';
  return (
    <div className="pt-2 space-y-2">
      <div className="text-xs font-semibold text-[var(--text-muted)]">معاينة تنبيهات إضافية (اختبار فقط)</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button type="button" className={cls} onClick={() => fireDual(onTrigger)}>
          <Bell strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
          <span>
            تنبيه مزدوج (<bdi dir="ltr">+1</bdi> في الانتظار)
          </span>
        </button>
        {PREVIEWS.map((p) => {
          const PreviewIcon = p.Icon;
          return (
            <button key={p.label} type="button" className={cls} onClick={() => fire(onTrigger, p)}>
              <PreviewIcon strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
              <span>{p.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
