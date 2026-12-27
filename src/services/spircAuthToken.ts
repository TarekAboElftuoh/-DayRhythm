import { auth } from '../firebase/core';
import { DEFAULT_SPIRC_BROKER_URL } from './api/transport';

const originOf = (url: string): string => {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
};

/**
 * The signed-in user's Firebase ID token for the sync broker (the SDK renews it when it is about to expire).
 * The token opens the whole account, and the broker address can arrive with synced data, so it goes to
 * DayRhythm's own broker only.
 */
export async function getSpircAuthToken(uid: string, brokerUrl: string, forceRefresh = false): Promise<string | null> {
  if (originOf(brokerUrl) !== originOf(DEFAULT_SPIRC_BROKER_URL)) return null;
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return null;
  const token = await user.getIdToken(forceRefresh);
  return auth.currentUser?.uid === uid ? token : null;
}
