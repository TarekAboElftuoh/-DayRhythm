import { checkForGitHubReleaseUpdate, type UpdateCheckResult } from '../services/updateCheckService';

export interface AppUpdateCheckActions {
  setIsCheckingUpdates: (busy: boolean) => void;
  setAvailableUpdate: (update: UpdateCheckResult | null) => void;
  showToast: (msg: string) => void;
}

type ShellWindow = Window & {
  DayRhythmNative?: { checkForUpdates?: () => void };
  chrome?: { webview?: { postMessage?: (msg: string) => void } };
};

/** Manual update check. A native shell queries GitHub itself, so JS must not query it a second time. */
export function runAppUpdateCheck(a: AppUpdateCheckActions): void {
  a.setIsCheckingUpdates(true);
  const androidBridge = (window as ShellWindow).DayRhythmNative;
  const wv = (window as ShellWindow).chrome?.webview;

  if (androidBridge?.checkForUpdates || wv?.postMessage) {
    if (androidBridge?.checkForUpdates) androidBridge.checkForUpdates();
    else wv?.postMessage?.('check-updates');
    a.showToast('جاري فحص التحديثات من GitHub...');
    window.setTimeout(() => a.setIsCheckingUpdates(false), 8000);
    return;
  }

  void checkForGitHubReleaseUpdate({ force: true })
    .then(async (res) => {
      if (res?.hasUpdate) {
        a.setAvailableUpdate(res);
        a.showToast(`يتوفر إصدار جديد ${res.latestVersion} — رابط التحميل جاهز بالأعلى`);
        return;
      }
      a.setAvailableUpdate(null);
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
        if (reg) await reg.update().catch(() => undefined);
      }
      a.showToast(res ? 'تم فحص التحديثات — أنت على أحدث إصدار متاح' : 'تعذر الاتصال بـ GitHub حالياً — تحقق من الإنترنت');
    })
    .finally(() => a.setIsCheckingUpdates(false));
}
