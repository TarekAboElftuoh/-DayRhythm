import React from 'react';
import { Check, Monitor, Smartphone, X } from 'lucide-react';
import { DEFAULT_LOGO_ID, LOGO_CONCEPTS } from './logoRegistry';
import { PcModalFrame } from './ui/PcModalFrame';
import { GlassButton } from './ui/GlassButton';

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
    ariaLabel="تغيير شعار برنامج إيقاع اليوم"
    backdropClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 p-2 sm:p-4"
    panelClassName="glass-card w-full max-w-4xl max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] p-4 sm:p-6 text-[var(--text-primary)] space-y-5"
  >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] pb-3.5">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
              شعار برنامج «إيقاع اليوم»
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              الشعار الافتراضي هو «أفق الشروق الزجاجي (#1)»، ويمكنك التبديل إلى أي تصميم آخر في أي وقت.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 [html.theme-sun_&]:hover:bg-black/5 cursor-pointer shrink-0 transition-colors"
            aria-label="إغلاق"
          >
            <X strokeWidth={1.75} className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {LOGO_CONCEPTS.map((logo) => {
            const isSelected = selectedLogoId === logo.id;
            return (
              <div
                key={logo.id}
                className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15'
                    : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-[#ffffff]'
                }`}
              >
                <div className="space-y-3">
                  {/* Large Logo Preview */}
                  <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black">
                    <img
                      src={logo.src}
                      alt={logo.titleAr}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2.5 end-2.5 rounded-xl bg-black/80 border border-white/15 px-2 py-0.5 font-digits text-xs font-bold text-[var(--dr-aqua)]">
                      #{logo.number}
                    </span>
                    {isSelected && (
                      <span className="absolute top-2.5 start-2.5 rounded-xl bg-[var(--dr-aqua)] px-2 py-0.5 text-xs font-bold text-black flex items-center gap-1">
                        <Check strokeWidth={1.75} className="w-4 h-4" />
                        <span>نشط</span>
                      </span>
                    )}
                  </div>

                  {/* Title & Concept */}
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      {logo.number}. {logo.titleAr}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      {logo.descriptionAr}
                    </p>
                  </div>

                  {/* Real Mobile & Desktop Size Preview */}
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black/40 [html.theme-sun_&]:bg-black/[0.03] px-3 py-2">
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
                      <div className="flex items-center gap-1 rounded-xl bg-black [html.theme-sun_&]:bg-[#ffffff] border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-2 py-1.5">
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
                  size="sm"
                  onClick={() => onSelectLogo(logo.id)}
                  className="w-full py-2"
                >
                  {isSelected
                    ? logo.id === DEFAULT_LOGO_ID
                      ? '✓ الشعار الافتراضي النشط'
                      : `✓ الشعار النشط (#${logo.number})`
                    : `تفعيل التصميم #${logo.number}`}
                </GlassButton>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] pt-3 text-xs">
          <div className="flex items-center gap-2">
            {selectedLogoId !== DEFAULT_LOGO_ID && (
              <button
                type="button"
                onClick={onResetDefault}
                className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 [html.theme-sun_&]:hover:bg-black/5 cursor-pointer transition-colors"
              >
                العودة للافتراضي (#1)
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[36px] px-4 py-1.5 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-white/10 [html.theme-sun_&]:bg-black/5 text-[var(--text-primary)] font-semibold hover:bg-white/15 [html.theme-sun_&]:hover:bg-black/10 cursor-pointer transition-colors"
            >
              إغلاق
            </button>
          </div>
        </div>
  </PcModalFrame>
);
