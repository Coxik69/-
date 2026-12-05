using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace SoundCloudNeon
{
    /// <summary>Small window control button drawn by hand (minimize / maximize / close).</summary>
    internal sealed class CaptionButton : Control
    {
        public enum Kind { Minimize, Maximize, Close, Restore, Home }
        public Kind ButtonKind = Kind.Minimize;

        bool hover;

        public CaptionButton(Kind kind)
        {
            ButtonKind = kind;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.SupportsTransparentBackColor, true);
            BackColor = Color.Transparent;
            Size = new Size(46, 34);
            Cursor = Cursors.Default;
        }

        protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Parent != null ? Parent.BackColor : Color.FromArgb(8, 6, 16));

            bool close = ButtonKind == Kind.Close;
            var hoverColor = close ? Color.FromArgb(240, 40, 90) : Color.FromArgb(38, 26, 60);

            if (hover)
            {
                using (var b = new SolidBrush(hoverColor))
                using (var path = Round(new Rectangle(6, 5, Width - 12, Height - 10), 8))
                    g.FillPath(b, path);
            }

            var penColor = hover ? Color.White : Color.FromArgb(190, 182, 215);
            using (var pen = new Pen(penColor, 1.15f))
            {
                int cx = Width / 2, cy = Height / 2;
                switch (ButtonKind)
                {
                    case Kind.Minimize:
                        g.DrawLine(pen, cx - 5, cy + 0.5f, cx + 5, cy + 0.5f);
                        break;
                    case Kind.Maximize:
                        g.DrawRectangle(pen, cx - 5, cy - 5, 10, 10);
                        break;
                    case Kind.Restore:
                        g.DrawRectangle(pen, cx - 5, cy - 3, 8, 8);
                        g.DrawLine(pen, cx - 3, cy - 5, cx + 5, cy - 5);
                        g.DrawLine(pen, cx + 5, cy - 5, cx + 5, cy + 3);
                        break;
                    case Kind.Close:
                        g.DrawLine(pen, cx - 5, cy - 5, cx + 5, cy + 5);
                        g.DrawLine(pen, cx + 5, cy - 5, cx - 5, cy + 5);
                        break;
                    case Kind.Home:
                        g.DrawLine(pen, cx - 6.5f, cy - 0.5f, cx, cy - 6.5f);
                        g.DrawLine(pen, cx, cy - 6.5f, cx + 6.5f, cy - 0.5f);
                        g.DrawLine(pen, cx - 4.5f, cy, cx - 4.5f, cy + 6);
                        g.DrawLine(pen, cx + 4.5f, cy, cx + 4.5f, cy + 6);
                        g.DrawLine(pen, cx - 4.5f, cy + 6, cx + 4.5f, cy + 6);
                        g.DrawLine(pen, cx, cy + 6, cx, cy + 2.5f);
                        break;
                }
            }
        }

        internal static GraphicsPath Round(Rectangle r, int radius)
        {
            var p = new GraphicsPath();
            int d = radius * 2;
            if (r.Width <= d || r.Height <= d) { p.AddEllipse(r); return p; }
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }
    }

    /// <summary>Animated equalizer bars shown in the title bar while a track plays.</summary>
    internal sealed class Equalizer : Control
    {
        readonly float[] phases = { 0.0f, 1.7f, 3.1f, 4.6f };
        readonly Timer timer;
        float t;
        bool active;

        public Equalizer()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.SupportsTransparentBackColor, true);
            BackColor = Color.Transparent;
            Size = new Size(34, 20);
            timer = new Timer { Interval = 33 };
            timer.Tick += (s, e) => { t += 0.05f; if (Visible && active) Invalidate(); };
            timer.Start();
        }

        public bool Active
        {
            get { return active; }
            set { active = value; Invalidate(); }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Parent != null ? Parent.BackColor : Color.FromArgb(8, 6, 16));

            int n = phases.Length;
            float gap = 2.5f;
            float w = (Width - gap * (n - 1)) / n;
            using (var b = new LinearGradientBrush(new Rectangle(0, 0, Width, Height), Color.FromArgb(255, 45, 149), Color.FromArgb(177, 75, 255), 0f))
            {
                for (int i = 0; i < n; i++)
                {
                    float amp = active ? (0.35f + 0.65f * (float)Math.Abs(Math.Sin(t * (1.1 + i * 0.35) + phases[i]))) : 0.15f;
                    float h = Math.Max(3f, (Height - 4) * amp);
                    float x = i * (w + gap);
                    float y = (Height - h) / 2f;
                    using (var path = CaptionButton.Round(new Rectangle((int)x, (int)y, (int)Math.Ceiling(w), (int)Math.Ceiling(h)), 2))
                        g.FillPath(b, path);
                }
            }
        }
    }

    /// <summary>Custom title bar: brand, now playing info, window buttons.</summary>
    internal sealed class TitleBar : Panel
    {
        public Label Brand = new Label();
        public Label Badge = new Label();
        public Label Track = new Label();
        public Label Sub = new Label();
        public Equalizer Bars = new Equalizer();
        public CaptionButton Home = new CaptionButton(CaptionButton.Kind.Home);
        public CaptionButton Min = new CaptionButton(CaptionButton.Kind.Minimize);
        public CaptionButton Max = new CaptionButton(CaptionButton.Kind.Maximize);
        public CaptionButton Close = new CaptionButton(CaptionButton.Kind.Close);
        readonly ToolTip tips = new ToolTip();

        public TitleBar()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
            Height = 52;
            BackColor = Color.FromArgb(8, 6, 16);
            Padding = new Padding(0);

            Brand.AutoSize = true;
            Brand.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            Brand.ForeColor = Color.FromArgb(240, 236, 255);
            Brand.Text = "SOUNDCLOUD";
            Brand.BackColor = Color.Transparent;
            Brand.Location = new Point(38, 13);
            Brand.Cursor = Cursors.Hand;

            Badge.AutoSize = true;
            Badge.Font = new Font("Segoe UI", 7.5f, FontStyle.Bold);
            Badge.ForeColor = Color.FromArgb(255, 45, 149);
            Badge.Text = "NEON";
            Badge.BackColor = Color.Transparent;

            Track.AutoSize = false;
            Track.Height = 18;
            Track.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            Track.ForeColor = Color.FromArgb(244, 240, 255);
            Track.BackColor = Color.Transparent;
            Track.TextAlign = ContentAlignment.MiddleCenter;
            Track.AutoEllipsis = true;

            Sub.AutoSize = false;
            Sub.Height = 14;
            Sub.Font = new Font("Segoe UI", 8f);
            Sub.ForeColor = Color.FromArgb(168, 158, 196);
            Sub.BackColor = Color.Transparent;
            Sub.TextAlign = ContentAlignment.MiddleCenter;
            Sub.AutoEllipsis = true;

            Controls.AddRange(new Control[] { Brand, Badge, Home, Bars, Track, Sub, Min, Max, Close });
            tips.SetToolTip(Home, "Главная (Alt+Home)");
            tips.SetToolTip(Brand, "Главная (Alt+Home)");
            Resize += (s, e) => LayoutChildren();
            LayoutChildren();
        }

        void LayoutChildren()
        {
            if (Width < 50) return;
            Brand.Location = new Point(44, 11);
            Badge.Location = new Point(44 + Brand.PreferredWidth + 8, 13);
            Home.Location = new Point(Badge.Right + 18, 9);

            int right = Width - 8;
            Close.Location = new Point(right - Close.Width, 9);
            Max.Location = new Point(Close.Left - Max.Width - 2, 9);
            Min.Location = new Point(Max.Left - Min.Width - 2, 9);

            int leftEdge = Home.Right + 22;
            int rightEdge = Min.Left - 24;
            int centerW = Math.Max(120, rightEdge - leftEdge);
            int centerX = leftEdge + centerW / 2;

            Bars.Location = new Point(centerX - 150, 16);
            Track.Bounds = new Rectangle(centerX - 122, 8, 244, 18);
            Sub.Bounds = new Rectangle(centerX - 122, 27, 244, 14);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            using (var b = new SolidBrush(Color.FromArgb(8, 6, 16)))
                g.FillRectangle(b, ClientRectangle);

            var logo = new Rectangle(16, 15, 22, 22);
            using (var path = CaptionButton.Round(logo, 7))
            using (var lg = new LinearGradientBrush(logo, Color.FromArgb(255, 45, 149), Color.FromArgb(126, 60, 255), 55f))
                g.FillPath(lg, path);

            using (var pen = new Pen(Color.FromArgb(240, 240, 255), 1.6f))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                float pad = 1.5f;
                g.DrawLine(pen, logo.X + 6, logo.Y + 15 + pad, logo.X + 6, logo.Y + 9 + pad);
                g.DrawLine(pen, logo.X + 10.5f, logo.Y + 17 + pad, logo.X + 10.5f, logo.Y + 5 + pad);
                g.DrawLine(pen, logo.X + 15, logo.Y + 15 + pad, logo.X + 15, logo.Y + 9 + pad);
            }

            using (var pen = new Pen(Color.FromArgb(34, 22, 54), 1f))
                g.DrawLine(pen, 0, Height - 1, Width, Height - 1);

            using (var b = new LinearGradientBrush(new Rectangle(0, 0, Width, 2),
                Color.FromArgb(0, 255, 45, 149), Color.FromArgb(255, 45, 149), 0f))
            {
                var blend = new ColorBlend(4);
                blend.Colors = new[] { Color.FromArgb(0, 255, 45, 149), Color.FromArgb(220, 255, 45, 149), Color.FromArgb(220, 177, 75, 255), Color.FromArgb(0, 94, 231, 255) };
                blend.Positions = new[] { 0f, 0.35f, 0.7f, 1f };
                b.InterpolationColors = blend;
                g.FillRectangle(b, new Rectangle(0, Height - 2, Width, 2));
            }
        }
    }
}
