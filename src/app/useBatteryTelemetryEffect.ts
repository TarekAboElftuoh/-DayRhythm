import { useEffect } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type { BatteryGuardState, PhoneBatteryTelemetry } from '../types/dayrhythm';
import { publishPhoneBatteryTelemetry } from '../firebase/rhythmSubscriptions';
import { SPIRC_ACTION, SPIRC_ENTITY, type SpircClusterHandle } from '../services/spircClient';
import { getAndroidBridge, getNativeBatterySnapshotRaw } from '../services/nativeBridgeTypes';
import { detectIsMobileDeviceClient } from '../utils/appHelpers/misc';
import { clampBatteryLevel, clampChargeEtaMin, readNativeBatterySnapshot } from '../utils/deviceHelpers';

export interface UseBatteryTelemetryEffectParams {
  firebaseUser: User | null;
  firestoreSynced: boolean;
  wsConnected: boolean;
  phoneChargeLimitRef: React.MutableRefObject<number>;
  spircClusterRef: React.MutableRefObject<SpircClusterHandle | null>;
  setPhoneBattery: React.Dispatch<React.SetStateAction<PhoneBatteryTelemetry | null>>;
  setBatteryGuard: React.Dispatch<React.SetStateAction<BatteryGuardState>>;
}

export function useBatteryTelemetryEffect(p: UseBatteryTelemetryEffectParams): void {
  useEffect(() => {
    const isMobileClient = detectIsMobileDeviceClient();
    const androidBridge = getAndroidBridge();

    if (!isMobileClient) {
      const onNativeBattery = (ev: Event) => {
        const detail = (
          ev as CustomEvent<{
            levelPct?: number;
            charging?: boolean;
            chargeTimeRemainingMin?: number;
            chargeLimitPct?: number;
            deviceLabel?: string;
            temperatureC?: number;
            fastCharging?: boolean;
            thermalGuard?: boolean;
            updatedAtMs?: number;
          }>
        ).detail;
        if (detail && typeof detail.levelPct === 'number') {
          const clampedLevel = clampBatteryLevel(detail.levelPct);
          const clampedEta = clampChargeEtaMin(detail.chargeTimeRemainingMin ?? -1);
          const limit =
            typeof detail.chargeLimitPct === 'number' && detail.chargeLimitPct > 0
              ? detail.chargeLimitPct
              : p.phoneChargeLimitRef.current;
          const incoming: PhoneBatteryTelemetry = {
            levelPct: clampedLevel,
            charging: Boolean(detail.charging),
            chargeLimitPct: limit,
            chargeTimeRemainingMin: detail.charging ? clampedEta : -1,
            ...(typeof detail.temperatureC === 'number' && Number.isFinite(detail.temperatureC)
              ? { temperatureC: detail.temperatureC }
              : {}),
            ...(typeof detail.fastCharging === 'boolean' ? { fastCharging: detail.fastCharging } : {}),
            ...(typeof detail.thermalGuard === 'boolean' ? { thermalGuard: detail.thermalGuard } : {}),
            updatedAtMs: typeof detail.updatedAtMs === 'number' ? detail.updatedAtMs : Date.now(),
            deviceLabel: detail.deviceLabel || 'OnePlus 12R',
          };
          p.setPhoneBattery(incoming);
          p.setBatteryGuard((prev) => ({
            ...prev,
            levelPct: incoming.levelPct,
            cableConnected: incoming.charging,
            pcAlertActive:
              incoming.charging &&
              incoming.levelPct >= incoming.chargeLimitPct &&
              prev.bypassChargingLimitPct === null,
            autoSilencedByDisconnect: !incoming.charging && prev.cableConnected,
          }));
        }
      };

      window.addEventListener('dayrhythm:native-battery', onNativeBattery);
      const initialNativeBattery = getNativeBatterySnapshotRaw();
      if (initialNativeBattery && typeof initialNativeBattery.levelPct === 'number') {
        const b = initialNativeBattery;
        p.setPhoneBattery({
          levelPct: clampBatteryLevel(b.levelPct ?? 0),
          charging: Boolean(b.charging),
          chargeLimitPct: b.chargeLimitPct || p.phoneChargeLimitRef.current,
          chargeTimeRemainingMin: b.charging ? clampChargeEtaMin(b.chargeTimeRemainingMin ?? -1) : -1,
          ...(typeof b.temperatureC === 'number' && Number.isFinite(b.temperatureC)
            ? { temperatureC: b.temperatureC }
            : {}),
          ...(typeof b.fastCharging === 'boolean' ? { fastCharging: b.fastCharging } : {}),
          ...(typeof b.thermalGuard === 'boolean' ? { thermalGuard: b.thermalGuard } : {}),
          updatedAtMs: b.updatedAtMs || Date.now(),
          deviceLabel: b.deviceLabel || 'OnePlus 12R',
        });
      }
      return () => window.removeEventListener('dayrhythm:native-battery', onNativeBattery);
    }

    let lastSentKey = '';
    let lastFirestorePushMs = 0;
    let pushedToFirestoreOnce = false;

    const pushPhoneBattery = (
      levelPct: number,
      charging: boolean,
      deviceLabel: string,
      chargeTimeRemainingMin = -1,
      extra?: { temperatureC?: number; fastCharging?: boolean; thermalGuard?: boolean }
    ) => {
      const clampedLevel = clampBatteryLevel(levelPct);
      const clampedEta = clampChargeEtaMin(chargeTimeRemainingMin);
      const limit = p.phoneChargeLimitRef.current;
      const nowMs = Date.now();
      const snapshot: PhoneBatteryTelemetry = {
        levelPct: clampedLevel,
        charging,
        chargeLimitPct: limit,
        chargeTimeRemainingMin: charging ? clampedEta : -1,
        ...(typeof extra?.temperatureC === 'number' && Number.isFinite(extra.temperatureC)
          ? { temperatureC: extra.temperatureC }
          : {}),
        ...(typeof extra?.fastCharging === 'boolean' ? { fastCharging: extra.fastCharging } : {}),
        ...(typeof extra?.thermalGuard === 'boolean' ? { thermalGuard: extra.thermalGuard } : {}),
        updatedAtMs: nowMs,
        deviceLabel: deviceLabel || 'OnePlus 12R',
      };
      const dedupeKey = `${clampedLevel}:${charging ? 1 : 0}:${limit}:${snapshot.chargeTimeRemainingMin}:${snapshot.temperatureC ?? ''}:${snapshot.fastCharging ? 1 : 0}:${snapshot.thermalGuard ? 1 : 0}`;
      const changed = dedupeKey !== lastSentKey;
      if (changed) {
        lastSentKey = dedupeKey;
        p.setPhoneBattery(snapshot);
        if (!androidBridge) {
          p.spircClusterRef.current?.sendJsonState(
            'phone_battery',
            SPIRC_ENTITY.STATE_V3,
            SPIRC_ACTION.BATTERY_TELEMETRY,
            snapshot
          );
        }
      }

      if (
        !androidBridge &&
        p.firebaseUser?.uid &&
        p.firebaseUser.emailVerified &&
        p.firestoreSynced &&
        (!pushedToFirestoreOnce || changed || (charging && nowMs - lastFirestorePushMs > 180_000))
      ) {
        pushedToFirestoreOnce = true;
        lastFirestorePushMs = nowMs;
        void publishPhoneBatteryTelemetry(p.firebaseUser.uid, snapshot).catch(() => {});
      }
    };

    const onNativeBattery = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          levelPct?: number;
          charging?: boolean;
          chargeTimeRemainingMin?: number;
          deviceLabel?: string;
          temperatureC?: number;
          fastCharging?: boolean;
          thermalGuard?: boolean;
        }>
      ).detail;
      if (detail && typeof detail.levelPct === 'number') {
        pushPhoneBattery(
          detail.levelPct,
          Boolean(detail.charging),
          detail.deviceLabel || 'OnePlus 12R',
          typeof detail.chargeTimeRemainingMin === 'number' ? detail.chargeTimeRemainingMin : -1,
          {
            temperatureC: detail.temperatureC,
            fastCharging: detail.fastCharging,
            thermalGuard: detail.thermalGuard,
          }
        );
      }
    };
    window.addEventListener('dayrhythm:native-battery', onNativeBattery);

    const pullNativeBatterySnapshot = () => {
      const snapshot = readNativeBatterySnapshot();
      if (!snapshot) return false;
      pushPhoneBattery(snapshot.levelPct, snapshot.charging, snapshot.deviceLabel, snapshot.chargeTimeRemainingMin, {
        temperatureC: snapshot.temperatureC,
        fastCharging: snapshot.fastCharging,
        thermalGuard: snapshot.thermalGuard,
      });
      return true;
    };

    pullNativeBatterySnapshot();
    const nativePollTimer = androidBridge?.getBatterySnapshotJson
      ? window.setInterval(pullNativeBatterySnapshot, 30_000)
      : null;

    type BatteryManagerLike = {
      level: number;
      charging: boolean;
      chargingTime?: number;
      addEventListener: (type: string, listener: () => void) => void;
      removeEventListener: (type: string, listener: () => void) => void;
    };
    let cancelled = false;
    let batteryManager: BatteryManagerLike | null = null;
    let onWebBatteryChange: (() => void) | null = null;
    let pollTimer: number | null = null;

    const navWithBattery = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> };
    if (!androidBridge && typeof navWithBattery.getBattery === 'function') {
      navWithBattery
        .getBattery()
        .then((bm) => {
          if (cancelled) return;
          batteryManager = bm;
          const emitFromWeb = () => {
            const etaMin =
              bm.charging && typeof bm.chargingTime === 'number' && Number.isFinite(bm.chargingTime) && bm.chargingTime > 0 && bm.chargingTime < 86400
                ? Math.max(1, Math.round(bm.chargingTime / 60))
                : -1;
            pushPhoneBattery(Math.round(bm.level * 100), Boolean(bm.charging), 'الهاتف', etaMin);
          };
          onWebBatteryChange = emitFromWeb;
          emitFromWeb();
          bm.addEventListener('levelchange', emitFromWeb);
          bm.addEventListener('chargingchange', emitFromWeb);
          bm.addEventListener('chargingtimechange', emitFromWeb);
          pollTimer = window.setInterval(emitFromWeb, 25_000);
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      window.removeEventListener('dayrhythm:native-battery', onNativeBattery);
      if (nativePollTimer !== null) window.clearInterval(nativePollTimer);
      if (batteryManager && onWebBatteryChange) {
        batteryManager.removeEventListener('levelchange', onWebBatteryChange);
        batteryManager.removeEventListener('chargingchange', onWebBatteryChange);
        batteryManager.removeEventListener('chargingtimechange', onWebBatteryChange);
      }
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.firebaseUser?.uid, p.firebaseUser?.emailVerified, p.firestoreSynced, p.wsConnected]);
}
