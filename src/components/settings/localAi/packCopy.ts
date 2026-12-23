import type { AiErrorCode, AiPackState, AiPackStatus } from '../../../ai/native/aiBridgeTypes';
import { LOCAL_MODEL } from '../../../ai/local/localProvider';

export interface PackDisplayMeta {
  packId: string;
  label: string;
  comingSoon?: boolean;
  defaultBytes: number;
}

export const PACK_CATALOG: readonly PackDisplayMeta[] = [
  { packId: LOCAL_MODEL, label: 'المساعد المحلي Qwen3.5-4B', defaultBytes: 2_740_937_888 },
  { packId: 'voice-owner', label: 'التحكم في المنبه بصوتك', comingSoon: true, defaultBytes: 0 },
  { packId: 'stt-egyptian', label: 'الإملاء المصري', comingSoon: true, defaultBytes: 0 },
];

export const HOST_COPY = {
  title: 'الذكاء المحلي والتنزيلات',
  browserOnly: 'متاح في تطبيق الموبايل والكمبيوتر',
  outdatedNative: 'حدّث التطبيق',
  loading: 'جارٍ فحص حالة الذكاء المحلي...',
  usedLabel: 'المساحة المستخدمة:',
  freeLabel: 'متاح:',
  comingSoon: 'قريباً',
  allowMetered: 'السماح بالتنزيل عبر بيانات الهاتف',
  confirmDeleteTitle: 'حذف الحزمة من الجهاز؟',
  confirmDeleteVerb: 'حذف الحزمة',
  confirmDeletePending: 'جارٍ الحذف...',
} as const;

export const STATE_LABELS: Record<AiPackState, string> = {
  absent: 'غير منزّل',
  queued: 'في الانتظار',
  downloading: 'جارٍ التنزيل',
  paused: 'متوقف مؤقتاً',
  verifying: 'جارٍ التحقق من السلامة...',
  ready: 'جاهز',
  corrupt: 'ملف تالف',
  error: 'تعذّر التنزيل',
};

export const ERROR_LABELS: Record<AiErrorCode, string> = {
  no_space: 'المساحة غير كافية على الجهاز',
  network: 'انقطع الاتصال بالشبكة',
  metered_blocked: 'متوقف على بيانات الهاتف (فعّل خيار بيانات الهاتف)',
  hash_mismatch: 'فشل التحقق من سلامة الملف',
  http: 'خطأ مؤقت من الخادم',
  engine_unavailable: 'محرك التشغيل غير متاح بعد',
};

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

export function formatBytes(bytes: number, packId?: string): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (packId === LOCAL_MODEL && bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= GIB) return `${(bytes / GIB).toFixed(bytes >= 10 * GIB ? 0 : 1)} GB`;
  return `${Math.max(1, Math.round(bytes / MIB))} MB`;
}

export function calcProgressPct(status: AiPackStatus): number {
  if (status.state === 'ready') return 100;
  if (status.bytesTotal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((status.bytesDone / status.bytesTotal) * 100)));
}

export function buildDefaultStatus(meta: PackDisplayMeta): AiPackStatus {
  return {
    packId: meta.packId,
    version: '0.0.0',
    state: 'absent',
    bytesDone: 0,
    bytesTotal: meta.defaultBytes,
    installedBytes: 0,
  };
}
