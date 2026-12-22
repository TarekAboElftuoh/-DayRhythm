import React from 'react';
import { Volume2 } from 'lucide-react';
import { playSunlightChime } from '../engines/audioEngine';
import { GlassSwitch } from './ui/GlassSwitch';
import { SettingsTopicIcon } from './settings/SettingsTopicIcon';

export const SunlightHeaderControls: React.FC<{
  enabled: boolean;
  onToggle: () => void;
}> = ({ enabled, onToggle }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <h3 className="text-sm font-bold text-ink flex items-center gap-2">
      <SettingsTopicIcon topic="sun" />
      <span>الأشعة المفيدة</span>
    </h3>

    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => playSunlightChime('end')}
        title="تجربة نغمة انتهاء الجلسة"
        className="dr-press dr-press--chip min-h-11 px-2.5 py-1 rounded-full border border-hairline bg-track/30 text-zinc-300 hover:text-[var(--dr-aqua)] hover:border-[var(--dr-aqua)]/40 text-xs inline-flex items-center gap-1 cursor-pointer transition-colors"
      >
        <Volume2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
        <span>نغمة الانتهاء</span>
      </button>

      <GlassSwitch
        checked={enabled}
        onChange={onToggle}
        size="sm"
        ariaLabel="تفعيل الأشعة المفيدة"
      />
    </div>
  </div>
);
