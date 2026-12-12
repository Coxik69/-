using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace SoundCloudNeon
{
    /// <summary>Small desktop widget that sits in the corner of the wallpaper: clock,
    /// the current track and today's listening stats. It is a separate always-on-top
    /// window driven by snapshots the page posts, and it can control playback.</summary>
    internal sealed class WidgetsForm : Form
    {
        public Action TogglePlay;
        public Action Next;
        public Action Prev;
        public Action OpenApp;
        public Action HideWidgets;

        string title = "";
        string artist = "";
        string artUrl = "";
        bool playing;
        double pos;
        double dur;
        int todayMin;
        int todayPlays;

        Color bg = Color.FromArgb(9, 6, 18);
        Color text = Color.FromArgb(242, 238, 255);
        Color muted = Color.FromArgb(164, 155, 192);
        Color a1 = Color.FromArgb(255, 45, 149);
        Color a2 = Color.FromArgb(139, 61, 255);

        Bitmap art;
        string artKey = "";
        int artToken;

        readonly Timer clock = new Timer { Interval = 500 };
        Rectangle artRect, playRect, nextRect, prevRect, closeRect;
        readonly Font clockFont = new Font("Segoe UI", 21f, FontStyle.Bold);
        readonly Font dateFont = new Font("Segoe UI", 8f);
        readonly Font titleFont = new Font("Segoe UI", 10.5f, FontStyle.Bold);
        readonly Font artistFont = new Font("Segoe UI", 8.5f);
        readonly Font tinyFont = new Font("Segoe UI", 7.5f, FontStyle.Bold);
        readonly Font statFont = new Font("Segoe UI", 8.5f);

        public WidgetsForm()
        {
            Text = "SoundCloud Neon — виджеты";
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            Size = new Size(360, 208);
            BackColor = bg;
            DoubleBuffered = true;
            TopMost = false;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                     ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);

            var wa = Screen.PrimaryScreen.WorkingArea;
            Location = new Point(wa.Right - Width - 22, wa.Bottom - Height - 22);

            clock.Tick += (s, e) => Invalidate();
            clock.Start();
            MouseDown += OnDown;
            MouseMove += OnMove;
            MouseUp += OnUp;
            MouseDoubleClick += (s, e) => { if (OpenApp != null) OpenApp(); };
            MouseClick += OnClick;
        }

        protected override void OnPaintBackground(PaintEventArgs e) { }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;

            var card = new Rectangle(1, 1, Width - 2, Height - 2);
            using (var path = CaptionButton.Round(card, 22))
            {
                using (var fill = new LinearGradientBrush(card, Mix(bg, a2, 0.10), bg, 110f))
                    g.FillPath(fill, path);
                using (var glow = new LinearGradientBrush(card, Color.FromArgb(46, a1), Color.FromArgb(0, a2), 20f))
                    g.FillPath(glow, path);
                using (var pen = new Pen(Color.FromArgb(70, a1), 1f))
                    g.DrawPath(pen, path);
            }

            var now = DateTime.Now;
            using (var b = new SolidBrush(text)) g.DrawString(now.ToString("HH:mm"), clockFont, b, 16, 6);
            using (var b = new SolidBrush(muted))
                g.DrawString(now.ToString("ddd, d MMM", new System.Globalization.CultureInfo("ru-RU")), dateFont, b, 17, 39);
            using (var b = new SolidBrush(Color.FromArgb(130, a1)))
                g.DrawString("SOUNDCLOUD NEON", tinyFont, b, Width - 126, 12);

            using (var pen = new Pen(Color.FromArgb(30, 255, 255, 255), 1f))
                g.DrawLine(pen, 16, 56, Width - 16, 56);

            artRect = new Rectangle(16, 68, 64, 64);
            DrawArt(g, artRect);

            int tx = artRect.Right + 12;
            int tw = Width - tx - 16;
            var titleRect = new Rectangle(tx, 68, tw, 18);
            var artistRect = new Rectangle(tx, 87, tw, 15);
            using (var b = new SolidBrush(text))
                g.DrawString(Clip(g, title, titleFont, tw), titleFont, b, titleRect);
            using (var b = new SolidBrush(muted))
                g.DrawString(Clip(g, artist, artistFont, tw), artistFont, b, artistRect);

            var track = new Rectangle(tx, 108, tw, 4);
            using (var b = new SolidBrush(Color.FromArgb(38, 255, 255, 255)))
                g.FillPath(b, CaptionButton.Round(track, 2));
            if (dur > 0.4)
            {
                int w = Math.Max(2, (int)Math.Round(track.Width * Math.Max(0, Math.Min(1, pos / dur))));
                using (var b = new LinearGradientBrush(new Rectangle(tx, 108, Math.Max(2, w), 4), a1, a2, 0f))
                    g.FillPath(b, CaptionButton.Round(new Rectangle(tx, 108, Math.Max(2, w), 4), 2));
            }

            prevRect = new Rectangle(tx, 120, 26, 24);
            playRect = new Rectangle(tx + 30, 118, 32, 28);
            nextRect = new Rectangle(tx + 66, 120, 26, 24);
            DrawTransport(g, playing);

            int rx = Width - 16 - 74;
            using (var b = new SolidBrush(muted))
                g.DrawString(Clock(pos) + " / " + Clock(dur), tinyFont, b, rx, 124);

            using (var pen = new Pen(Color.FromArgb(26, 255, 255, 255), 1f))
                g.DrawLine(pen, 16, 154, Width - 16, 154);

            string stats = todayMin > 0
                ? "Сегодня: " + Durable(todayMin) + " · " + todayPlays + " прослуш."
                : "Сегодня ещё нет прослушиваний";
            using (var b = new SolidBrush(muted))
                g.DrawString(stats, statFont, b, 17, 165);

            closeRect = new Rectangle(Width - 28, 8, 18, 18);
            using (var b = new SolidBrush(Color.FromArgb(120, muted)))
                g.DrawString("×", statFont, b, closeRect.X + 5, closeRect.Y - 2);
        }

        void DrawArt(Graphics g, Rectangle r)
        {
            using (var path = CaptionButton.Round(r, 12))
            {
                if (art != null)
                {
                    try
                    {
                        using (var brush = new TextureBrush(art, WrapMode.Clamp))
                        {
                            var state = g.Save();
                            g.SetClip(path);
                            g.DrawImage(art, r);
                            g.Restore(state);
                        }
                    }
                    catch
                    {
                        // a half-decoded cover must never take the whole widget down
                        using (var b = new LinearGradientBrush(r, Color.FromArgb(60, a1), Color.FromArgb(60, a2), 45f))
                            g.FillPath(b, path);
                    }
                }
                else
                {
                    using (var b = new LinearGradientBrush(r, Color.FromArgb(60, a1), Color.FromArgb(60, a2), 45f))
                        g.FillPath(b, path);
                    using (var b = new SolidBrush(Color.FromArgb(170, text)))
                    {
                        string s = string.IsNullOrEmpty(title) ? "♪" : title.Substring(0, 1).ToUpperInvariant();
                        var f = new Font("Segoe UI", 20f, FontStyle.Bold);
                        var sz = g.MeasureString(s, f);
                        g.DrawString(s, f, b, r.X + (r.Width - sz.Width) / 2, r.Y + (r.Height - sz.Height) / 2);
                        f.Dispose();
                    }
                }
                using (var pen = new Pen(Color.FromArgb(50, 255, 255, 255), 1f))
                    g.DrawPath(pen, path);
            }
        }

        void DrawTransport(Graphics g, bool isPlaying)
        {
            using (var pen = new Pen(Color.FromArgb(190, text), 1.4f))
            {
                g.DrawRectangle(pen, prevRect.X + 8, prevRect.Y + 5, 2, 13);
                using (var b = new SolidBrush(Color.FromArgb(190, text)))
                {
                    g.FillPolygon(b, new[]
                    {
                        new Point(prevRect.X + 19, prevRect.Y + 5),
                        new Point(prevRect.X + 19, prevRect.Y + 19),
                        new Point(prevRect.X + 10, prevRect.Y + 12)
                    });
                    g.FillPolygon(b, new[]
                    {
                        new Point(nextRect.X + 8, nextRect.Y + 5),
                        new Point(nextRect.X + 8, nextRect.Y + 19),
                        new Point(nextRect.X + 18, nextRect.Y + 12)
                    });
                }
                g.DrawRectangle(pen, nextRect.X + 19, nextRect.Y + 5, 2, 13);
            }
            using (var b = new LinearGradientBrush(playRect, a1, a2, 0f))
                g.FillEllipse(b, playRect);
            using (var b = new SolidBrush(Color.White))
            {
                if (isPlaying)
                {
                    g.FillRectangle(b, playRect.X + 12, playRect.Y + 9, 3, 10);
                    g.FillRectangle(b, playRect.X + 18, playRect.Y + 9, 3, 10);
                }
                else
                {
                    g.FillPolygon(b, new[]
                    {
                        new Point(playRect.X + 12, playRect.Y + 8),
                        new Point(playRect.X + 12, playRect.Y + 20),
                        new Point(playRect.X + 22, playRect.Y + 14)
                    });
                }
            }
        }

        static string Clip(Graphics g, string s, Font f, int width)
        {
            if (string.IsNullOrEmpty(s)) return "";
            if (g.MeasureString(s, f).Width <= width) return s;
            var sb = new StringBuilder(s);
            while (sb.Length > 3 && g.MeasureString(sb + "…", f).Width > width) sb.Length--;
            return sb + "…";
        }

        static string Clock(double seconds)
        {
            seconds = Math.Max(0, seconds);
            int m = (int)(seconds / 60), s = (int)(seconds % 60);
            return m + ":" + (s < 10 ? "0" : "") + s;
        }

        static string Durable(int minutes)
        {
            if (minutes < 60) return minutes + " мин";
            return (minutes / 60) + " ч " + (minutes % 60) + " мин";
        }

        public void ApplySnapshot(string json)
        {
            title = Field(json, "title") ?? title;
            artist = Field(json, "artist") ?? artist;
            string a = Field(json, "art") ?? "";
            playing = json.IndexOf("\"playing\":true", StringComparison.Ordinal) >= 0;
            pos = Num(json, "pos");
            dur = Num(json, "dur");
            todayMin = (int)Num(json, "minutes");
            todayPlays = (int)Num(json, "plays");
            if (!string.Equals(a, artKey, StringComparison.Ordinal)) LoadArt(a);
            Invalidate();
        }

        public void ApplyTheme(string json)
        {
            bg = Hex(Field(json, "bg"), bg);
            text = Hex(Field(json, "text"), text);
            muted = Hex(Field(json, "muted"), muted);
            a1 = Hex(Field(json, "a1"), a1);
            a2 = Hex(Field(json, "a2"), a2);
            BackColor = bg;
            Invalidate();
        }

        void LoadArt(string url)
        {
            artKey = url ?? "";
            var token = ++artToken;
            art = null;
            if (string.IsNullOrEmpty(url)) { Invalidate(); return; }
            var u = url;
            Task.Run(() =>
            {
                try
                {
                    using (var wc = new WebClient())
                    {
                        wc.Headers[HttpRequestHeader.UserAgent] = "SoundCloudNeon/1.0";
                        var bytes = wc.DownloadData(u);
                        // Bitmap keeps a lazy reference to the stream it was decoded
                        // from, so copy the pixels before the MemoryStream is disposed
                        using (var ms = new MemoryStream(bytes))
                        using (var img = Image.FromStream(ms))
                            return new Bitmap(img);
                    }
                }
                catch (Exception ex)
                {
                    try { File.AppendAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto", "widget-art.txt"), DateTime.Now.ToString("HH:mm:ss") + " " + url + " ERR " + ex.Message + "\r\n"); } catch { }
                    return null;
                }
            }).ContinueWith(t =>
            {
                if (token != artToken) { if (t.Result != null) t.Result.Dispose(); return; }
                if (t.Result != null)
                {
                    if (art != null) art.Dispose();
                    art = t.Result;
                    Invalidate();
                }
            }, TaskScheduler.FromCurrentSynchronizationContext());
        }

        void OnDown(object sender, MouseEventArgs e)
        {
            if (e.Button == MouseButtons.Left && !playRect.Contains(e.Location) &&
                !prevRect.Contains(e.Location) && !nextRect.Contains(e.Location) &&
                !closeRect.Contains(e.Location))
            {
                Native.ReleaseCapture();
                Native.SendMessage(Handle, Native.WM_NCLBUTTONDOWN, (IntPtr)Native.HTCAPTION, IntPtr.Zero);
            }
        }

        void OnMove(object sender, MouseEventArgs e) { }
        void OnUp(object sender, MouseEventArgs e) { }

        void OnClick(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            if (playRect.Contains(e.Location)) { if (TogglePlay != null) TogglePlay(); }
            else if (prevRect.Contains(e.Location)) { if (Prev != null) Prev(); }
            else if (nextRect.Contains(e.Location)) { if (Next != null) Next(); }
            else if (closeRect.Contains(e.Location)) { if (HideWidgets != null) HideWidgets(); }
            else if (artRect.Contains(e.Location)) { if (TogglePlay != null) TogglePlay(); }
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (e.Button == MouseButtons.Right)
            {
                var menu = new ContextMenuStrip();
                menu.Items.Add("Открыть приложение", null, (s, a) => { if (OpenApp != null) OpenApp(); });
                menu.Items.Add("Следующий трек", null, (s, a) => { if (Next != null) Next(); });
                menu.Items.Add("Скрыть виджеты", null, (s, a) => { if (HideWidgets != null) HideWidgets(); });
                try { menu.Show(this, e.Location); } catch { }
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                clock.Stop();
                clock.Dispose();
                if (art != null) { art.Dispose(); art = null; }
                clockFont.Dispose(); dateFont.Dispose(); titleFont.Dispose();
                artistFont.Dispose(); tinyFont.Dispose(); statFont.Dispose();
            }
            base.Dispose(disposing);
        }

        static string Field(string json, string field)
        {
            if (string.IsNullOrEmpty(json)) return null;
            var m = Regex.Match(json, "\"" + field + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
            return m.Success ? Unescape(m.Groups[1].Value) : null;
        }

        static double Num(string json, string field)
        {
            if (string.IsNullOrEmpty(json)) return 0;
            var m = Regex.Match(json, "\"" + field + "\"\\s*:\\s*(-?[0-9]+(?:\\.[0-9]+)?)");
            double v;
            return m.Success && double.TryParse(m.Groups[1].Value, System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture, out v) ? v : 0;
        }

        static string Unescape(string s)
        {
            var sb = new StringBuilder(s.Length);
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                if (c != '\\' || i == s.Length - 1) { sb.Append(c); continue; }
                char n = s[++i];
                switch (n)
                {
                    case 'n': sb.Append('\n'); break;
                    case 'r': sb.Append('\r'); break;
                    case 't': sb.Append('\t'); break;
                    case '"': sb.Append('"'); break;
                    case '\\': sb.Append('\\'); break;
                    case '/': sb.Append('/'); break;
                    default: sb.Append(n); break;
                }
            }
            return sb.ToString();
        }

        static Color Hex(string s, Color fallback)
        {
            if (string.IsNullOrEmpty(s)) return fallback;
            s = s.Trim().TrimStart('#');
            try
            {
                if (s.Length == 3) s = "" + s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
                var n = Convert.ToInt32(s, 16);
                return Color.FromArgb((n >> 16) & 255, (n >> 8) & 255, n & 255);
            }
            catch { return fallback; }
        }

        static Color Mix(Color a, Color b, double k)
        {
            k = Math.Max(0, Math.Min(1, k));
            return Color.FromArgb(
                (int)Math.Round(a.R + (b.R - a.R) * k),
                (int)Math.Round(a.G + (b.G - a.G) * k),
                (int)Math.Round(a.B + (b.B - a.B) * k));
        }
    }
}
