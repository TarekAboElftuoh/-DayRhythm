import { useEffect, useMemo, useRef, useState } from 'react';
import type { LifeProfile } from '../../types/dayrhythm';
import { NUMERIC_FIELD_BOUNDS, clampNumericProfileField, type NumericProfileKey } from './types';
import { changedKeys, isDraftDirty, mergeIncomingProfile } from './draftState';

/** Settings draft: keeps user-edited fields while cloud updates refresh the untouched ones. */
export function useLifeProfileDraft(profile: LifeProfile, onSaveProfile: (next: LifeProfile) => void) {
  const [draft, setDraft] = useState<LifeProfile>(profile);
  const touchedRef = useRef<Set<keyof LifeProfile>>(new Set());

  const updateDraft = (updater: (prev: LifeProfile) => LifeProfile) => {
    setDraft((prev) => {
      const next = updater(prev);
      for (const k of changedKeys(prev, next)) touchedRef.current.add(k);
      return next;
    });
  };

  useEffect(() => {
    setDraft((prev) => mergeIncomingProfile(prev, profile, touchedRef.current));
  }, [profile]);

  const isDirty = useMemo(() => isDraftDirty(draft, profile, touchedRef.current), [draft, profile]);

  const discardDraft = () => {
    touchedRef.current.clear();
    setDraft(profile);
  };

  const commitDraft = () => {
    const next: LifeProfile = {
      ...draft,
      sleepStrategy: draft.sleepStrategy || 'night_only_strict',
      sanctuarySilenceMode: draft.sanctuarySilenceMode ?? 'silent_inbox',
    };
    for (const key of Object.keys(NUMERIC_FIELD_BOUNDS) as NumericProfileKey[]) {
      next[key] = clampNumericProfileField(key, next[key]);
    }
    touchedRef.current.clear();
    setDraft(next);
    onSaveProfile(next);
  };

  return { draft, updateDraft, isDirty, discardDraft, commitDraft };
}
