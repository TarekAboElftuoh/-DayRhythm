import type {
  BatteryGuardState,
  GeoLocation,
  HydrationDayLog,
  PhoneBatteryTelemetry,
  QuietModeType,
} from '../../types/dayrhythm';
import type { OnePlusDeviceSettings } from '../../firebase';
import type { AlarmFamily } from '../../services/nativeBridgeTypes';
import type { UpdateCheckResult } from '../../services/updateCheckService';

export interface MobilePreviewViewProps {
  hydrationToday: HydrationDayLog;
  quietMode: QuietModeType;
  batteryGuard: BatteryGuardState;
  onSimulateCharge90: () => void;
  onSimulatePowerDisconnect: () => void;
  onSimulateBedtimeLowBattery: () => void;
  onToggleBypassCharging: (limit: number | null) => void;
  hasShakeUndoActive: boolean;
  onTriggerShakeUndo: () => void;
  alarmRinging: boolean;
  onTriggerRing?: () => void;
  onDismissTwoWay: () => void;
  deviceSettings: OnePlusDeviceSettings;
  onUpdateDeviceSettings: (patch: Partial<OnePlusDeviceSettings>) => void;
  vibrateSoundFamilies?: readonly AlarmFamily[];
  onChangeVibrateFamilies?: (next: AlarmFamily[]) => void;
  activeLocation?: GeoLocation;
  onRefreshGps?: () => void;
  gpsSyncing?: boolean;
  phoneBattery?: PhoneBatteryTelemetry | null;
  phoneChargeLimitPct?: number;
  onUpdatePhoneChargeLimit?: (limitPct: number) => void;
  smartChargeAlertEnabled?: boolean;
  onToggleSmartChargeAlertEnabled?: () => void;
  bedtimeMin?: number;
  wakeMin?: number;
  timeZone?: string;
  onCheckAppUpdates?: () => void;
  isCheckingUpdates?: boolean;
  availableUpdate?: UpdateCheckResult | null;
}
