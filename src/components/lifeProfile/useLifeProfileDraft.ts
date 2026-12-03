import { useEffect, useMemo, useRef, useState } from 'react';
import type { LifeProfile } from '../../types/dayrhythm';
import { NUMERIC_FIELD_BOUNDS, clampNumericProfileField, type NumericProfileKey } from './types';

/** Settings draft: keeps user-edited fields while cloud updates refresh the untouched ones. */
export function useLifeProfileDraft(isOpen: boolean, profile: LifeProfile, onSaveProfile: (next: LifeProfile) => void) {
  const [draft, setDraft] = useState<LifeProfile>(profile);
  const [rawInputs, setRawInputs] = useState<Partial<Record<NumericProfileKey, string>>>({});
  const isDirtyRef = useRef(false);
  const touchedKeysRef = useRef<Set<keyof LifeProfile>>(new Set());
  const updateDraft = (updater: (prev: LifeProfile) => LifeProfile) => {
    isDirtyRef.current = true;
    setDraft((prev) => {
      const next = updater(prev);
      for (const k of Object.keys(next) as Array<keyof LifeProfile>) {
        if (next[k] !== prev[k]) touchedKeysRef.current.add(k);
      }
      return next;
    });
  };

  const prevIsOpenRef = useRef(isOpen);
  useEffect(() => {
    if (isOpen && !prevIsOpenRef.current) {
      setDraft(profile);
      setRawInputs({});
      isDirtyRef.current = false;
      touchedKeysRef.current.clear();
    } else if (isOpen) {
      if (!isDirtyRef.current) {
        setDraft(profile);
      } else {
        setDraft((prev) => {
          const merged = { ...prev };
          for (const key of Object.keys(profile) as Array<keyof LifeProfile>) {
            if (!touchedKeysRef.current.has(key)) {
              (merged as Record<string, unknown>)[key] = profile[key];
            }
          }
          return merged;
        });
      }
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen, profile]);

  const isDirty = useMemo(
    () => Object.keys(rawInputs).length > 0 || JSON.stringify(draft) !== JSON.stringify(profile),
    [draft, rawInputs, profile]
  );

  const handleRevert = () => {
    setDraft(profile);
    setRawInputs({});
    isDirtyRef.current = false;
    touchedKeysRef.current.clear();
  };

  const handleNumericChange = (key: NumericProfileKey, raw: string) => {
    setRawInputs((prev) => ({ ...prev, [key]: raw }));
    isDirtyRef.current = true;
    touchedKeysRef.current.add(key);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      setDraft((prev) => ({ ...prev, [key]: parsed }));
    }
  };

  const handleNumericBlur = (key: NumericProfileKey) => {
    const raw = rawInputs[key];
    const clamped = clampNumericProfileField(key, raw !== undefined ? raw : draft[key]);
    setRawInputs((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    updateDraft((p) => ({ ...p, [key]: clamped }));
  };

  const getSanitizedDraft = (): LifeProfile => {
    const next: LifeProfile = {
      ...draft,
      sleepStrategy: draft.sleepStrategy || 'night_only_strict',
      sanctuarySilenceMode: draft.sanctuarySilenceMode ?? 'silent_inbox',
    };
    for (const key of Object.keys(NUMERIC_FIELD_BOUNDS) as NumericProfileKey[]) {
      const raw = rawInputs[key];
      next[key] = clampNumericProfileField(key, raw !== undefined ? raw : next[key]);
    }
    return next;
  };

  const commitDraft = () => {
    const sanitized = getSanitizedDraft();
    setDraft(sanitized);
    setRawInputs({});
    isDirtyRef.current = false;
    touchedKeysRef.current.clear();
    onSaveProfile(sanitized);
  };

  return {
    draft, rawInputs, setRawInputs, updateDraft, isDirty, isDirtyRef,
    handleRevert, handleNumericChange, handleNumericBlur, commitDraft,
  };
}
