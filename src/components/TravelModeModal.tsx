import React, { useEffect, useMemo, useState } from 'react';
import { Drawer } from 'vaul';
import { TravelDeferrableCategory, TravelDurationMode } from '../types/dayrhythm';
import { HOME_LOCATION } from '../engines/prayerEngine';
import {
  addDaysIso, keepOpenUnlessOverlayTap, normalizeDurationMode, useIsMobileViewport, type TravelModeModalProps,
} from './travel/constants';
import { TravelSections } from './travel/TravelSections';
import { TravelModalFooter, TravelModalHeader, TravelStatusBanners } from './travel/TravelModalChrome';
import { PcModalFrame } from './ui/PcModalFrame';
import { useBackPressHandler } from '../utils/useBackPressHandler';

export const TravelModeModal: React.FC<TravelModeModalProps> = ({
  isOpen,
  onClose,
  travelState,
  medications = [],
  habits = [],
  currentLocation,
  adhanLeadMinutes = 0,
  todayIso,
  onApplyTravel,
  onDisableTravel,
}) => {
  const isMobile = useIsMobileViewport();
  useBackPressHandler(isOpen && isMobile, onClose);
  const resolvedTodayIso = useMemo(
    () => todayIso || new Date().toISOString().slice(0, 10),
    [todayIso]
  );

  const [durationMode, setDurationMode] = useState<TravelDurationMode>(() =>
    normalizeDurationMode(travelState.durationMode)
  );
  const [customDate, setCustomDate] = useState<string>(
    travelState.returnDate || addDaysIso(resolvedTodayIso, 3)
  );
  const [deferredCategories, setDeferredCategories] = useState<TravelDeferrableCategory[]>(
    travelState.deferredCategories ?? []
  );
  const [deferredMedIds, setDeferredMedIds] = useState<string[]>(
    travelState.deferredMedIds ?? []
  );
  const [deferredHabitIds, setDeferredHabitIds] = useState<string[]>(
    travelState.deferredHabitIds ?? []
  );

  useEffect(() => {
    if (!isOpen) return;
    setDurationMode(normalizeDurationMode(travelState.durationMode));
    setCustomDate(travelState.returnDate || addDaysIso(resolvedTodayIso, 3));
    setDeferredCategories(travelState.deferredCategories ?? []);
    setDeferredMedIds(travelState.deferredMedIds ?? []);
    setDeferredHabitIds(travelState.deferredHabitIds ?? []);
  }, [isOpen, travelState, resolvedTodayIso]);

  const activeLoc = currentLocation || travelState.location || HOME_LOCATION;

  const computedReturnDate = (() => {
    if (durationMode === '1d') return addDaysIso(resolvedTodayIso, 1);
    if (durationMode === '2d') return addDaysIso(resolvedTodayIso, 2);
    if (durationMode === '7d') return addDaysIso(resolvedTodayIso, 7);
    if (durationMode === '14d') return addDaysIso(resolvedTodayIso, 14);
    if (durationMode === 'custom_date') return customDate || addDaysIso(resolvedTodayIso, 1);
    return undefined;
  })();

  const toggleCategory = (cat: TravelDeferrableCategory) => {
    setDeferredCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleMed = (medId: string) => {
    setDeferredMedIds((prev) =>
      prev.includes(medId) ? prev.filter((id) => id !== medId) : [...prev, medId]
    );
  };

  const toggleHabit = (habitId: string) => {
    setDeferredHabitIds((prev) =>
      prev.includes(habitId) ? prev.filter((id) => id !== habitId) : [...prev, habitId]
    );
  };

  const handleConfirm = () => {
    onApplyTravel({
      ...travelState,
      active: true,
      location: activeLoc,
      durationMode,
      returnDate: computedReturnDate,
      deferredCategories,
      deferredMedIds,
      deferredHabitIds,
      updatedAt: Date.now(),
    });
    onClose();
  };

  const handleReturnNow = () => {
    onDisableTravel();
    onClose();
  };

  const renderContent = (headerTitle: React.ReactNode) => (
    <>
      <TravelModalHeader active={travelState.active} headerTitle={headerTitle} onClose={onClose} />
      <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-5">
        <TravelStatusBanners
          travelState={travelState}
          locationNameAr={activeLoc.nameAr}
          adhanLeadMinutes={adhanLeadMinutes}
          onReturnNow={handleReturnNow}
        />
        <TravelSections
          durationMode={durationMode}
          setDurationMode={setDurationMode}
          customDate={customDate}
          setCustomDate={setCustomDate}
          resolvedTodayIso={resolvedTodayIso}
          deferredCategories={deferredCategories}
          toggleCategory={toggleCategory}
          medications={medications}
          deferredMedIds={deferredMedIds}
          toggleMed={toggleMed}
          habits={habits.filter((h) => h.status === 'active')}
          deferredHabitIds={deferredHabitIds}
          toggleHabit={toggleHabit}
        />
      </div>
      <TravelModalFooter active={travelState.active} onConfirm={handleConfirm} onClose={onClose} />
    </>
  );

  const surfaceClass = 'border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--dr-modal-surface)] text-[var(--text-primary)]';

  if (isMobile) {
    return (
      <Drawer.Root open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} direction="bottom">
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)]" />
          <Drawer.Content
            dir="rtl"
            aria-describedby={undefined}
            aria-modal="true"
            onPointerDownOutside={keepOpenUnlessOverlayTap}
            aria-label="وضع السفر"
            className={`${surfaceClass} fixed inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom))] z-50 flex max-h-[calc(92dvh-8px-env(safe-area-inset-bottom))] flex-col overflow-hidden rounded-[28px] border outline-none`}
          >
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <Drawer.Handle className="h-1 w-9 rounded-full bg-[var(--text-muted)]/40" />
            </div>
            {renderContent(
              <Drawer.Title className="text-base font-bold text-[var(--text-primary)]">وضع السفر</Drawer.Title>
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return (
    <PcModalFrame
      isOpen={isOpen}
      onClose={onClose}
      dir="rtl"
      ariaLabel="وضع السفر"
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-4"
      panelClassName={`${surfaceClass} flex w-full max-w-xl max-h-[90dvh] flex-col overflow-hidden rounded-2xl border`}
    >
      {renderContent(<h2 className="text-lg font-bold text-[var(--text-primary)]">وضع السفر</h2>)}
    </PcModalFrame>
  );
};


