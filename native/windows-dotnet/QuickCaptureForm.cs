using System;
using System.Drawing;
using System.Windows.Forms;

namespace DayRhythm
{
    internal sealed class QuickCaptureForm : Form
    {
        private readonly TextBox _input = new() { MaxLength = 200, Dock = DockStyle.Fill };
        private readonly Label _status = new() { Dock = DockStyle.Fill, AutoSize = true };
        private readonly Button _save = new() { Text = "حفظ", Dock = DockStyle.Fill, Enabled = false };

        internal QuickCaptureForm(Func<string, bool> submit)
        {
            Text = "التقاط سريع";
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            TopMost = true;
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(392, 148);
            RightToLeft = RightToLeft.Yes;
            RightToLeftLayout = true;
            BackColor = Color.FromArgb(24, 24, 27);
            ForeColor = Color.White;
            _input.AccessibleName = "المهمة";
            _input.PlaceholderText = "اكتب المهمة";
            _input.Font = new Font(SystemFonts.MessageBoxFont.FontFamily, 13);
            _input.BackColor = Color.Black;
            _input.ForeColor = Color.White;
            var cancel = new Button { Text = "إغلاق", DialogResult = DialogResult.Cancel, Dock = DockStyle.Fill };
            var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(12), ColumnCount = 2, RowCount = 3 };
            layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
            layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 40));
            layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 48));
            layout.Controls.Add(_input, 0, 0);
            layout.SetColumnSpan(_input, 2);
            layout.Controls.Add(_status, 0, 1);
            layout.SetColumnSpan(_status, 2);
            layout.Controls.Add(_save, 0, 2);
            layout.Controls.Add(cancel, 1, 2);
            Controls.Add(layout);
            AcceptButton = _save;
            CancelButton = cancel;
            Shown += (_, _) => _input.Focus();
            _input.TextChanged += (_, _) => _save.Enabled = !string.IsNullOrWhiteSpace(_input.Text);
            _save.Click += (_, _) =>
            {
                string text = _input.Text.Trim();
                if (text.Length == 0) return;
                if (submit(text)) Close();
                else _status.Text = "تعذّر حفظ المهمة. حاول مرة أخرى.";
            };
            cancel.Click += (_, _) => Close();
        }
    }
}
