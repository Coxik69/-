using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Text.RegularExpressions;
using System.Windows.Forms;

namespace SoundCloudNeon
{
    /// <summary>Small window control button drawn by hand (minimize / maximize / close).</summary>
    internal sealed class CaptionButton : Control
    {
        public enum Kind { Minimize, Maximize, Close, Restore, Home, Stats, Skin, Island }
        public Kind ButtonKind = Kind.Minimize;
        public Color Accent = Color.FromArgb(255, 45, 149);
        public Color Glyph = Color.FromArgb(190, 182, 215);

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

            bool close = ButtonKind == Kind.Close;
            var hoverColor = close
                ? Color.FromArgb(240, 40, 90)
                : Color.FromArgb(70, Accent.R, Accent.G, Accent.B);

            if (hover)
            {
                using (var b = new SolidBrush(hoverColor))
                using (var path = Round(new Rectangle(6, 5, Width - 12, Height - 10), 8))
                    g.FillPath(b, path);
            }

            var penColor = hover ? Color.White : (close ? Color.FromArgb(210, 196, 220) : Glyph);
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
                    case Kind.Stats:
                        g.DrawLine(pen, cx - 5, cy + 5, cx - 5, cy + 1);
                        g.DrawLine(pen, cx, cy + 5, cx, cy - 4);
                        g.DrawLine(pen, cx + 5, cy + 5, cx + 5, cy - 1);
                        break;
                    case Kind.Skin:
                        g.DrawEllipse(pen, cx - 6, cy - 6, 12, 12);
                        using (var dot = new SolidBrush(hover ? Color.White : Glyph))
                        {
                            g.FillEllipse(dot, cx - 1, cy - 5.2f, 2, 2);
                            g.FillEllipse(dot, cx - 5.2f, cy - 1, 2, 2);
                            g.FillEllipse(dot, cx + 3.2f, cy - 1, 2, 2);
                        }
                        break;
                    case Kind.Island:
                        using (var pill = Round(new Rectangle(cx - 8, cy - 4, 16, 8), 4))
                        {
                            if (hover) { using (var pb = new SolidBrush(Color.White)) g.FillPath(pb, pill); }
                            else g.DrawPath(pen, pill);
                        }
                        using (var dot = new SolidBrush(hover ? Color.FromArgb(30, 20, 40) : Accent))
                            g.FillEllipse(dot, cx - 4.2f, cy - 1.6f, 3.2f, 3.2f);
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

        public Color Accent1 = Color.FromArgb(255, 45, 149);
        public Color Accent2 = Color.FromArgb(177, 75, 255);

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

            int n = phases.Length;
            float gap = 2.5f;
            float w = (Width - gap * (n - 1)) / n;
            using (var b = new LinearGradientBrush(new Rectangle(0, 0, Width, Height), Accent1, Accent2, 0f))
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

    /// <summary>Custom title bar: brand, now playing info, window buttons.
    /// It stays visible at all times and repaints itself with the palette and
    /// background photo chosen in the app's appearance settings.</summary>
    internal sealed class TitleBar : Panel
    {
        public Label Brand = new Label();
        public Label Badge = new Label();
        public Label Track = new Label();
        public Label Sub = new Label();
        public Equalizer Bars = new Equalizer();
        public CaptionButton Home = new CaptionButton(CaptionButton.Kind.Home);
        public CaptionButton Island = new CaptionButton(CaptionButton.Kind.Island);
        public CaptionButton Stats = new CaptionButton(CaptionButton.Kind.Stats);
        public CaptionButton Skin = new CaptionButton(CaptionButton.Kind.Skin);
        public CaptionButton Min = new CaptionButton(CaptionButton.Kind.Minimize);
        public CaptionButton Max = new CaptionButton(CaptionButton.Kind.Maximize);
        public CaptionButton Close = new CaptionButton(CaptionButton.Kind.Close);
        readonly ToolTip tips = new ToolTip();

        Color barBg = Color.FromArgb(8, 6, 16);
        Color barText = Color.FromArgb(240, 236, 255);
        Color barMuted = Color.FromArgb(168, 158, 196);
        Color accent1 = Color.FromArgb(255, 45, 149);
        Color accent2 = Color.FromArgb(139, 61, 255);
        int photoDim = 55;
        Bitmap photo;
        string photoKey = "";

        public TitleBar()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            Height = 52;
            BackColor = Color.FromArgb(8, 6, 16);
            Padding = new Padding(0);

