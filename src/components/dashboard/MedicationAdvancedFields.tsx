import React from 'react';
import { Sparkles } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { LockedConflictNotice } from './MedicationFormControls';

export const MedicationAdvancedFields: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onOpenAssistantWithPrompt,
    setShowAddMedForm,
    showMedAdvanced,
    setShowMedAdvanced,
    newMedName,
    newMedNote,
    newMedRefillAlertDays,
    setNewMedRefillAlertDays,
    newMedCurrentTime24,
    newMedLockedConflict,
  } = d;

  return (
    <>
      {showMedAdvanced && (
        <div className="pt-2 border-t border-white/10 [html.theme-sun_&]:border-black/10">
          <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 [html.theme-sun_&]:text-zinc-600">
            <span>تنبيه قبل النفاد</span>
            <div className="flex items-center gap-1">
              {[2, 3, 5, 7].map((days) => {
                const active = newMedRefillAlertDays === days;
                return (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setNewMedRefillAlertDays(days)}
                    className={`min-h-[36px] min-w-[40px] px-2 rounded-lg border text-xs font-mono-tabular cursor-pointer transition-colors ${
                      active
                        ? 'border-[#7FFFD4] bg-[#7FFFD4]/15 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61] [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a7a61] font-semibold'
                        : 'border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] text-zinc-400 [html.theme-sun_&]:text-zinc-600 hover:text-white [html.theme-sun_&]:hover:text-black'
                    }`}
                  >
                    {days} ي
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 [html.theme-sun_&]:border-black/10">
        <button
          type="button"
          onClick={() => {
            const medLabel = newMedName.trim() || 'علاج أو مكمل جديد';
            const pickedLabel = formatTime24To12h(newMedCurrentTime24, 'ar');
            onOpenAssistantWithPrompt(
              `هل ميعاد الساعة ${pickedLabel} مناسب لـ «${medLabel}»${newMedNote.trim() ? ` (${newMedNote.trim()})` : ''}؟ راجع توافقه مع الصلوات والنوم والصيام وجدولي في التقويم وأخبرني علمياً قبل تثبيته.`
            );
          }}
          className="min-h-[44px] inline-flex items-center gap-1.5 px-2 rounded-xl text-xs text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61] hover:underline cursor-pointer"
        >
          <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
          <span>اسأل Gemini</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setShowAddMedForm(false);
              setShowMedAdvanced(false);
            }}
            className="min-h-[44px] px-3 rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 text-zinc-400 hover:text-white [html.theme-sun_&]:text-zinc-600 [html.theme-sun_&]:hover:text-black cursor-pointer transition-colors"
          >
            إلغاء
          </button>
          {newMedLockedConflict ? (
            <LockedConflictNotice conflict={newMedLockedConflict} />
          ) : (
            <button
              type="submit"
              disabled={!newMedName.trim()}
              className="min-h-[44px] px-4 rounded-xl bg-[#7FFFD4] text-black [html.theme-sun_&]:bg-[#0a7a61] [html.theme-sun_&]:text-white font-semibold disabled:opacity-40 cursor-pointer transition-opacity"
            >
              حفظ
            </button>
          )}
        </div>
      </div>
    </>
  );
};
