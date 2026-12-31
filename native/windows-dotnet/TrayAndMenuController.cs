using System;
using System.Drawing;
using System.Linq;
using System.Text.Json;
using System.Windows.Forms;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private string _balloonUpdateTag;

        private void InitializeTray(Icon appIcon)
        {
            ContextMenuStrip menu = new ContextMenuStrip
            {
                RightToLeft = RightToLeft.Yes,
                Renderer = new DayRhythmMenuRenderer(),
                BackColor = Color.FromArgb(11, 14, 20),
                ForeColor = Color.FromArgb(228, 228, 231),
                Font = new Font("Segoe UI", 9.2f, FontStyle.Regular, GraphicsUnit.Point),
                Padding = new Padding(2, 4, 2, 4),
            };

            ToolStripMenuItem titleItem = new ToolStripMenuItem($"إيقاع اليوم | DayRhythm (v{BackgroundServices.GetEffectiveLocalVersion()})")
            {
                Enabled = false,
            };
            _wsStatusItem = new ToolStripMenuItem($"المزامنة: {_wsStatusText}")
            {
                Enabled = false,
            };

            ToolStripMenuItem openItem = new ToolStripMenuItem("فتح اليوم", null, (_, __) => ShowAndFocusWindow());
            ToolStripMenuItem reloadItem = new ToolStripMenuItem("تحديث الواجهة", null, (_, __) => _webView?.Reload());

            _capsuleMenuItem = new ToolStripMenuItem("كبسولة سطح المكتب العائمة")
            {
                CheckOnClick = true,
                Checked = _settings.ShowDesktopCapsule,
            };
            _capsuleMenuItem.CheckedChanged += (_, __) =>
            {
                bool show = _capsuleMenuItem.Checked;
                _settings.ShowDesktopCapsule = show;
                AppConfig.SaveSettings(_settings);
                if (show) _capsuleForm?.ShowFloating();
                else _capsuleForm?.Hide();
                PushWindowsPrefsToWeb(); // also reached by the capsule's own "hide" menu item
            };

            _updateMenuItem = new ToolStripMenuItem("فحص التحديثات الآن", null, async (_, __) =>
            {
                await RunInteractiveUpdateCheckAsync();
            });

            _autoLaunchMenuItem = new ToolStripMenuItem("التشغيل تلقائياً مع ويندوز")
            {
                CheckOnClick = true,
                Checked = _settings.AutoLaunch,
            };
            _autoLaunchMenuItem.CheckedChanged += (_, __) =>
            {
                if (_settings.AutoLaunch == _autoLaunchMenuItem.Checked) return;
                _settings.AutoLaunch = _autoLaunchMenuItem.Checked;
                AppConfig.SaveSettings(_settings);
                AppConfig.ApplyAutoLaunch(_settings.AutoLaunch);
                PushWindowsPrefsToWeb();
            };

            ToolStripMenuItem exitItem = new ToolStripMenuItem("إغلاق نهائي", null, (_, __) =>
            {
                _isQuitting = true;
                Close();
            });

            _secondaryScreenMenuItem = new ToolStripMenuItem("إظهار الإشعارات على الشاشة الثانية تلقائياً")
            {
                CheckOnClick = true,
                Checked = _settings.AlertsOnSecondaryScreen,
            };
            _secondaryScreenMenuItem.CheckedChanged += (_, __) =>
            {
                _settings.AlertsOnSecondaryScreen = _secondaryScreenMenuItem.Checked;
                AppConfig.SaveSettings(_settings);
                PushWindowsPrefsToWeb();
            };

            menu.Items.Add(titleItem);
            menu.Items.Add(_wsStatusItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(openItem);
            menu.Items.Add(_capsuleMenuItem);
            menu.Items.Add(_secondaryScreenMenuItem);
            menu.Items.Add(reloadItem);
            var shieldMenu = new ToolStripMenuItem("درع الشاشة");
            shieldMenu.DropDownItems.Add($"درع الشاشة: تأجيل {DefaultShieldSnoozeMinutes} د", null, (_, _) => _screenShield.Snooze(DefaultShieldSnoozeMinutes));
            shieldMenu.DropDownItems.Add("استعادة الألوان", null, (_, _) => _screenShield.RestoreColors());
            var hdrStatus = new ToolStripMenuItem("HDR / ACM: تأثير الألوان متوقف") { Enabled = false };
            shieldMenu.DropDownItems.Add(hdrStatus);
            shieldMenu.DropDownOpening += (_, _) => hdrStatus.Visible = _screenShield.CurrentStatus.HdrBypassed;
            menu.Items.Add(shieldMenu);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(_updateMenuItem);
            menu.Items.Add(_autoLaunchMenuItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(exitItem);

            _trayIcon = new NotifyIcon
            {
                Icon = appIcon ?? SystemIcons.Application,
                Text = "إيقاع اليوم | DayRhythm",
                ContextMenuStrip = menu,
                Visible = true,
            };

            _trayIcon.Click += (_, e) =>
            {
                if (e is MouseEventArgs me && me.Button == MouseButtons.Left)
                {
                    ShowAndFocusWindow();
                }
            };
            _trayIcon.BalloonTipClicked += async (_, __) =>
            {
                string tag = _balloonUpdateTag;
                _balloonUpdateTag = null;
                if (tag != null && string.Equals(tag, _pendingUpdate?.Tag, StringComparison.OrdinalIgnoreCase))
                    await InstallPendingUpdateAsync();
                else ShowAndFocusWindow();
            };
        }

        private bool _isRestoring;
        private FormWindowState _restoreState = FormWindowState.Normal;

        private void ShowAndFocusWindow()
        {
            if (_isRestoring || _isQuitting || Disposing || IsDisposed || !IsHandleCreated) return;
            _isRestoring = true;
            try
            {
                if (WindowState == FormWindowState.Minimized)
                {
                    WindowState = _restoreState;
                }
                Show();
                // Its monitor may have been unplugged while it sat in the tray.
                if (WindowState == FormWindowState.Normal && !Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(Bounds)))
                    CenterToScreen();
                Activate();
                BringToFront();
            }
            finally
            {
                _isRestoring = false;
            }
        }

        private void UpdateWsStatus(string status)
        {
            _wsStatusText = status;
            if (_wsStatusItem != null)
            {
                _wsStatusItem.Text = $"المزامنة: {status}";
            }
            if (_trayIcon != null)
            {
                string tip = $"إيقاع اليوم | {status}";
                _trayIcon.Text = tip.Length > 63 ? tip.Substring(0, 63) : tip;
            }
        }

        private void ShowTrayBalloon(string title, string body, string updateTag = null)
        {
            if (_isQuitting || _trayIcon?.Visible != true) return;
            _balloonUpdateTag = updateTag;
            _trayIcon.ShowBalloonTip(5000, title, body, ToolTipIcon.Info);
        }

        private void InitializeDesktopCapsule()
        {
            _capsuleForm = new DesktopCapsuleForm(
                _settings,
                onOpenMainWindow: ShowAndFocusWindow,
                onVisibilityChanged: isVisible => RunOnUi(() =>
                {
                    if (_capsuleMenuItem != null && _capsuleMenuItem.Checked != isVisible)
                    {
                        _capsuleMenuItem.Checked = isVisible;
                    }
                }),
                onQuickWater: () => DispatchToWeb("window.dispatchEvent(new CustomEvent('dayrhythm:water-confirmed'));"),
                onQuickMedication: () => DispatchToWeb("window.dispatchEvent(new CustomEvent('dayrhythm:quick-med-confirm'));"),
                onPrefsChangedByUser: (orientation, size) =>
                {
                    string detailJson = JsonSerializer.Serialize(new { orientation, size });
                    DispatchToWeb($"window.dispatchEvent(new CustomEvent('dayrhythm:capsule-prefs', {{ detail: {detailJson} }}));");
                }
            );
            _capsuleForm.FocusActionRequested += detail => _ = TryDispatchAppEventAsync("dayrhythm:focus-action", detail);
            _capsuleForm.ShimmerChanged += PushWindowsPrefsToWeb;
            _capsuleForm.SetPresentationPrivacy(_presence.Presenting);
            _capsuleForm.ShowFloating();
        }

        private void OnMainFormResize(object sender, EventArgs e)
        {
            if (WindowState != FormWindowState.Minimized) _restoreState = WindowState;
            if (!_isQuitting && !_isRestoring && WindowState == FormWindowState.Minimized)
            {
                Hide();
            }
        }

        private void OnMainFormClosing(object sender, FormClosingEventArgs e)
        {
            if (!_isQuitting && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                Hide();
                return;
            }

            // Windows may still cancel the shutdown; OnMainFormClosed cleans up if it does not.
            if (e.CloseReason != CloseReason.WindowsShutDown) ReleaseOnExit();
        }
    }
}
