import React from 'react';
import { Check, Monitor, Palette, Smartphone, X } from 'lucide-react';
import { DEFAULT_LOGO_ID, LOGO_CONCEPTS } from './logoRegistry';
import { PcModalFrame } from './ui/PcModalFrame';
import { GlassButton } from './ui/GlassButton';
import { glassSurface, sheetBackdrop, sheetHandle } from './ui/sheetTokens';

interface LogoPickerModalProps {
  isOpen: boolean;
  selectedLogoId: string;
  onSelectLogo: (id: string) => void;
  onResetDefault: () => void;
  onClose: () => void;
}

export const LogoPickerModal: React.FC<LogoPickerModalProps> = ({
  isOpen,
  selectedLogoId,
  onSelectLogo,
  onResetDefault,
  onClose,
}) => (
  <PcModalFrame
    isOpen={isOpen}
    onClose={onClose}
    dir="rtl"
    ariaLabel="تغيير شعار برنامج إيقاع اليوم"
    backdropClassName={sheetBackdrop}
    panelClassName={`${glassSurface} bg-[#000000] [html.theme-sun_&]:bg-[#ffffff] flex w-full max-w-4xl max-h-[min(92dvh,100%)] sm:max-h-[90dvh] flex-col overflow-hidden rounded-[28px] sm:rounded-2xl border text-[var(--text-primary)]`}
  >
    <div className={sheetHandle} />
    <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-3.5 sm:px-6 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] shrink-0">
          <Palette strokeWidth={1.75} className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
            شعار برنامج «إيقاع اليوم»
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)] truncate">
            الشعار الافتراضي هو «أفق الشروق الزجاجي (<bdi dir="ltr">#1</bdi>)»، ويمكنك التبديل في أي وقت.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] cursor-pointer shrink-0 transition-colors"
        aria-label="إغلاق"
      >
        <X strokeWidth={1.75} className="w-5 h-5" />
      </button>
    </header>

    <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 sm:px-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {LOGO_CONCEPTS.map((logo) => {
          const isSelected = selectedLogoId === logo.id;
          return (
            <div
              key={logo.id}
              className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                isSelected
                  ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15'
                  : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[#000000] [html.theme-sun_&]:bg-[#ffffff]'
              }`}
            >
              <div className="space-y-3">
                <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[#000000]">
                  <img
                    src={logo.src}
                    alt={logo.titleAr}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2.5 end-2.5 rounded-xl bg-[#000000]/80 border border-white/15 px-2 py-0.5 font-digits text-xs font-bold text-[#7FFFD4]">
                    <bdi dir="ltr">#{logo.number}</bdi>
                  </span>
                  {isSelected && (
                    <span className="absolute top-2.5 start-2.5 rounded-xl bg-[var(--dr-aqua)] px-2 py-0.5 text-xs font-bold text-black flex items-center gap-1">
                      <Check strokeWidth={1.75} className="w-4 h-4" />
                      <span>نشط</span>
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    <bdi dir="ltr">{logo.number}.</bdi> {logo.titleAr}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    {logo.descriptionAr}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] [html.theme-sun_&]:bg-[var(--sun-hover)] px-3 py-2">
                  <div className="flex items-center gap-2">
                    <img
                      src={logo.src}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-xl object-cover border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] shrink-0"
                    />
                    <div className="text-xs text-[var(--text-muted)] leading-tight">
                      <div className="flex items-center gap-1 text-[var(--text-primary)] font-semibold">
                        <Smartphone strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                        <span>الموبايل</span>
                      </div>
                      <span>أيقونة الشاشة</span>
                    </div>
                  </div>

                  <span className="h-7 w-px bg-white/10 [html.theme-sun_&]:bg-[var(--sun-hairline)]" />

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 rounded-xl bg-[#000000] [html.theme-sun_&]:bg-[#ffffff] border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-2 py-1.5">
                      <img
                        src={logo.src}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded object-cover"
                      />
                      <span className="h-1 w-2 rounded-full bg-[var(--dr-aqua)]" />
                    </div>
                    <div className="text-xs text-[var(--text-muted)] leading-tight">
                      <div className="flex items-center gap-1 text-[var(--text-primary)] font-semibold">
                        <Monitor strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                        <span>ويندوز</span>
                      </div>
                      <span>شريط المهام</span>
                    </div>
                  </div>
                </div>
              </div>

              <GlassButton
                variant={isSelected ? 'primary' : 'default'}
                size="md"
                onClick={() => onSelectLogo(logo.id)}
                className="w-full min-h-[44px] text-xs"
              >
                {isSelected
                  ? logo.id === DEFAULT_LOGO_ID
                    ? 'الشعار الافتراضي النشط'
                    : `الشعار النشط (#${logo.number})`
                  : `تفعيل التصميم #${logo.number}`}
              </GlassButton>
            </div>
          );
        })}
      </div>
    </div>

    <footer className="shrink-0 flex items-center gap-2 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[#000000] [html.theme-sun_&]:bg-[#ffffff] px-5 py-3 sm:px-6 text-xs">
      <GlassButton variant="primary" size="md" onClick={onClose} className="flex-1 sm:flex-none min-h-[44px] px-6 text-xs">
        تم
      </GlassButton>
      {selectedLogoId !== DEFAULT_LOGO_ID && (
        <button
          type="button"
          onClick={onResetDefault}
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] cursor-pointer transition-colors"
        >
          العودة للافتراضي (<bdi dir="ltr">#1</bdi>)
        </button>
      )}
    </footer>
  </PcModalFrame>
);
