import React from 'react';
import { Pin } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import {
  requestPinAndroidWidget,
  type AndroidWidgetKind,
} from '../../services/widgetDeepLinkBus';
import { SettingsGroup } from '../ui/SettingsGroup';

const ANDROID_WIDGET_PILLS: ReadonlyArray<{ kind: AndroidWidgetKind; labelAr: string }> = [
  { kind: 'tasks', labelAr: 'المهام' },
  { kind: 'habits', labelAr: 'العادات اليومية' },
  { kind: 'timeline', labelAr: 'المتبقي من اليوم' },
  { kind: 'now_prayers', labelAr: 'الآن والصلوات' },
  { kind: 'gemini', labelAr: 'اسأل Gemini' },
];

/** Android-only home-screen widget pinning card. */
export const PhoneWidgetsCard: React.FC = () => (
  <SettingsGroup title="ودجتس الشاشة الرئيسية" topic="widgets">
    <div className="space-y-2.5 py-3">
      <p className="text-xs text-[var(--text-muted)]">
        ثبّت أي بطاقة مباشرة على الشاشة الرئيسية للهاتف بضغطة واحدة
      </p>
      <div className="grid grid-cols-2 gap-2 [&>:last-child:nth-child(odd)]:col-span-2">
        {ANDROID_WIDGET_PILLS.map((item) => (
          <button
            key={item.kind}
            type="button"
            onClick={() => {
              haptic('tick');
              requestPinAndroidWidget(item.kind);
            }}
            className="dr-press dr-press--chip min-h-11 px-3 py-2 rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] text-ink hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] cursor-pointer flex items-center justify-center gap-1.5 text-xs font-semibold"
          >
            <Pin strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
            <span className="truncate">{item.labelAr}</span>
          </button>
        ))}
      </div>
    </div>
  </SettingsGroup>
);
