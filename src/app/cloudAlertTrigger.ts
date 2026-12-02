import type { TaskSoundCategory } from '../types/dayrhythm';
import { extractEmojiPair } from '../utils/appHelpers';
import { resolveDefaultAlertSourceLabel } from './alertAudioPolicy';

export interface CloudAlertDetail {
  title?: string;
  body?: string;
  kind?: TaskSoundCategory;
  emoji?: string;
  privacyEmoji?: string;
  sourceLabel?: string;
  blockId?: string;
  occurrenceKey?: string;
  bypassSanctuary?: boolean;
  action?: string;
}

/** Map a cloud-alert-trigger event to triggerTaskAlert args: emoji badge, clean title, kind-aware source, dedupe key. */
export function buildCloudAlertTrigger(detail?: CloudAlertDetail): {
  badge: string;
  kind: TaskSoundCategory;
  options: Record<string, unknown>;
} {
  const kind = detail?.kind || 'general';
  const rawTitle = (detail?.title || '').trim();
  const lead = rawTitle ? extractEmojiPair(rawTitle, '') : '';
  const badge = detail?.privacyEmoji || detail?.emoji || lead || '🔔';
  // Never leave a raw leading emoji in the plain-text title (renders as tofu on some fonts).
  const cleanTitle = lead && rawTitle.startsWith(lead) ? rawTitle.slice(lead.length).trim() : rawTitle;
  return {
    badge,
    kind,
    options: {
      privacyEmoji: badge,
      displayTitle: cleanTitle || 'تنبيه متزامن',
      description: detail?.body,
      sourceLabel: detail?.sourceLabel || resolveDefaultAlertSourceLabel(kind),
      blockId: detail?.blockId,
      occurrenceKey: detail?.occurrenceKey,
      isRemoteSignal: true,
      bypassSanctuary: Boolean(detail?.bypassSanctuary || detail?.action === 'test_ring'),
    },
  };
}
