using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace SoundCloudNeon
{
    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            try { Native.SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch { }

            // .NET Framework's HTTP stack still starts on SSL3/TLS1.0 here, and
            // Cloudflare (i1.sndcdn.com) refuses anything below TLS 1.2, which made
            // widget artwork and LRCLIB silently fail. Opt in explicitly.
            try { System.Net.ServicePointManager.SecurityProtocol |= System.Net.SecurityProtocolType.Tls12; } catch { }

            bool auto = Array.IndexOf(args, "--auto") >= 0;
            bool noPlay = Array.IndexOf(args, "--noplay") >= 0;
            bool fullProbe = Array.IndexOf(args, "--full") >= 0;
            bool settingsProbe = Array.IndexOf(args, "--settings") >= 0;
            bool barProbe = Array.IndexOf(args, "--bar") >= 0;
            bool statsProbe = Array.IndexOf(args, "--stats") >= 0;
            bool lyricsProbe = Array.IndexOf(args, "--lyrics") >= 0;
            bool audioTest = Array.IndexOf(args, "--audiotest") >= 0;
            bool uiProbe = Array.IndexOf(args, "--ui") >= 0;
            string authProbe = null;
            string url = null;
            string profile = null;
            foreach (var a in args)
            {
                if (a.StartsWith("--url=", StringComparison.OrdinalIgnoreCase)) url = a.Substring(6);
                else if (a.StartsWith("--profile=", StringComparison.OrdinalIgnoreCase)) profile = a.Substring(10);
                else if (a.Equals("--authprobe", StringComparison.OrdinalIgnoreCase)) authProbe = "google";
                else if (a.StartsWith("--authprobe=", StringComparison.OrdinalIgnoreCase)) authProbe = a.Substring(12);
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            if (!auto)
            {
                bool created;
                using (var mutex = new Mutex(true, "SoundCloudNeon.SingleInstance", out created))
                {
                    if (!created)
                    {
                        var hwnd = Native.FindExistingWindow();
                        if (hwnd != IntPtr.Zero)
                        {
                            Native.ShowWindow(hwnd, 9);
                            Native.SetForegroundWindow(hwnd);
                            return;
                        }
                    }
                    Application.Run(new MainForm(false, url, noPlay, profile, authProbe, fullProbe, settingsProbe, barProbe, statsProbe, audioTest, lyricsProbe, uiProbe));
                }
            }
            else
            {
                Application.Run(new MainForm(true, url, noPlay, profile, authProbe, fullProbe, settingsProbe, barProbe, statsProbe, audioTest, lyricsProbe, uiProbe));
            }
        }
    }

    internal static class AppIcon
    {
        public static Icon Create()
        {
            try
            {
                int s = 64;
                using (var bmp = new Bitmap(s, s, PixelFormat.Format32bppArgb))
                {
                    using (var g = Graphics.FromImage(bmp))
                    {
                        g.SmoothingMode = SmoothingMode.AntiAlias;
                        g.Clear(Color.Transparent);
                        var r = new Rectangle(2, 2, s - 4, s - 4);
                        using (var path = new GraphicsPath())
                        {
                            int d = 18;
                            path.AddArc(r.X, r.Y, d, d, 180, 90);
                            path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
                            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
                            path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
                            path.CloseFigure();
                            using (var lg = new LinearGradientBrush(r, Color.FromArgb(255, 45, 149), Color.FromArgb(126, 60, 255), 45f))
                                g.FillPath(lg, path);
                        }
                        using (var pen = new Pen(Color.FromArgb(245, 240, 255), 4f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                        {
                            g.DrawLine(pen, 22, 42, 22, 30);
                            g.DrawLine(pen, 32, 47, 32, 20);
                            g.DrawLine(pen, 42, 42, 42, 30);
                        }
                    }
                    return Icon.FromHandle(bmp.GetHicon());
                }
            }
            catch { return null; }
        }
    }
}


