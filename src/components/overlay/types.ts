import type {
  BatteryGuardState,
  GeoLocation,
  PhoneBatteryTelemetry,
  QuietModeType,
  ScheduleBlock,
} from '../../types/dayrhythm';
import type { UpdateCheckResult } from '../../services/updateCheckService';
import type { CapsulePrefs } from '../FloatingPiPCapsule';

export interface OverlaySimulatorViewProps {
  blocks: ScheduleBlock[];
  batteryGuard: BatteryGuardState;
  quietMode: QuietModeType;
  stealthAudioOnly: boolean;
  onToggleStealthAudioOnly: () => void;
  alarmRinging: boolean;
  onTriggerRing: () => void;
  onDismissTwoWay: () => void;
  onSimulateCharge90?: () => void;
  onSimulatePowerDisconnect?: () => void;
  onSimulateWindowsWake?: () => string;
  phoneBattery?: PhoneBatteryTelemetry | null;
  phoneChargeLimitPct: number;
  onChangeChargeLimit?: (limitPct: number) => void;
  capsulePrefs?: CapsulePrefs;
  onChangeCapsulePrefs?: (next: CapsulePrefs) => void;
  activeLocation?: GeoLocation;
  firestoreSynced?: boolean;
  bedtimeMin?: number;
  wakeMin?: number;
  timeZone?: string;
  nowTickMin?: number;
  onCheckAppUpdates?: () => void;
  isCheckingUpdates?: boolean;
  availableUpdate?: UpdateCheckResult | null;
}

export function formatEtaAr(etaMin?: number): string {
  if (typeof etaMin !== 'number' || !Number.isFinite(etaMin) || etaMin < 0) return '';
  if (etaMin === 0) return 'مكتمل الشحن';
  if (etaMin >= 60) {
    const h = Math.floor(etaMin / 60);
    const m = etaMin % 60;
    return m > 0 ? `متبقي ~${h} س و ${m} د` : `متبقي ~${h} ساعة`;
  }
  return `متبقي ~${etaMin} دقيقة`;
}
