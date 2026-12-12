import React, { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AppLanguage } from '../types/dayrhythm';
import { useBackPressHandler } from '../utils/useBackPressHandler';
import { GlassButton } from './ui/GlassButton';

interface PWAInstallButtonProps {
  language: AppLanguage;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ language }) => {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const guideTitleId = useId();
  const closeIOSGuide = () => setShowIOSGuide(false);

  useBackPressHandler(showIOSGuide && isIOS && !isInstalled && !canInstall, closeIOSGuide);

  if (isInstalled) return null;

  if (canInstall) {
    return (
      <button
        type="button"
        onClick={() => void promptInstall()}
        className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-xl border border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/12 text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/20 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        title={
          language === 'ar'
            ? 'تثبيت إيقاع اليوم كتطبيق مستقل مع اختصارات الشاشة الرئيسية'
            : 'Install DayRhythm as an offline standalone app with home shortcuts'
        }
      >
        <Download strokeWidth={1.75} className="w-4 h-4 shrink-0" />
        <span className="sm:hidden">{language === 'ar' ? 'تثبيت' : 'Install'}</span>
        <span className="hidden sm:inline">{language === 'ar' ? 'تثبيت التطبيق' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-xl border border-white/15 bg-white/[0.04] text-zinc-200 hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
          <span className="sm:hidden">{language === 'ar' ? 'تثبيت' : 'Install'}</span>
          <span className="hidden sm:inline">{language === 'ar' ? 'تثبيت التطبيق' : 'Install App'}</span>
        </button>

        {showIOSGuide && typeof document !== 'undefined' && createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby={guideTitleId}
            dir={language === 'ar' ? 'rtl' : 'ltr'}
          >
            <div className="w-full max-w-sm rounded-2xl border border-[var(--dr-aqua)]/40 glass-elevated p-5 space-y-3 text-xs">
              <h3 id={guideTitleId} className="text-sm font-bold text-white">
                {language === 'ar' ? 'تثبيت إيقاع اليوم على iPhone / iPad' : 'Install on iPhone / iPad'}
              </h3>
              <p className="text-zinc-300 leading-relaxed">
                {language === 'ar'
                  ? '1. اضغط زر المشاركة (Share) أسفل متصفح Safari.\n2. اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).'
                  : '1. Tap the Share button in Safari.\n2. Tap Add to Home Screen.'}
              </p>
              <GlassButton
                variant="primary"
                size="md"
                onClick={closeIOSGuide}
                className="w-full"
              >
                {language === 'ar' ? 'حسناً' : 'Close'}
              </GlassButton>
            </div>
          </div>,
          document.body,
        )}
      </>
    );
  }

  return null;
};
