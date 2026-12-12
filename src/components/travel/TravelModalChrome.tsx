import React from 'react';
import { MapPin, Plane, RotateCcw, X } from 'lucide-react';
import type { TravelState } from '../../types/dayrhythm';
import { GlassButton } from '../ui/GlassButton';

export const TravelModalHeader: React.FC<{
  active: boolean;
  headerTitle: React.ReactNode;
  onClose: () => void;
}> = ({ active, headerTitle, onClose }) => (
  <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
    <div className="flex items-center gap-3 min-w-0">
      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 ${
          active
            ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
            : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
        }`}
      >
        <Plane strokeWidth={1.75} className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        {headerTitle}
        <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
          {active
            ? 'مفعّل حالياً — اختر ما يستمر وما يؤجّل مؤقتاً'
            : 'أدِر تنبيهاتك وعلاجاتك بمرونة أثناء السفر'}
        </p>
      </div>
    </div>
    <GlassButton
      variant="ghost"
      size="icon"
      onClick={onClose}
      className="min-h-[44px] min-w-[44px] shrink-0"
      aria-label="إغلاق"
    >
      <X strokeWidth={1.75} className="w-5 h-5" />
    </GlassButton>
  </header>
);

export const TravelStatusBanners: React.FC<{
  travelState: TravelState;
  locationNameAr: string;
  adhanLeadMinutes: number;
  onReturnNow: () => void;
}> = ({ travelState, locationNameAr, adhanLeadMinutes, onReturnNow }) => (
  <>
    {travelState.active && (
      <div className="mt-4 rounded-2xl border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs space-y-0.5">
          <div className="font-semibold text-[var(--dr-aqua)]">أنت الآن في وضع السفر</div>
          <div className="text-[var(--text-primary)] font-mono-tabular">
            {travelState.returnDate ? (
              <>ينتهي تلقائياً بتاريخ <bdi dir="ltr">{travelState.returnDate}</bdi></>
            ) : (
              'مفتوح حتى تضغط رجعت من السفر'
            )}
          </div>
        </div>
        <GlassButton variant="primary" size="md" onClick={onReturnNow} className="min-h-[44px] text-xs">
          <RotateCcw strokeWidth={1.75} className="w-4 h-4" />
          <span>رجعت من السفر</span>
        </GlassButton>
      </div>
    )}

    <div className="mt-4 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
      <span className="flex items-center gap-2 text-[var(--text-muted)]">
        <MapPin strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
        <span>
          الموقع الحالي:{' '}
          <strong className="text-[var(--text-primary)] font-semibold">{locationNameAr}</strong>
        </span>
      </span>
      <span className="font-mono-tabular text-xs text-[var(--text-muted)] shrink-0">
        {adhanLeadMinutes > 0 ? (
          <>مواقيت <bdi dir="ltr">GPS</bdi> · تنبيه <bdi dir="ltr">-{adhanLeadMinutes}</bdi> د</>
        ) : (
          <>مواقيت <bdi dir="ltr">GPS</bdi> دقيقة</>
        )}
      </span>
    </div>
  </>
);

export const TravelModalFooter: React.FC<{
  active: boolean;
  onConfirm: () => void;
  onClose: () => void;
}> = ({ active, onConfirm, onClose }) => (
  <footer className="shrink-0 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[#000000] [html.theme-sun_&]:bg-[#ffffff] px-5 py-3 flex items-center gap-2">
    <GlassButton variant="primary" size="md" className="flex-1 min-h-[44px] text-xs" onClick={onConfirm}>
      {active ? 'حفظ التعديلات' : 'تفعيل وضع السفر'}
    </GlassButton>
    <GlassButton size="md" className="min-h-[44px] px-4 text-xs" onClick={onClose}>
      إلغاء
    </GlassButton>
  </footer>
);
