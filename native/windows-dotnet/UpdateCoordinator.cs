using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private string _lastAttemptedNativeTag = "";
        private string _lastNotifiedUpdateTag;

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

                ReleaseUpdateInfo found = await _bgServices.CheckForUpdateAsync(notifyCallback: false);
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
                bool forceNative = _pendingUpdate.RequiresNativeUpdate && HasSetupExeUrl(_pendingUpdate);
                if (forceNative)
                {
                    _lastAttemptedNativeTag = _pendingUpdate.Tag ?? "";
                }
                else if (!string.IsNullOrWhiteSpace(_pendingUpdate.WebOtaZipUrl))
                {
                    DispatchUpdateStatusToWebView("downloading", _pendingUpdate.Tag);
                    string newWwwDir = await _bgServices.ApplyWebOtaUpdateAsync(_pendingUpdate);
                    if (_isQuitting || Disposing || IsDisposed) return;
                    if (!string.IsNullOrWhiteSpace(newWwwDir))
                    {
                        string tagDone = _pendingUpdate.Tag;
                        _pendingUpdate = null;
                        RunOnUi(() =>
                        {
                            if (_isQuitting || Disposing || IsDisposed) return;
                            try
                            {
                                if (_updateMenuItem != null)
                                {
                                    _updateMenuItem.Text = "فحص التحديثات الآن";
                                }
                                DispatchUpdateStatusToWebView("applied", tagDone);
                                if (_webView?.CoreWebView2 != null)
                                {
                                    _webView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                                        VirtualAppHost,
                                        newWwwDir,
                                        CoreWebView2HostResourceAccessKind.Allow
                                    );
                                    _webView.CoreWebView2.Navigate(VirtualAppUrl + "?v=" + Uri.EscapeDataString(tagDone));
                                }
                                if (_capsuleForm != null && !_capsuleForm.IsDisposed && _webViewEnv != null)
                                {
                                    _ = _capsuleForm.AttachWebContentAsync(_webViewEnv, newWwwDir);
                                }
                                ShowTrayBalloon("تم التحديث بنجاح ✓", $"تم تحديث إيقاع اليوم فوراً إلى {tagDone}.");
                            }
                            catch (Exception ex) when (ex is InvalidOperationException || ex is COMException || ex is ObjectDisposedException) { }
                        });
                        return;
                    }
                }

                DispatchUpdateStatusToWebView("downloading", _pendingUpdate.Tag);
                ShowTrayBalloon("جاري تنزيل التحديث...", $"جاري تحميل الإصدار {_pendingUpdate.Tag}.");
                bool started = await _bgServices.DownloadAndLaunchUpdateAsync(_pendingUpdate);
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
            catch (Exception ex) when (ex is InvalidOperationException || ex is COMException || ex is ObjectDisposedException) { }
            finally
            {
                _isDownloadingUpdate = false;
            }
        }
    }
}