            Brand.AutoSize = true;
            Brand.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            Brand.Text = "SOUNDCLOUD";
            Brand.BackColor = Color.Transparent;
            Brand.Location = new Point(38, 13);
            Brand.Cursor = Cursors.Hand;

            Badge.AutoSize = true;
            Badge.Font = new Font("Segoe UI", 7.5f, FontStyle.Bold);
            Badge.Text = "NEON";
            Badge.BackColor = Color.Transparent;

            Track.AutoSize = false;
            Track.Height = 18;
            Track.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            Track.BackColor = Color.Transparent;
            Track.TextAlign = ContentAlignment.MiddleCenter;
            Track.AutoEllipsis = true;

            Sub.AutoSize = false;
            Sub.Height = 14;
            Sub.Font = new Font("Segoe UI", 8f);
            Sub.BackColor = Color.Transparent;
            Sub.TextAlign = ContentAlignment.MiddleCenter;
            Sub.AutoEllipsis = true;

            Controls.AddRange(new Control[] { Brand, Badge, Home, Bars, Track, Sub, Island, Stats, Skin, Min, Max, Close });
            tips.SetToolTip(Home, "Главная (Alt+Home)");
            tips.SetToolTip(Brand, "Главная (Alt+Home)");
            tips.SetToolTip(Island, "Свернуть в остров (Ctrl+Alt+M)");
            tips.SetToolTip(Stats, "Статистика прослушивания");
            tips.SetToolTip(Skin, "Оформление и виджеты");
            Island.Size = new Size(34, 34);
            Stats.Size = new Size(34, 34);
            Skin.Size = new Size(34, 34);
            Resize += (s, e) => LayoutChildren();
            LayoutChildren();
            ApplyPalette();
        }

        /// <summary>Receives the JSON payload sent by theme.js on every look change.</summary>
        public void ApplyTheme(string json)
        {
            barBg = JCol(json, "bg", barBg);
            barText = JCol(json, "text", barText);
            barMuted = JCol(json, "muted", barMuted);
            accent1 = JCol(json, "a1", accent1);
            accent2 = JCol(json, "a2", accent2);
            photoDim = Math.Max(0, Math.Min(85, JInt(json, "dim", photoDim)));
            SetPhoto(JStr(json, "photo"));
            ApplyPalette();
            Invalidate(true);
        }

        void ApplyPalette()
        {
            BackColor = barBg;
            Brand.ForeColor = barText;
            Badge.ForeColor = accent1;
            Track.ForeColor = barText;
            Sub.ForeColor = barMuted;

            Bars.Accent1 = accent1;
            Bars.Accent2 = accent2;

            var glyph = Mix(barText, barMuted, 0.35);
            Home.Accent = accent1; Home.Glyph = glyph;
            Island.Accent = accent1; Island.Glyph = glyph;
            Stats.Accent = accent1; Stats.Glyph = glyph;
            Skin.Accent = accent1; Skin.Glyph = glyph;
            Min.Accent = accent1; Min.Glyph = glyph;
            Max.Accent = accent1; Max.Glyph = glyph;
            Close.Accent = accent1; Close.Glyph = barText;
            Bars.Invalidate();
        }

        void SetPhoto(string dataUrl)
        {
            dataUrl = dataUrl ?? "";
            if (dataUrl == photoKey) return;
            photoKey = dataUrl;
            if (photo != null) { photo.Dispose(); photo = null; }
            if (dataUrl.Length == 0) return;
            try
            {
                int comma = dataUrl.IndexOf(',');
                if (comma < 0) return;
                var bytes = Convert.FromBase64String(dataUrl.Substring(comma + 1));
                using (var ms = new MemoryStream(bytes))
                using (var src = Image.FromStream(ms))
                {
                    int sw = Math.Max(1, src.Width / 14);
                    int sh = Math.Max(1, src.Height / 14);
                    using (var small = new Bitmap(sw, sh))
                    {
                        using (var g = Graphics.FromImage(small))
                        {
                            g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                            g.DrawImage(src, new Rectangle(0, 0, sw, sh));
                        }
                        int bw = 520;
                        int bh = Math.Max(1, (int)Math.Round(bw * (double)src.Height / Math.Max(1, src.Width)));
                        var big = new Bitmap(bw, bh);
                        using (var g = Graphics.FromImage(big))
                        {
                            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            g.DrawImage(small, new Rectangle(0, 0, bw, bh));
                        }
                        photo = big;
                    }
                }
            }
            catch { photo = null; }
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
            Skin.Location = new Point(Min.Left - Skin.Width - 6, 9);
            Stats.Location = new Point(Skin.Left - Stats.Width - 2, 9);
            Island.Location = new Point(Stats.Left - Island.Width - 2, 9);

            int leftEdge = Home.Right + 22;
            int rightEdge = Island.Left - 24;
            int centerW = Math.Max(120, rightEdge - leftEdge);
            int centerX = leftEdge + centerW / 2;

            Bars.Location = new Point(centerX - 150, 16);
            Track.Bounds = new Rectangle(centerX - 122, 8, 244, 18);
            Sub.Bounds = new Rectangle(centerX - 122, 27, 244, 14);
        }

