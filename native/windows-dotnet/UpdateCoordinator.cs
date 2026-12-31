using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private string _lastAttemptedNativeTag = "";
        private string _lastNotifiedUpdateTag;
        private long[] _upcomingReminderMs = Array.Empty<long>();

        // Called from the download thread: the installer closes this app, so no alert may be up or near.
        private bool IsQuietForInstall() => (bool)Invoke(new Func<bool>(() => UpdateQuietWindow.IsQuiet(
            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            _activeScreenAlert != null || _heldAlerts.Count > 0, _upcomingReminderMs)));

        private static bool HasSetupExeUrl(ReleaseUpdateInfo info)
        {
            return info != null && !string.IsNullOrWhiteSpace(info.DownloadUrl)
                && info.DownloadUrl.EndsWith(".exe", StringComparison.OrdinalIgnoreCase);
        }

        private void DispatchUpdateStatusToWebView(string status, string version = "", string message = "")
        {
            if (_isQuitting || Disposing || IsDisposed || _webView?.CoreWebView2 == null) return;
            try
            {
                string detailJson = JsonSerializer.Serialize(new { status, version, message });
                _ = _webView.CoreWebView2.ExecuteScriptAsync(
                    $"window.dispatchEvent(new CustomEvent('dayrhythm:update-status', {{ detail: {detailJson} }}));"
                );
            }
            catch (Exception ex) when (ex is InvalidOperationException || ex is COMException || ex is ObjectDisposedException) { }
        }

        private async Task RunInteractiveUpdateCheckAsync()
        {
            if (_isDownloadingUpdate) return;
            DispatchUpdateStatusToWebView("checking", BackgroundServices.GetEffectiveLocalVersion());

            try
            {
                if (_pendingUpdate != null)
                {
                    await InstallPendingUpdateAsync();
                    return;
                }

                ReleaseUpdateInfo found = await _bgServices.CheckForUpdateAsync(notifyCallback: false, token: _bgServices.ShutdownToken);
                if (found == null)
                {
                    string curVer = BackgroundServices.GetEffectiveLocalVersion();
                    DispatchUpdateStatusToWebView("up_to_date", curVer);
                    ShowTrayBalloon("إيقاع اليوم محدّث ✓", $"أنت تستخدم أحدث إصدار (v{curVer}).");
                }
                else
                {
                    _pendingUpdate = found;
                    await InstallPendingUpdateAsync();
                }
            }
            catch
            {
                DispatchUpdateStatusToWebView("error", "", "تعذر فحص التحديثات — تحقق من اتصال الإنترنت.");
            }
        }

        private void HandleUpdateAvailable(ReleaseUpdateInfo info)
        {
            if (_isDownloadingUpdate || info == null) return;
            _pendingUpdate = info;
            if (_updateMenuItem != null)
                _updateMenuItem.Text = $"تثبيت التحديث الجديد ({info.Tag})";

            if (info.RequiresNativeUpdate && HasSetupExeUrl(info))
            {
                if (!string.Equals(_lastAttemptedNativeTag, info.Tag, StringComparison.OrdinalIgnoreCase))
                {
                    _ = InstallPendingUpdateAsync();
                    return;
                }
            }
            else if (!info.RequiresNativeUpdate && !string.IsNullOrWhiteSpace(info.WebOtaZipUrl))
            {
                _ = InstallPendingUpdateAsync();
                return;
            }

            if (!string.Equals(_lastNotifiedUpdateTag, info.Tag, StringComparison.OrdinalIgnoreCase))
            {
                _lastNotifiedUpdateTag = info.Tag;
                ShowTrayBalloon("يتوفر تحديث لإيقاع اليوم", $"الإصدار {info.Tag} جاهز للتثبيت.", info.Tag);
            }
        }

        private async Task InstallPendingUpdateAsync()
        {
            if (_isDownloadingUpdate || _pendingUpdate == null || _isQuitting || Disposing || IsDisposed) return;
            _isDownloadingUpdate = true;

            try
            {
                if (!_pendingUpdate.RequiresNativeUpdate)
                {
                    DispatchUpdateStatusToWebView("downloading", _pendingUpdate.Tag);
                    string directory = await _bgServices.ApplyWebOtaUpdateAsync(_pendingUpdate);
                    if (!CanDispatchUi) return;
                    if (directory != null)
                    {
                        _pendingUpdate = null;
                        ReloadStagedOta();
                    }
                    else DispatchUpdateStatusToWebView("error", "", "تعذر تحميل تحديث الواجهة حالياً.");
                    return;
                }

                if (!HasSetupExeUrl(_pendingUpdate))
                {
                    DispatchUpdateStatusToWebView("error", "", "ملف تثبيت التحديث غير متاح.");
                    return;
                }
                _lastAttemptedNativeTag = _pendingUpdate.Tag ?? "";
                DispatchUpdateStatusToWebView("downloading", _pendingUpdate.Tag);
                ShowTrayBalloon("جاري تنزيل التحديث...", $"جاري تحميل الإصدار {_pendingUpdate.Tag}.");
                bool started = await _bgServices.DownloadAndLaunchUpdateAsync(_pendingUpdate, IsQuietForInstall);
                if (started)
                {
                    _isQuitting = true;
                    if (!Disposing && !IsDisposed) Close();
                }
                else if (!_isQuitting && !Disposing && !IsDisposed)
                {
                    DispatchUpdateStatusToWebView("error", "", "تعذر تحميل التحديث حالياً.");
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine("[OTA] Install failed: " + ex.Message);
                DispatchUpdateStatusToWebView("error", "", "تعذر تثبيت التحديث حالياً.");
            }
            finally
            {
                _isDownloadingUpdate = false;
            }
        }

        private BackgroundServices.OtaRelease _otaTrial;
        private bool _otaReloadRequested;

        private void ReloadStagedOta()
        {
            _otaReloadRequested = _webViewRecovering;
            if (!_webViewRecovering && _otaTrial == null) _ = RecoverWebViewAsync(reset: true);
        }

        private void StartOtaTrial(CoreWebView2 core, BackgroundServices.OtaRelease trial)
        {
            _otaTrial = trial;
            string expectedUrl = VirtualAppUrl + "?otaBoot=" + Uri.EscapeDataString(trial.Folder);
            core.WebMessageReceived += ConfirmMountedApp;
            core.Navigate(expectedUrl);
            _ = WatchOtaBootAsync(trial, _bgServices.ShutdownToken);

            void ConfirmMountedApp(object sender, CoreWebView2WebMessageReceivedEventArgs args)
            {
                if (_otaTrial != trial || args.Source != expectedUrl || !IsMountedAppMessage(args.WebMessageAsJson)) return;
                core.WebMessageReceived -= ConfirmMountedApp;
                PostToUi(() =>
                {
                    if (_otaTrial != trial) return;
                    try
                    {
                        if (!BackgroundServices.FinishOtaBoot(trial, ready: true)) return;
                        _otaTrial = null;
                        if (_updateMenuItem != null) _updateMenuItem.Text = "فحص التحديثات الآن";
                        DispatchUpdateStatusToWebView("applied", trial.Tag);
                        ShowTrayBalloon("تم التحديث بنجاح ✓", $"تم تحديث إيقاع اليوم إلى {trial.Tag}.");
                        ResumeHeldAlert();
                    }
                    catch (Exception ex)
                    {
                        Debug.WriteLine("[OTA] Could not confirm boot: " + ex.Message);
                        FailOtaBoot(trial);
                    }
                });
            }
        }

        // The root app sends sync-uid from its mount effect, including when signed out.
        private static bool IsMountedAppMessage(string raw)
        {
            try
            {
                using var message = JsonDocument.Parse(raw);
                var root = message.RootElement;
                if (root.ValueKind == JsonValueKind.String)
                {
                    using var nested = JsonDocument.Parse(root.GetString());
                    return IsMountPayload(nested.RootElement);
                }
                return IsMountPayload(root);
            }
            catch (JsonException) { return false; }
        }

        private static bool IsMountPayload(JsonElement message) =>
            message.ValueKind == JsonValueKind.Object
            && message.TryGetProperty("type", out var type) && type.ValueKind == JsonValueKind.String
            && type.GetString() == "sync-uid" && TryReadSpircUid(message, out _);

        private async Task WatchOtaBootAsync(BackgroundServices.OtaRelease trial, CancellationToken token)
        {
            try
            {
                await Task.Delay(TimeSpan.FromSeconds(45), token);
                FailOtaBoot(trial);
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        }

        private void FailOtaBoot(BackgroundServices.OtaRelease trial)
        {
            if (!CanDispatchUi || _otaTrial != trial) return;
            try { BackgroundServices.FinishOtaBoot(trial, ready: false); }
            catch (Exception ex) { Debug.WriteLine("[OTA] Could not persist rollback: " + ex.Message); }
            _otaTrial = null;
            _ = RecoverWebViewAsync(reset: true);
        }
    }
}
