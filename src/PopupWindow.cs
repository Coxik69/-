using System;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SoundCloudNeon
{
    /// <summary>
    /// Borderless child window for window.open() flows (OAuth sign-in, share dialogs).
    /// SoundCloud refuses to sign in when window.open() returns null, so these requests
    /// must get a real popup instead of being redirected into the main view.
    /// </summary>
    internal sealed class PopupWindow : Form
    {
        public readonly WebView2 Web = new WebView2();
        readonly Label caption = new Label();
        readonly CaptionButton close = new CaptionButton(CaptionButton.Kind.Close);

        Point dragFrom;
        bool dragging;

        public PopupWindow(string title, Size size, Point location)
        {
            Text = title;
            FormBorderStyle = FormBorderStyle.None;
            BackColor = Color.FromArgb(8, 5, 16);
            StartPosition = FormStartPosition.Manual;
            MinimumSize = new Size(420, 420);
            ShowInTaskbar = true;
            KeyPreview = true;
            DoubleBuffered = true;
            Bounds = new Rectangle(location, size);

            var head = new Panel();
            head.Dock = DockStyle.Top;
            head.Height = 38;
            head.BackColor = Color.FromArgb(10, 7, 20);
            head.Paint += delegate (object s, PaintEventArgs e)
            {
                using (var pen = new Pen(Color.FromArgb(46, 158, 128, 255)))
                    e.Graphics.DrawLine(pen, 0, head.Height - 1, head.Width, head.Height - 1);
            };

            caption.Text = title;
            caption.Dock = DockStyle.Fill;
            caption.TextAlign = ContentAlignment.MiddleLeft;
            caption.Padding = new Padding(16, 0, 0, 0);
            caption.ForeColor = Color.FromArgb(196, 188, 222);
            caption.Font = new Font("Segoe UI", 9f, FontStyle.Bold);

            close.Dock = DockStyle.Right;
            close.Width = 46;
            close.Height = 38;
            close.Click += delegate { Close(); };

            head.Controls.Add(caption);
            head.Controls.Add(close);
            foreach (Control c in new Control[] { head, caption })
            {
                c.MouseDown += DragStart;
                c.MouseMove += DragMove;
                c.MouseUp += DragEnd;
                c.MouseDoubleClick += delegate { WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; };
            }

            Web.Dock = DockStyle.Fill;
            Web.DefaultBackgroundColor = Color.FromArgb(8, 5, 16);

            Controls.Add(Web);
            Controls.Add(head);

            KeyDown += delegate (object s, KeyEventArgs e) { if (e.KeyCode == Keys.Escape) Close(); };
        }

        public void SetTitle(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return;
            caption.Text = text.Length > 70 ? text.Substring(0, 69) + "…" : text;
        }

        void DragStart(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            dragging = true;
            dragFrom = Cursor.Position;
        }

        void DragMove(object sender, MouseEventArgs e)
        {
            if (!dragging) return;
            var now = Cursor.Position;
            Location = new Point(Location.X + now.X - dragFrom.X, Location.Y + now.Y - dragFrom.Y);
            dragFrom = now;
        }

        void DragEnd(object sender, MouseEventArgs e) { dragging = false; }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.Clear(Color.FromArgb(8, 5, 16));
            using (var pen = new Pen(Color.FromArgb(56, 158, 128, 255)))
                e.Graphics.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
        }
    }
}