        protected override void OnPaintBackground(PaintEventArgs e)
        {
            var g = e.Graphics;
            int w = Math.Max(1, ClientSize.Width);
            int h = Math.Max(1, ClientSize.Height);

            if (photo != null)
            {
                double k = Math.Max((double)w / photo.Width, (double)h / photo.Height);
                int pw = (int)Math.Ceiling(photo.Width * k);
                int ph = (int)Math.Ceiling(photo.Height * k);
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.DrawImage(photo, new Rectangle((w - pw) / 2, (h - ph) / 2, pw, ph));

                int a = (int)Math.Round(255 * photoDim / 100.0);
                if (a > 0)
                    using (var b = new SolidBrush(Color.FromArgb(a, 0, 0, 0)))
                        g.FillRectangle(b, ClientRectangle);
                using (var b = new SolidBrush(Color.FromArgb(92, barBg)))
                    g.FillRectangle(b, ClientRectangle);
            }
            else
            {
                using (var b = new LinearGradientBrush(new Rectangle(0, 0, w, h), barBg, Mix(barBg, accent2, 0.16), 0f))
                    g.FillRectangle(b, ClientRectangle);
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            var logo = new Rectangle(16, 15, 22, 22);
            using (var path = CaptionButton.Round(logo, 7))
            using (var lg = new LinearGradientBrush(logo, accent1, accent2, 55f))
                g.FillPath(lg, path);

            using (var pen = new Pen(Mix(barText, Color.White, 0.4), 1.6f))
            {
                float pad = 1.5f;
                g.DrawLine(pen, logo.X + 6, logo.Y + 15 + pad, logo.X + 6, logo.Y + 9 + pad);
                g.DrawLine(pen, logo.X + 10.5f, logo.Y + 17 + pad, logo.X + 10.5f, logo.Y + 5 + pad);
                g.DrawLine(pen, logo.X + 15, logo.Y + 15 + pad, logo.X + 15, logo.Y + 9 + pad);
            }

            using (var pen = new Pen(Mix(barBg, Color.Black, 0.45), 1f))
                g.DrawLine(pen, 0, Height - 1, Width, Height - 1);

            using (var b = new LinearGradientBrush(new Rectangle(0, 0, Math.Max(1, Width), 2), accent1, accent2, 0f))
            {
                var blend = new ColorBlend(4);
                blend.Colors = new[] {
                    Color.FromArgb(0, accent1),
                    Color.FromArgb(220, accent1),
                    Color.FromArgb(220, accent2),
                    Color.FromArgb(0, accent2)
                };
                blend.Positions = new[] { 0f, 0.35f, 0.7f, 1f };
                b.InterpolationColors = blend;
                g.FillRectangle(b, new Rectangle(0, Height - 2, Width, 2));
            }
        }

        static Color Mix(Color a, Color b, double t)
        {
            t = Math.Max(0, Math.Min(1, t));
            return Color.FromArgb(
                (int)Math.Round(a.R + (b.R - a.R) * t),
                (int)Math.Round(a.G + (b.G - a.G) * t),
                (int)Math.Round(a.B + (b.B - a.B) * t));
        }

        static string JStr(string json, string key)
        {
            var m = Regex.Match(json ?? "", "\"" + key + "\"\\s*:\\s*\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : null;
        }

        static int JInt(string json, string key, int dflt)
        {
            var m = Regex.Match(json ?? "", "\"" + key + "\"\\s*:\\s*(-?\\d+)");
            int v;
            return m.Success && int.TryParse(m.Groups[1].Value, out v) ? v : dflt;
        }

        static Color JCol(string json, string key, Color dflt)
        {
            var s = JStr(json, key);
            if (string.IsNullOrEmpty(s)) return dflt;
            try { return ColorTranslator.FromHtml(s); }
            catch { return dflt; }
        }
    }
}
