import { useEffect } from 'react';
import { ACCOUNT_CHANGE_EVENT } from '../utils/accountChange';
import type { UserSettingsPayload } from '../services/cloudStateService';

/** Pushes special-fast answers and Sunlight settings as soon as they are edited. */
export function useAccountChangePush(save: (patch?: Partial<UserSettingsPayload>) => Promise<void>): void {
  useEffect(() => {
    const onChange = (ev: Event) => void save((ev as CustomEvent<Partial<UserSettingsPayload>>).detail);
    window.addEventListener(ACCOUNT_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(ACCOUNT_CHANGE_EVENT, onChange);
  }, [save]);
}
