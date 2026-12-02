using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DayRhythm
{
    /// <summary>
    /// Floating desktop capsule. A pure native layered window (WS_EX_LAYERED + UpdateLayeredWindow):
    /// every frame is drawn with GDI+ into a premultiplied 32-bit bitmap whose size equals the measured
    /// content, so the pill edge is true per-pixel alpha (no Region, no WebView2, no protruding strips).
    /// One fixed shape: a pure black pill with a 1px white/12% border.
    /// </summary>
    internal sealed class DesktopCapsuleForm : Form
    {
        private const int WM_NCHITTEST = 0x84;
        private const int WM_NCLBUTTONDBLCLK = 0xA3;
        private const int WM_NCRBUTTONDOWN = 0xA4;
        private const int WM_NCRBUTTONUP = 0xA5;
        private const int WM_CONTEXTMENU = 0x7B;
        private const int WM_SYSCOMMAND = 0x112;
        private const int HTCAPTION = 2;

        private static readonly Color Aqua = Color.FromArgb(127, 255, 212);
        private static readonly Color Success = Color.FromArgb(74, 222, 128);
        private static readonly Color Urgent = Color.FromArgb(255, 107, 107);
        private static readonly Color TitleColor = Color.FromArgb(228, 228, 231);
        private static readonly Color BorderColor = Color.FromArgb(31, 255, 255, 255); // rgba(255,255,255,0.12)
        private static readonly Color DividerColor = Color.FromArgb(28, 255, 255, 255);

        private readonly UserSettings _settings;
        private readonly Action _onOpenMainWindow;
        private readonly Action<bool> _onVisibilityChanged;
        private readonly Action<string, string> _onPrefsChangedByUser;

        private readonly ContextMenuStrip _contextMenu;
        private readonly ToolStripMenuItem _orientHorizItem;
        private readonly ToolStripMenuItem _orientVertItem;
        private readonly ToolStripMenuItem _sizeSmItem;
        private readonly ToolStripMenuItem _sizeMdItem;
        private readonly ToolStripMenuItem _sizeLgItem;
        private readonly Timer _savePositionTimer;
        private readonly Timer _menuDismissTimer;
        private readonly Timer _topmostTimer;
        private readonly Timer _tickTimer;

        private CapsuleStatePayload _lastPayload = new CapsuleStatePayload();
        private bool _isVertical;
        private string _sizeMode = "md";
        private int _renderW, _renderH;
        private string _lastSignature = "";
        private bool _snapPending;
        private bool _snapSecondary;
        private float _fontScale = -1f;
        private string _fontSize = "";
        private Font _emojiFont, _titleFont, _clockFont, _chipFont;

        public DesktopCapsuleForm(
            UserSettings settings,
            Action onOpenMainWindow,
            Action<bool> onVisibilityChanged,
            Action onQuickWater = null,
            Action onQuickMedication = null,
            Action<string, string> onPrefsChangedByUser = null)
        {
            _settings = settings;
            _onOpenMainWindow = onOpenMainWindow;
            _onVisibilityChanged = onVisibilityChanged;
            _onPrefsChangedByUser = onPrefsChangedByUser;

            _isVertical = string.Equals(_settings.CapsuleOrientation, "vertical", StringComparison.OrdinalIgnoreCase);
            _sizeMode = NormalizeSize(_settings.CapsuleSize);

            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            ShowInTaskbar = false;
            BackColor = Color.Black;
            Size = new Size(150, 44);

            Font menuFont = new Font("Segoe UI", 9.2f, FontStyle.Regular, GraphicsUnit.Point);
            _contextMenu = new ContextMenuStrip
            {
                RightToLeft = RightToLeft.Yes,
                Renderer = new DayRhythmMenuRenderer(),
                BackColor = Color.Black,
                ForeColor = Color.FromArgb(228, 228, 231),
                Font = menuFont,
                ShowImageMargin = true,
                Padding = new Padding(2, 4, 2, 4),
            };

            ToolStripMenuItem openMainItem = CreateMenuItem("فتح لوحة إيقاع اليوم", (_, __) => _onOpenMainWindow?.Invoke());
            _orientHorizItem = CreateMenuItem("عرضي (أفقي)", (_, __) => SetOrientation(vertical: false));
            _orientVertItem = CreateMenuItem("طولي (رأسي)", (_, __) => SetOrientation(vertical: true));
            _sizeSmItem = CreateMenuItem("حجم صغير", (_, __) => SetSizeMode("sm"));
            _sizeMdItem = CreateMenuItem("حجم متوسط", (_, __) => SetSizeMode("md"));
            _sizeLgItem = CreateMenuItem("حجم كبير", (_, __) => SetSizeMode("lg"));
            ToolStripMenuItem moveSecondaryItem = CreateMenuItem("نقل للشاشة الثانية", (_, __) => SnapToMonitor(preferSecondary: true));
            ToolStripMenuItem movePrimaryItem = CreateMenuItem("نقل للشاشة الرئيسية", (_, __) => SnapToMonitor(preferSecondary: false));
            ToolStripMenuItem hideItem = CreateMenuItem("إخفاء الكبسولة", (_, __) => HideCapsuleByUser());

            _contextMenu.Items.Add(openMainItem);
            _contextMenu.Items.Add(new ToolStripSeparator());
            _contextMenu.Items.Add(_orientHorizItem);
            _contextMenu.Items.Add(_orientVertItem);
            _contextMenu.Items.Add(new ToolStripSeparator());
            _contextMenu.Items.Add(_sizeSmItem);
            _contextMenu.Items.Add(_sizeMdItem);
            _contextMenu.Items.Add(_sizeLgItem);
            _contextMenu.Items.Add(new ToolStripSeparator());
            if (Screen.AllScreens.Length > 1)
            {
                _contextMenu.Items.Add(moveSecondaryItem);
                _contextMenu.Items.Add(movePrimaryItem);
                _contextMenu.Items.Add(new ToolStripSeparator());
            }
            _contextMenu.Items.Add(hideItem);
            SyncMenuCheckmarks();

            // Persist the position shortly after a drag ends.
            _savePositionTimer = new Timer { Interval = 400 };
            _savePositionTimer.Tick += (_, __) =>
            {
                _savePositionTimer.Stop();
                _settings.CapsuleX = Location.X;
                _settings.CapsuleY = Location.Y;
                AppConfig.SaveSettings(_settings);
            };
            LocationChanged += (_, __) =>
            {
                if (!Visible) return;
                _savePositionTimer.Stop();
                _savePositionTimer.Start();
            };

            // The window is WS_EX_NOACTIVATE, so WinForms never sees "click elsewhere": poll the mouse
            // while the menu is open and close it on any press outside.
            _menuDismissTimer = new Timer { Interval = 30 };
            _menuDismissTimer.Tick += (_, __) =>
            {
                if (!_contextMenu.Visible) { _menuDismissTimer.Stop(); return; }
                bool pressed = (GetAsyncKeyState(0x01) & 0x8000) != 0
                            || (GetAsyncKeyState(0x02) & 0x8000) != 0
                            || (GetAsyncKeyState(0x04) & 0x8000) != 0;
                if (pressed && !_contextMenu.Bounds.Contains(Cursor.Position)) _contextMenu.Close();
            };
            _contextMenu.Closed += (_, __) => _menuDismissTimer.Stop();

            // Re-assert topmost: other apps can steal the top of the z-order.
            _topmostTimer = new Timer { Interval = 2500 };
            _topmostTimer.Tick += (_, __) => { if (Visible) AssertTopMost(); };
            _topmostTimer.Start();

            // Live countdown: redraw only when the visible text actually changed.
            _tickTimer = new Timer { Interval = 250 };
            _tickTimer.Tick += (_, __) => { if (Visible) Render(force: false); };
            _tickTimer.Start();

            RestoreSavedPosition();
        }

        private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        private const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10;

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        private void AssertTopMost()
        {
            if (!IsHandleCreated || IsDisposed) return;
            SetWindowPos(Handle, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }

        protected override bool ShowWithoutActivation => true;

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= LayeredWindowHelper.WS_EX_LAYERED
                            | LayeredWindowHelper.WS_EX_TOOLWINDOW
                            | LayeredWindowHelper.WS_EX_TOPMOST
                            | LayeredWindowHelper.WS_EX_NOACTIVATE;
                return cp;
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            Render(force: true);
        }

        protected override void OnVisibleChanged(EventArgs e)
        {
            base.OnVisibleChanged(e);
            if (Visible)
            {
                Render(force: true);
                AssertTopMost();
            }
        }

        protected override void OnDpiChanged(DpiChangedEventArgs e)
        {
            base.OnDpiChanged(e);
            Render(force: true);
        }

        // Native hit-testing: the whole pill is the caption (drag), double-click opens the app,
        // right-click opens the menu. Fully transparent pixels are click-through by themselves.
        protected override void WndProc(ref Message m)
        {
            switch (m.Msg)
            {
                case WM_NCHITTEST:
                    m.Result = (IntPtr)HTCAPTION;
                    return;
                case WM_NCLBUTTONDBLCLK:
                    _onOpenMainWindow?.Invoke();
                    m.Result = IntPtr.Zero;
                    return;
                case WM_NCRBUTTONDOWN:
                    m.Result = IntPtr.Zero;
                    return;
                case WM_NCRBUTTONUP:
                case WM_CONTEXTMENU:
                    SyncMenuCheckmarks();
                    _contextMenu.Show(Cursor.Position);
                    _menuDismissTimer.Start();
                    m.Result = IntPtr.Zero;
                    return;
                case WM_SYSCOMMAND:
                    // Block maximize/restore triggered by caption double-click.
                    int cmd = m.WParam.ToInt32() & 0xFFF0;
                    if (cmd == 0xF030 || cmd == 0xF120) { m.Result = IntPtr.Zero; return; }
                    break;
            }
            base.WndProc(ref m);
        }

        // ───────────────────────── rendering ─────────────────────────

        private sealed class Block
        {
            public string Emoji = "";
            public string Title = "";
            public string Clock = "";
            public Color ClockColor = Aqua;
            public bool IsChip;
            public string ChipText = "";
            public Color ChipFg = Aqua;
            public Color ChipBg = Color.FromArgb(26, 127, 255, 212);
            public float EmojiW, EmojiH, TitleW, TitleH, ClockW, ClockH, ChipW, ChipH;
            public float W, H;
        }

        private struct SizeSpec
        {
            public float Emoji, Clock, Title, PadX, PadY, Gap, TitleMax;
        }

        private static SizeSpec SpecFor(string size)
        {
            switch (size)
            {
                case "sm": return new SizeSpec { Emoji = 14, Clock = 12, Title = 11, PadX = 14, PadY = 7, Gap = 8, TitleMax = 110 };
                case "lg": return new SizeSpec { Emoji = 18, Clock = 16, Title = 13.5f, PadX = 18, PadY = 11, Gap = 12, TitleMax = 170 };
                default: return new SizeSpec { Emoji = 16, Clock = 13.5f, Title = 12, PadX = 16, PadY = 9, Gap = 10, TitleMax = 140 };
            }
        }

        private void EnsureFonts(float scale)
        {
            if (_emojiFont != null && Math.Abs(_fontScale - scale) < 0.001f && _fontSize == _sizeMode) return;
            SizeSpec s = SpecFor(_sizeMode);
            _emojiFont?.Dispose(); _titleFont?.Dispose(); _clockFont?.Dispose(); _chipFont?.Dispose();
            _emojiFont = new Font("Segoe UI Emoji", s.Emoji * scale, FontStyle.Regular, GraphicsUnit.Pixel);
            _titleFont = new Font("Segoe UI", s.Title * scale, FontStyle.Regular, GraphicsUnit.Pixel);
            _clockFont = new Font("Segoe UI", s.Clock * scale, FontStyle.Bold, GraphicsUnit.Pixel);
            _chipFont = new Font("Segoe UI", Math.Max(10f, s.Title - 0.5f) * scale, FontStyle.Bold, GraphicsUnit.Pixel);
            _fontScale = scale;
            _fontSize = _sizeMode;
        }

        private static StringFormat MakeFormat(bool rtl, bool ellipsis)
        {
            StringFormat sf = new StringFormat(StringFormat.GenericTypographic)
            {
                Alignment = StringAlignment.Near,
                LineAlignment = StringAlignment.Center,
                Trimming = ellipsis ? StringTrimming.EllipsisCharacter : StringTrimming.None,
            };
            sf.FormatFlags |= StringFormatFlags.NoWrap | StringFormatFlags.MeasureTrailingSpaces;
            if (rtl) sf.FormatFlags |= StringFormatFlags.DirectionRightToLeft;
            return sf;
        }

        private static SizeF Measure(Graphics g, string text, Font font, bool rtl)
        {
            if (string.IsNullOrEmpty(text)) return new SizeF(0, font.GetHeight(g));
            using (StringFormat sf = MakeFormat(rtl, false))
            {
                SizeF sz = g.MeasureString(text, font, new SizeF(4000, 400), sf);
                return new SizeF((float)Math.Ceiling(sz.Width) + 1f, (float)Math.Ceiling(font.GetHeight(g)));
            }
        }

        private static void DrawText(Graphics g, string text, Font font, Color color, RectangleF rect, bool rtl, bool ellipsis)
        {
            if (string.IsNullOrEmpty(text)) return;
            using (StringFormat sf = MakeFormat(rtl, ellipsis))
            using (SolidBrush br = new SolidBrush(color))
            {
                g.DrawString(text, font, br, rect, sf);
            }
        }

        private static string FormatCountdown(long remainingMs)
        {
            if (remainingMs <= 0) return "00:00";
            long totalSec = (remainingMs + 999) / 1000;
            long h = totalSec / 3600, m = (totalSec % 3600) / 60, s = totalSec % 60;
            return h > 0 ? $"{h}:{m:00}:{s:00}" : $"{m:00}:{s:00}";
        }

        private static long NowMs() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

        private sealed class Pick
        {
            public string Emoji, Title, CountdownText;
            public bool IsNow, IsUrgent;
            public long Target;
        }

        /// <summary>Rolls to the next queued event as soon as the current target has passed.</summary>
        private static Pick PickActive(Pick primary, CapsuleQueueItem[] queue, long now, long excludeTarget)
        {
            if (primary.Target > 0 && primary.Target <= now && queue != null)
            {
                CapsuleQueueItem next = queue.FirstOrDefault(q => q.targetEpochMs > now && q.targetEpochMs != excludeTarget);
                if (next != null)
                {
                    return new Pick
                    {
                        Emoji = next.emoji, Title = next.title, CountdownText = next.countdownText,
                        IsNow = next.isNow, IsUrgent = next.isUrgent, Target = next.targetEpochMs,
                    };
                }
            }
            return primary;
        }

        private static void ApplyClock(Block b, Pick p, long now)
        {
            b.Emoji = string.IsNullOrWhiteSpace(p.Emoji) ? "📅" : p.Emoji;
            b.Title = p.Title ?? "";
            bool urgent;
            if (p.Target > 0)
            {
                long rem = Math.Max(0, p.Target - now);
                b.Clock = FormatCountdown(rem);
                urgent = rem <= 60000;
            }
            else
            {
                string t = (p.CountdownText ?? "").Trim();
                b.Clock = string.IsNullOrEmpty(t) || t == "الآن" ? "00:00" : t;
                urgent = p.IsUrgent;
            }
            b.ClockColor = urgent ? Urgent : (p.IsNow ? Success : Aqua);
        }

        private List<Block> BuildBlocks(long now)
        {
            CapsuleStatePayload p = _lastPayload;
            List<Block> blocks = new List<Block>();

            Pick primary = PickActive(
                new Pick { Emoji = p.emoji, Title = p.title, CountdownText = p.countdownText, IsNow = p.isNow, IsUrgent = p.isUrgent, Target = p.targetEpochMs },
                p.upcomingQueue, now, 0);
            Block b1 = new Block();
            ApplyClock(b1, primary, now);
            blocks.Add(b1);

            if (p.hasSecondaryTimer)
            {
                Pick secondary = PickActive(
                    new Pick { Emoji = p.secondaryEmoji, Title = p.secondaryTitle, CountdownText = p.secondaryCountdownText, IsNow = p.secondaryIsNow, IsUrgent = p.secondaryIsUrgent, Target = p.secondaryTargetEpochMs },
                    p.upcomingQueue, now, primary.Target);
                if (secondary.Target <= 0 || secondary.Target > now)
                {
                    Block b2 = new Block();
                    ApplyClock(b2, secondary, now);
                    blocks.Add(b2);
                }
            }

            if (p.phoneCharging && p.phoneBatteryPct >= 0)
            {
                bool full = p.phoneBatteryPct >= p.phoneChargeLimitPct;
                Block chip = new Block
                {
                    IsChip = true,
                    ChipText = "⚡" + p.phoneBatteryPct + "%" + (p.phoneChargeEtaMin > 0 ? " · " + p.phoneChargeEtaMin + "د" : ""),
                    ChipFg = full ? Success : Aqua,
                    ChipBg = full ? Color.FromArgb(38, 74, 222, 128) : Color.FromArgb(26, 127, 255, 212),
                };
                blocks.Add(chip);
            }
            return blocks;
        }

        private void Render(bool force)
        {
            if (!IsHandleCreated || IsDisposed) return;
            float scale = Math.Max(0.75f, DeviceDpi / 96f);
            EnsureFonts(scale);
            SizeSpec spec = SpecFor(_sizeMode);
            float padX = spec.PadX * scale, padY = spec.PadY * scale, gap = spec.Gap * scale;
            float titleMax = spec.TitleMax * scale;
            bool vertical = _isVertical;

            List<Block> blocks = BuildBlocks(NowMs());
            string signature = (vertical ? "v" : "h") + _sizeMode + scale + "|" +
                string.Join("|", blocks.Select(b => b.IsChip ? "c" + b.ChipText : b.Emoji + "/" + b.Title + "/" + b.Clock));
            if (!force && signature == _lastSignature) return;
            _lastSignature = signature;

            // Measure.
            using (Bitmap scratch = new Bitmap(1, 1, PixelFormat.Format32bppPArgb))
            using (Graphics mg = Graphics.FromImage(scratch))
            {
                mg.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                float rowH = Math.Max(Measure(mg, "📅", _emojiFont, false).Height,
                             Math.Max(Measure(mg, "ا", _titleFont, true).Height, Measure(mg, "00", _clockFont, false).Height));
                foreach (Block b in blocks)
                {
                    if (b.IsChip)
                    {
                        SizeF c = Measure(mg, b.ChipText, _chipFont, true);
                        b.ChipW = c.Width + 12f * scale;
                        b.ChipH = c.Height + 4f * scale;
                        b.W = b.ChipW;
                        b.H = b.ChipH;
                        continue;
                    }
                    SizeF e = Measure(mg, b.Emoji, _emojiFont, false);
                    SizeF t = Measure(mg, b.Title, _titleFont, true);
                    SizeF k = Measure(mg, b.Clock, _clockFont, false);
                    b.EmojiW = e.Width; b.EmojiH = e.Height;
                    b.TitleW = Math.Min(t.Width, titleMax); b.TitleH = t.Height;
                    b.ClockW = k.Width; b.ClockH = k.Height;
                    float inner = gap * 0.6f;
                    if (vertical)
                    {
                        b.W = Math.Max(b.EmojiW, Math.Max(b.TitleW, b.ClockW));
                        b.H = b.EmojiH + (b.TitleW > 0 ? b.TitleH : 0) + b.ClockH;
                    }
                    else
                    {
                        b.W = b.EmojiW + inner + (b.TitleW > 0 ? b.TitleW + inner : 0) + b.ClockW;
                        b.H = rowH;
                    }
                }

                float sep = gap * 2 + 1;
                float w, h;
                float edgeY = padY;
                if (vertical)
                {
                    w = padX * 2 + blocks.Max(b => b.W);
                    edgeY = padY + w * 0.18f; // keep content clear of the round ends
                    h = edgeY * 2 + blocks.Sum(b => b.H) + (blocks.Count - 1) * sep;
                }
                else
                {
                    w = padX * 2 + blocks.Sum(b => b.W) + (blocks.Count - 1) * sep;
                    h = padY * 2 + rowH;
                }
                int pw = Math.Max(2, (int)Math.Ceiling(w));
                int ph = Math.Max(2, (int)Math.Ceiling(h));
                Draw(blocks, pw, ph, vertical, padX, edgeY, gap, scale, rowH);
            }
        }

        private void Draw(List<Block> blocks, int pw, int ph, bool vertical, float padX, float edgeY, float gap, float scale, float rowH)
        {
            using (Bitmap bmp = new Bitmap(pw, ph, PixelFormat.Format32bppPArgb))
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.Clear(Color.Transparent);
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.CompositingQuality = CompositingQuality.HighQuality;
                g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

                // Pill: pure #000000 fill over the exact bounds, then a crisp 1px antialiased border.
                float radius = Math.Min(pw, ph) / 2f;
                using (GraphicsPath fillPath = LayeredWindowHelper.CreateRoundedPath(new RectangleF(0, 0, pw, ph), radius))
                using (SolidBrush fill = new SolidBrush(Color.FromArgb(255, 0, 0, 0)))
                {
                    g.FillPath(fill, fillPath);
                }
                using (GraphicsPath borderPath = LayeredWindowHelper.CreateRoundedPath(new RectangleF(0.5f, 0.5f, pw - 1f, ph - 1f), radius - 0.5f))
                using (Pen border = new Pen(BorderColor, 1f))
                {
                    g.DrawPath(border, borderPath);
                }

                float inner = gap * 0.6f;
                if (vertical)
                {
                    float y = edgeY;
                    float cx = pw / 2f;
                    for (int i = 0; i < blocks.Count; i++)
                    {
                        Block b = blocks[i];
                        if (i > 0)
                        {
                            y += gap;
                            using (Pen dp = new Pen(DividerColor, 1f))
                                g.DrawLine(dp, cx - b.W / 2f, y, cx + b.W / 2f, y);
                            y += gap + 1;
                        }
                        if (b.IsChip)
                        {
                            DrawChip(g, b, cx - b.ChipW / 2f, y, scale);
                        }
                        else
                        {
                            float yy = y;
                            DrawText(g, b.Emoji, _emojiFont, Color.FromArgb(235, 255, 255, 255), new RectangleF(cx - b.EmojiW / 2f, yy, b.EmojiW, b.EmojiH), false, false);
                            yy += b.EmojiH;
                            if (b.TitleW > 0)
                            {
                                DrawText(g, b.Title, _titleFont, TitleColor, new RectangleF(cx - b.TitleW / 2f, yy, b.TitleW, b.TitleH), true, true);
                                yy += b.TitleH;
                            }
                            DrawText(g, b.Clock, _clockFont, b.ClockColor, new RectangleF(cx - b.ClockW / 2f, yy, b.ClockW, b.ClockH), false, false);
                        }
                        y += b.H;
                    }
                }
                else
                {
                    // Right-to-left: first block sits at the right edge.
                    float x = pw - padX;
                    float midY = ph / 2f;
                    for (int i = 0; i < blocks.Count; i++)
                    {
                        Block b = blocks[i];
                        if (i > 0)
                        {
                            x -= gap;
                            using (Pen dp = new Pen(DividerColor, 1f))
                                g.DrawLine(dp, x, midY - rowH * 0.32f, x, midY + rowH * 0.32f);
                            x -= gap + 1;
                        }
                        if (b.IsChip)
                        {
                            DrawChip(g, b, x - b.ChipW, midY - b.ChipH / 2f, scale);
                        }
                        else
                        {
                            float top = midY - rowH / 2f;
                            float cur = x;
                            DrawText(g, b.Emoji, _emojiFont, Color.FromArgb(235, 255, 255, 255), new RectangleF(cur - b.EmojiW, top, b.EmojiW, rowH), false, false);
                            cur -= b.EmojiW + inner;
                            if (b.TitleW > 0)
                            {
                                DrawText(g, b.Title, _titleFont, TitleColor, new RectangleF(cur - b.TitleW, top, b.TitleW, rowH), true, true);
                                cur -= b.TitleW + inner;
                            }
                            DrawText(g, b.Clock, _clockFont, b.ClockColor, new RectangleF(cur - b.ClockW, top, b.ClockW, rowH), false, false);
                        }
                        x -= b.W;
                    }
                }

                // Position: keep the bottom-left corner when the size changes; stay inside the work area.
                Point pos = ComputePosition(pw, ph);
                _renderW = pw;
                _renderH = ph;
                LayeredWindowHelper.ApplyPremultipliedBitmap(this, bmp, pos);
            }
        }

        private void DrawChip(Graphics g, Block b, float x, float y, float scale)
        {
            RectangleF r = new RectangleF(x, y, b.ChipW, b.ChipH);
            using (GraphicsPath p = LayeredWindowHelper.CreateRoundedPath(r, b.ChipH / 2f))
            using (SolidBrush bg = new SolidBrush(b.ChipBg))
            {
                g.FillPath(bg, p);
            }
            DrawText(g, b.ChipText, _chipFont, b.ChipFg, new RectangleF(x + 6f * scale, y, b.ChipW - 12f * scale, b.ChipH), true, false);
        }

        private Point ComputePosition(int w, int h)
        {
            if (_snapPending)
            {
                _snapPending = false;
                Rectangle swa = ResolveTargetScreen(_snapSecondary).WorkingArea;
                return new Point(swa.Left + 16, swa.Bottom - h - 12);
            }
            Point cur = Location;
            int curH = _renderH > 0 ? _renderH : h;
            Rectangle wa = Screen.FromPoint(cur).WorkingArea;
            int x = Math.Min(Math.Max(cur.X, wa.Left), Math.Max(wa.Left, wa.Right - w));
            int y = Math.Min(Math.Max(cur.Y + curH - h, wa.Top), Math.Max(wa.Top, wa.Bottom - h));
            return new Point(x, y);
        }

        // ───────────────────────── menu / settings ─────────────────────────

        private static ToolStripMenuItem CreateMenuItem(string text, EventHandler onClick)
        {
            return new ToolStripMenuItem(text, null, onClick)
            {
                Padding = new Padding(4, 4, 4, 4),
            };
        }

        private void SyncMenuCheckmarks()
        {
            _orientHorizItem.Checked = !_isVertical;
            _orientVertItem.Checked = _isVertical;
            _sizeSmItem.Checked = _sizeMode == "sm";
            _sizeMdItem.Checked = _sizeMode == "md";
            _sizeLgItem.Checked = _sizeMode == "lg";
        }

        private static string NormalizeSize(string s)
        {
            if (string.Equals(s, "sm", StringComparison.OrdinalIgnoreCase)) return "sm";
            if (string.Equals(s, "lg", StringComparison.OrdinalIgnoreCase)) return "lg";
            return "md";
        }

        // A right-click change is reported to the app so it adopts the choice and syncs it to the phone.
        private void SetOrientation(bool vertical)
        {
            _isVertical = vertical;
            _settings.CapsuleOrientation = vertical ? "vertical" : "horizontal";
            AppConfig.SaveSettings(_settings);
            SyncMenuCheckmarks();
            Render(force: true);
            _onPrefsChangedByUser?.Invoke(_settings.CapsuleOrientation, _sizeMode);
        }

        private void SetSizeMode(string mode)
        {
            _sizeMode = NormalizeSize(mode);
            _settings.CapsuleSize = _sizeMode;
            AppConfig.SaveSettings(_settings);
            SyncMenuCheckmarks();
            Render(force: true);
            _onPrefsChangedByUser?.Invoke(_isVertical ? "vertical" : "horizontal", _sizeMode);
        }

        public CapsuleStatePayload GetLastPayload() => _lastPayload;

        public void UpdateState(CapsuleStatePayload payload)
        {
            if (payload == null) return;
            _lastPayload = payload;
            if (!string.IsNullOrWhiteSpace(payload.orientation))
            {
                bool nextVert = string.Equals(payload.orientation, "vertical", StringComparison.OrdinalIgnoreCase);
                if (nextVert != _isVertical)
                {
                    _isVertical = nextVert;
                    _settings.CapsuleOrientation = nextVert ? "vertical" : "horizontal";
                    AppConfig.SaveSettings(_settings);
                }
            }
            if (!string.IsNullOrWhiteSpace(payload.size))
            {
                string nextSize = NormalizeSize(payload.size);
                if (nextSize != _sizeMode)
                {
                    _sizeMode = nextSize;
                    _settings.CapsuleSize = nextSize;
                    AppConfig.SaveSettings(_settings);
                }
            }
            SyncMenuCheckmarks();
            if (Visible) Render(force: false);
        }

        public void ShowFloating()
        {
            if (!Visible) Show();
            TopMost = true;
            AssertTopMost();
        }

        private void HideCapsuleByUser()
        {
            Hide();
            _settings.ShowDesktopCapsule = false;
            AppConfig.SaveSettings(_settings);
            _onVisibilityChanged?.Invoke(false);
        }

        /// <summary>Hides until the next alert/show; keeps the saved "show capsule" setting intact.</summary>
        public void DismissTemporarily()
        {
            Hide();
        }

        private Screen ResolveTargetScreen(bool preferSecondary)
        {
            if (preferSecondary)
            {
                Screen secondary = Screen.AllScreens.FirstOrDefault(s => !s.Primary);
                if (secondary != null) return secondary;
            }
            return Screen.PrimaryScreen ?? Screen.AllScreens.First();
        }

        private void RestoreSavedPosition()
        {
            if (_settings.CapsuleX.HasValue && _settings.CapsuleY.HasValue)
            {
                Point saved = new Point(_settings.CapsuleX.Value, _settings.CapsuleY.Value);
                foreach (Screen scr in Screen.AllScreens)
                {
                    if (scr.WorkingArea.IntersectsWith(new Rectangle(saved, Size)))
                    {
                        Location = saved;
                        return;
                    }
                }
            }
            // No saved spot: snap on the first render, when the real height is known.
            _snapSecondary = _settings.AlertsOnSecondaryScreen;
            _snapPending = true;
        }

        public void SnapToMonitor(bool preferSecondary)
        {
            _snapSecondary = preferSecondary;
            _snapPending = true;
            if (IsHandleCreated) Render(force: true);
            _settings.CapsuleX = Location.X;
            _settings.CapsuleY = Location.Y;
            AppConfig.SaveSettings(_settings);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _savePositionTimer?.Stop();
                _savePositionTimer?.Dispose();
                _menuDismissTimer?.Dispose();
                _topmostTimer?.Dispose();
                _tickTimer?.Dispose();
                _contextMenu?.Dispose();
                _emojiFont?.Dispose(); _titleFont?.Dispose(); _clockFont?.Dispose(); _chipFont?.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
