import { useCallback, useEffect, useState } from 'react';
import { aiSend, getAiCaps } from '../ai/native/aiBridge';
import { AI_EVENTS, type AiCaps, type AiPackStatus } from '../ai/native/aiBridgeTypes';
import { buildDefaultStatus, PACK_CATALOG } from '../components/settings/localAi/packCopy';

export type AiHostStatus = 'loading' | 'browser' | 'outdated' | 'ready';

export interface UseAiPacksResult {
  hostStatus: AiHostStatus;
  platform: 'android' | 'windows' | null;
  freeDiskBytes: number | null;
  usedBytes: number;
  packs: Record<string, AiPackStatus>;
  allowMetered: boolean;
  setAllowMetered: (next: boolean) => void;
  download: (packId: string, overrideMetered?: boolean) => void;
  pause: (packId: string) => void;
  resume: (packId: string, overrideMetered?: boolean) => void;
  verify: (packId: string) => void;
  remove: (packId: string) => void;
}

function mergePackList(incoming: AiPackStatus[]): Record<string, AiPackStatus> {
  const map: Record<string, AiPackStatus> = {};
  for (const meta of PACK_CATALOG) {
    map[meta.packId] = buildDefaultStatus(meta);
  }
  for (const item of incoming) {
    if (item && typeof item.packId === 'string') {
      map[item.packId] = item;
    }
  }
  return map;
}

export function applyPackProgress(
  prev: Record<string, AiPackStatus>,
  incoming: AiPackStatus,
): Record<string, AiPackStatus> {
  if (!incoming || typeof incoming.packId !== 'string') return prev;
  return { ...prev, [incoming.packId]: incoming };
}

export function sumInstalledBytes(packs: Record<string, AiPackStatus>): number {
  let total = 0;
  for (const p of Object.values(packs)) {
    if (p.state === 'ready' && p.installedBytes > 0) total += p.installedBytes;
  }
  return total;
}

export function useAiPacks(): UseAiPacksResult {
  const [hostStatus, setHostStatus] = useState<AiHostStatus>('loading');
  const [caps, setCaps] = useState<AiCaps | null>(null);
  const [packs, setPacks] = useState<Record<string, AiPackStatus>>(() => mergePackList([]));
  const [allowMetered, setAllowMetered] = useState(false);

  const refreshCaps = useCallback((signal?: AbortSignal) => {
    void getAiCaps({ signal }).then((res) => {
      if (signal?.aborted) return;
      if (!res.ok) {
        if (res.reason === 'aborted') return;
        setHostStatus(res.reason === 'timeout' ? 'outdated' : 'browser');
        return;
      }
      setCaps(res.data);
      setPacks(mergePackList(res.data.packs ?? []));
      setHostStatus('ready');
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refreshCaps(controller.signal);

    const onProgress = (e: Event) => {
      const detail = (e as CustomEvent<AiPackStatus>).detail;
      if (!detail || typeof detail.packId !== 'string') return;
      setPacks((prev) => applyPackProgress(prev, detail));
      if (detail.state === 'ready' || detail.state === 'absent') {
        refreshCaps(controller.signal);
      }
    };

    window.addEventListener(AI_EVENTS.packProgress, onProgress);
    return () => {
      controller.abort();
      window.removeEventListener(AI_EVENTS.packProgress, onProgress);
    };
  }, [refreshCaps]);

  const download = useCallback(
    (packId: string, overrideMetered?: boolean) => {
      aiSend('pack.download', { packId, allowMetered: overrideMetered ?? allowMetered });
    },
    [allowMetered],
  );

  const pause = useCallback((packId: string) => {
    aiSend('pack.pause', { packId });
  }, []);

  const resume = useCallback(
    (packId: string, overrideMetered?: boolean) => {
      aiSend('pack.resume', { packId, allowMetered: overrideMetered ?? allowMetered });
    },
    [allowMetered],
  );

  const verify = useCallback((packId: string) => {
    aiSend('pack.verify', { packId });
  }, []);

  const remove = useCallback((packId: string) => {
    aiSend('pack.delete', { packId });
  }, []);

  return {
    hostStatus,
    platform: caps?.platform ?? null,
    freeDiskBytes: typeof caps?.freeDiskBytes === 'number' ? caps.freeDiskBytes : null,
    usedBytes: sumInstalledBytes(packs),
    packs,
    allowMetered,
    setAllowMetered,
    download,
    pause,
    resume,
    verify,
    remove,
  };
}
