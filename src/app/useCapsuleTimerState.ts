import { useMemo, type MutableRefObject } from 'react';
import { buildCapsuleTimerState } from './buildCapsuleTimerState';
import { useCurrentMinuteTick } from './stores/clockStore';
import { useDismissedKeysVersion } from './useDismissedKeysVersion';

type CapsuleArgs = Parameters<typeof buildCapsuleTimerState>[0];

/** What the capsule needs from the app. The clock is left out, so the app root hands it over without ticking. */
export interface CapsuleInput extends Omit<CapsuleArgs, 'capsuleNowMs' | 'acknowledgedBlockIds'> {
  acknowledgedBlockIdsRef: MutableRefObject<Set<string>>;
}

export type CapsuleTimerState = ReturnType<typeof buildCapsuleTimerState>;

/** The "next up" countdown, rebuilt every minute. Call it only in the component or effect host that shows it. */
export function useCapsuleTimerState(input: CapsuleInput): CapsuleTimerState {
  const minute = useCurrentMinuteTick();
  const dismissedVersion = useDismissedKeysVersion();
  return useMemo(() => {
    void minute;
    void dismissedVersion;
    const { acknowledgedBlockIdsRef, ...rest } = input;
    return buildCapsuleTimerState({ ...rest, capsuleNowMs: Date.now(), acknowledgedBlockIds: acknowledgedBlockIdsRef.current });
  }, [input, minute, dismissedVersion]);
}
