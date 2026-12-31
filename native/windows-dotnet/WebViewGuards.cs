using System;
using Microsoft.Web.WebView2.Core;

namespace DayRhythm
{
    /// <summary>What the app's own pages may ask the WebView for.</summary>
    internal static class WebViewGuards
    {
        internal static bool IsAllowedPermission(CoreWebView2PermissionKind kind) => kind is
            CoreWebView2PermissionKind.Microphone or CoreWebView2PermissionKind.Geolocation
            or CoreWebView2PermissionKind.Notifications or CoreWebView2PermissionKind.ClipboardRead
            or CoreWebView2PermissionKind.Autoplay or CoreWebView2PermissionKind.MultipleAutomaticDownloads;

        /// <summary>Main window: the app gets the listed permissions only; other pages never get the microphone.</summary>
        internal static void OnAppPermission(object sender, CoreWebView2PermissionRequestedEventArgs args)
        {
            if (MainForm.IsAppMessageSource(args.Uri))
                args.State = IsAllowedPermission(args.PermissionKind)
                    ? CoreWebView2PermissionState.Allow
                    : CoreWebView2PermissionState.Deny;
            else if (args.PermissionKind == CoreWebView2PermissionKind.Microphone)
                args.State = CoreWebView2PermissionState.Deny;
        }

        /// <summary>Capsule and alert pages show one local page: no leaving it, no windows, no permissions.</summary>
        internal static void LockDown(CoreWebView2 core)
        {
            core.NavigationStarting += (_, args) => args.Cancel = !MainForm.IsAppMessageSource(args.Uri);
            core.NewWindowRequested += (_, args) => args.Handled = true;
            core.PermissionRequested += (_, args) => args.State = CoreWebView2PermissionState.Deny;
            core.LaunchingExternalUriScheme += (_, args) => args.Cancel = true;
        }
    }
}
