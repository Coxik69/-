using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SoundCloudNeon
{
    public sealed class MainForm : Form
    {
        const int RESIZE_GRIP = 6;
        const string START_URL = "https://soundcloud.com/discover";

        readonly WebView2 web = new WebView2();
        readonly TitleBar bar = new TitleBar();
        readonly string assetsDir;
        readonly string dataDir;
        readonly bool autoMode;
        readonly string startUrl;
        readonly bool noPlay;

        string cssText = "";
        string jsText = "";
        string scriptId;

        public MainForm(bool auto, string url, bool noPlay)
        {
            autoMode = auto;
            this.noPlay = noPlay;
            startUrl = string.IsNullOrWhiteSpace(url) ? START_URL : url;

            assetsDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "assets");
            dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SoundCloudNeon");

            Text = "SoundCloud Neon";
            FormBorderStyle = FormBorderStyle.None;
            BackColor = Color.FromArgb(5, 3, 10);
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(960, 620);
            Size = new Size(1440, 900);
            Padding = new Padding(RESIZE_GRIP);
            DoubleBuffered = true;
            KeyPreview = true;
            Icon = AppIcon.Create();

            BuildUi();
            LoadThemeFiles();
        }

        void BuildUi()
        {
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = Color.FromArgb(6, 4, 12);
            web.AllowExternalDrop = false;
            try { web.ZoomFactor = 1.0; } catch { }

            bar.Dock = DockStyle.Top;

            Controls.Add(web);
            Controls.Add(bar);
            bar.BringToFront();

            bar.Min.Click += (s, e) => WindowState = FormWindowState.Minimized;
            bar.Max.Click += (s, e) => ToggleMaximize();
            bar.Close.Click += (s, e) => Close();
            bar.MouseDoubleClick += (s, e) => { if (e.Button == MouseButtons.Left) ToggleMaximize(); };

            foreach (Control c in new Control[] { bar, bar.Brand, bar.Badge, bar.Track, bar.Sub, bar.Bars })
            {
                if (c == bar) continue;
                c.MouseDown += DragWindow;
                c.MouseDoubleClick += (s, e) => { if (e.Button == MouseButtons.Left) ToggleMaximize(); };
            }
            bar.MouseDown += DragWindow;

            KeyDown += OnKeyDown;
        }

        void ToggleMaximize()
        {
            WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
            bar.Max.ButtonKind = WindowState == FormWindowState.Maximized ? CaptionButton.Kind.Restore : CaptionButton.Kind.Maximize;
            bar.Max.Invalidate();
        }

        void DragWindow(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            if (e.Clicks == 2) return;
            Native.ReleaseCapture();
            Native.SendMessage(Handle, Native.WM_NCLBUTTONDOWN, (IntPtr)Native.HTCAPTION, IntPtr.Zero);
        }

        void OnKeyDown(object sender, KeyEventArgs e)
        {
            var core = web.CoreWebView2;
            if (core == null) return;
            if (e.KeyCode == Keys.F5) { core.Reload(); e.Handled = true; }
            else if (e.Control && e.Shift && e.KeyCode == Keys.R) { LoadThemeFiles(); RegisterInjectionAsync(core).ContinueWith(delegate { core.Reload(); }); e.Handled = true; }
            else if (e.Control && e.Alt && e.KeyCode == Keys.D) { DumpDiagnosticsAsync(); e.Handled = true; }
            else if (e.KeyCode == Keys.F11) { ToggleFullScreen(); e.Handled = true; }
        }

        bool chromeHidden;
        void ToggleFullScreen()
        {
            chromeHidden = !chromeHidden;
            bar.Visible = !chromeHidden;
            Padding = chromeHidden ? new Padding(0) : new Padding(RESIZE_GRIP);
        }

        void ToggleFullScreenTo(bool full)
        {
            chromeHidden = full;
            bar.Visible = !full;
            Padding = full ? new Padding(0) : new Padding(RESIZE_GRIP);
        }

        void LoadThemeFiles()
        {
            try
            {
                if (Directory.Exists(assetsDir))
                {
                    cssText = string.Join("\n", Directory.GetFiles(assetsDir, "*.css")
                        .OrderBy(f => f, StringComparer.OrdinalIgnoreCase)
                        .Select(File.ReadAllText));
                    var jsPath = Path.Combine(assetsDir, "theme.js");
                    jsText = File.Exists(jsPath) ? File.ReadAllText(jsPath) : "";
                }
                else
                {
                    cssText = "html{filter:none}";
                    jsText = "";
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine("theme load failed: " + ex.Message);
            }
        }

        protected override async void OnShown(EventArgs e)
        {
            base.OnShown(e);
            Native.RoundCorners(Handle);
            try
            {
                await InitializeWebViewAsync();
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, "Не удалось запустить WebView2:\n\n" + ex.Message,
                    "SoundCloud Neon", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        }

        async Task InitializeWebViewAsync()
        {
            Directory.CreateDirectory(dataDir);
            var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            await web.EnsureCoreWebView2Async(env);

            var core = web.CoreWebView2;
            var st = core.Settings;
            st.IsStatusBarEnabled = false;
            st.AreDefaultContextMenusEnabled = false;
            st.IsSwipeNavigationEnabled = false;
            st.IsPinchZoomEnabled = false;
            st.IsZoomControlEnabled = false;
            st.AreBrowserAcceleratorKeysEnabled = true;
            st.IsPasswordAutosaveEnabled = true;
            st.IsGeneralAutofillEnabled = true;
            st.IsWebMessageEnabled = true;

            try { core.Profile.PreferredColorScheme = CoreWebView2PreferredColorScheme.Dark; } catch { }

            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);

            await RegisterInjectionAsync(core);

            core.WebMessageReceived += OnWebMessage;
            core.NewWindowRequested += OnNewWindow;

            if (autoMode)
            {
                core.FrameCreated += async (s, ev) =>
                {
                    try
                    {
                        var frame = ev.Frame;
                        await Task.Delay(4000);
                        var href = UnescapeJson(await frame.ExecuteScriptAsync("location.href"));
                        if (href == null || href.IndexOf("secure.soundcloud.com", StringComparison.OrdinalIgnoreCase) < 0) return;
                        var outDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto");
                        Directory.CreateDirectory(outDir);
                        var tag = href.IndexOf("one-tap", StringComparison.OrdinalIgnoreCase) >= 0 ? "one-tap"
                                : href.IndexOf("web-auth", StringComparison.OrdinalIgnoreCase) >= 0 ? "auth" : "other";
                        var html = UnescapeJson(await frame.ExecuteScriptAsync("document.documentElement.outerHTML"));
                        File.WriteAllText(Path.Combine(outDir, "frame-" + tag + ".html"), html, Encoding.UTF8);
                        var probe = UnescapeJson(await frame.ExecuteScriptAsync(
                            "(function(){var r={};try{r.href=location.href;r.bg=getComputedStyle(document.body).backgroundColor;" +
                            "var sels=['body','#app','#app>div','main','.web-library-surface','.sign-in-up-form','.connect-form-pane','form','button','input'];r.classes=[];" +
                            "var all=document.querySelectorAll('[class]');for(var k=0;k<all.length&&k<200;k++){var cn=String(all[k].className||'');if(cn)r.classes.push(cn);}" +
                            "for(var i=0;i<sels.length;i++){var e=document.querySelector(sels[i]);if(!e){r[sels[i]]='NONE';continue;}" +
                            "var c=getComputedStyle(e);r[sels[i]]=[e.className&&e.className.baseVal!==undefined?e.className.baseVal:String(e.className),c.backgroundColor,c.color,c.borderRadius,c.fontFamily].join(' || ');}" +
                            "r.chain=[];var n=document.querySelector('.web-library-surface');for(var d=0;n&&d<7;d++){var cc=getComputedStyle(n),bb=n.getBoundingClientRect();r.chain.push(String(n.tagName)+'.'+String(n.className||'')+' bg='+cc.backgroundColor+' img='+cc.backgroundImage.slice(0,60)+' cs='+cc.colorScheme+' radius='+cc.borderRadius+' style='+String(n.getAttribute('style')||'')+' rect='+[Math.round(bb.x),Math.round(bb.y),Math.round(bb.width),Math.round(bb.height)].join(','));n=n.parentElement;}" +
                            "}catch(e){r.err=String(e);}return JSON.stringify(r);})()"));
                        File.WriteAllText(Path.Combine(outDir, "frame-" + tag + "-probe.json"), probe, Encoding.UTF8);
                    }
                    catch { }
                };
            }
            core.DocumentTitleChanged += (s, ev) =>
            {
                if (string.IsNullOrEmpty(core.DocumentTitle)) return;
                var t = core.DocumentTitle.Replace(" by ", " — ");
                Text = t + " · SoundCloud Neon";
            };
            core.ContainsFullScreenElementChanged += (s, ev) =>
            {
                if (!autoMode) ToggleFullScreenTo(core.ContainsFullScreenElement);
            };

            core.Navigate(startUrl);

            if (autoMode) RunAutoAsync();
        }

        async Task RegisterInjectionAsync(CoreWebView2 core)
        {
            if (scriptId != null)
            {
                try { core.RemoveScriptToExecuteOnDocumentCreated(scriptId); } catch { }
                scriptId = null;
            }
            string bootstrap = BuildBootstrap();
            scriptId = await core.AddScriptToExecuteOnDocumentCreatedAsync(bootstrap);
        }

        string BuildBootstrap()
        {
            var sb = new StringBuilder();
            sb.Append("(function(){");
            sb.Append("try{var __m=document.createElement('meta');__m.name='scn-marker';if(document.head)document.head.appendChild(__m);else document.addEventListener('DOMContentLoaded',function(){try{document.head.appendChild(__m);}catch(e){}});}catch(e){}");
            sb.Append("try{document.documentElement.setAttribute('data-scn-probe','1');}catch(e){}");
            sb.Append("try{var __d=document.documentElement;chrome.webview.postMessage('probe|set='+__d.getAttribute('data-scn-probe')+'|tag='+__d.tagName+'|href='+location.href);setTimeout(function(){try{chrome.webview.postMessage('probe|later='+document.documentElement.getAttribute('data-scn-probe')+'|sheets='+(document.adoptedStyleSheets||[]).length);}catch(e){}},1200);}catch(e){}");
            sb.Append("try{window.addEventListener('error',function(ev){try{chrome.webview.postMessage('jserr|'+(ev.message||'')+'|'+(ev.filename||'')+':'+(ev.lineno||'')+':'+(ev.colno||''));}catch(x){}});}catch(e){}");
            sb.Append("if(window.top!==window){try{var __a=document.createElement('style');__a.textContent=");
            sb.Append(JsonString(
                "html,body{color-scheme:dark!important}" +
                "html{background:radial-gradient(760px 520px at 50% -6%,rgba(126,60,255,.26),transparent 62%)," +
                "radial-gradient(620px 520px at 110% 90%,rgba(255,45,149,.12),transparent 62%)," +
                "linear-gradient(168deg,#0e0820 0%,#08040f 56%,#120a22 100%)!important}" +
                "body{background:transparent!important;font-family:Inter,'Segoe UI',system-ui,sans-serif!important}" +
                "::-webkit-scrollbar{width:0!important;height:0!important}" +
                "body::before{content:'';position:fixed;inset:0;border:1px solid rgba(170,130,255,.16);border-radius:24px;pointer-events:none;z-index:9999}" +
                "body::after{content:'';position:fixed;left:12%;right:12%;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(255,154,214,.55),transparent);pointer-events:none;z-index:9999}" +
                ".theme-dark{--input-default-background-color:rgba(255,255,255,.05);" +
                "--input-default-border-color:rgba(170,130,255,.16);" +
                "--input-placeholder-background-color:rgba(255,255,255,.05);" +
                "--input-placeholder-border-color:rgba(170,130,255,.16);" +
                "--input-focused-background-color:rgba(255,255,255,.08);" +
                "--input-focused-border-color:#ff2d95;" +
                "--input-invalid-background-color:rgba(255,45,149,.08);" +
                "--input-invalid-border-color:#ff2d95;" +
                "--button-secondary-background-color:rgba(255,255,255,.05);" +
                "--button-secondary-selected-background-color:rgba(255,45,149,.16);" +
                "--button-primary-background-color:#ff2d95;--button-primary-font-color:#fff;" +
                "--font-primary-color:#f3eeff;--font-secondary-color:#9b93b5;--secondary-color:#9b93b5;" +
                "--primary-color:#f3eeff;--primary-rgb:255,255,255;" +
                "--link-standard-color:#ff9ad6;--link-color:#ff9ad6;--font-link-color:#ff9ad6;" +
                "--surface-color:#0b0716;--background-surface-color:#0b0716;--highlight-color:#140d26}" +
                "#app,#app>div{background:transparent!important}" +
                "main.vertically-centered{justify-content:center!important;min-height:100vh!important;padding:36px 22px!important;box-sizing:border-box!important}" +
                ".sign-in-up-form{width:100%!important;max-width:none!important;margin:0 auto!important;padding:0!important}" +
                ".web-library-surface{width:100%!important;max-width:352px!important;margin:0 auto!important;" +
                "box-sizing:border-box!important;padding:0!important;background:transparent!important;" +
                "border:none!important;box-shadow:none!important;backdrop-filter:none!important;" +
                "-webkit-backdrop-filter:none!important}" +
                ".entry-screen-title{font-family:Inter,'Segoe UI',system-ui,sans-serif!important;" +
                "font-size:27px!important;line-height:1.12!important;font-weight:800!important;" +
                "letter-spacing:-.03em!important;margin:2px 0 22px!important;padding-right:0!important;" +
                "background:linear-gradient(120deg,#fff 0%,#ffd6ee 42%,#ff9ad6 70%,#c9a7ff 100%);" +
                "-webkit-background-clip:text;background-clip:text;color:transparent!important;" +
                "text-shadow:0 0 44px rgba(255,45,149,.22)}" +
                ".provider-buttons-ui-evo .wl-button--secondary{background:rgba(255,255,255,.045)!important;" +
                "border:1px solid rgba(255,255,255,.09)!important;border-radius:100px!important;" +
                "transition:background .18s ease,border-color .18s ease,transform .18s ease,box-shadow .18s ease!important}" +
                ".provider-buttons-ui-evo .wl-button--secondary:hover{background:rgba(255,255,255,.085)!important;" +
                "border-color:rgba(255,45,149,.45)!important;transform:translateY(-1px);" +
                "box-shadow:0 14px 30px -18px rgba(255,45,149,.9)!important}" +
                ".or-divider{color:#7f7796!important;margin:16px 0!important;font-size:12px!important;" +
                "letter-spacing:.16em!important;text-transform:uppercase!important}" +
                ".or-divider:after,.or-divider:before{border-top-color:rgba(170,130,255,.16)!important}" +
                ".connect-form label{background:rgba(255,255,255,.05)!important;border:1px solid rgba(170,130,255,.16)!important;" +
                "border-radius:12px!important;height:54px!important}" +
                ".connect-form label:focus-within{background:rgba(255,255,255,.08)!important;" +
                "border-color:rgba(255,45,149,.55)!important;" +
                "box-shadow:0 0 0 3px rgba(255,45,149,.12),0 12px 30px -24px rgba(255,45,149,.9)!important}" +
                ".connect-form .ui-evo-input{color:#f3eeff!important;caret-color:#ff2d95!important}" +
                ".connect-form label>span{color:#9b93b5!important;letter-spacing:.01em}" +
                ".connect-form label:focus-within>span{color:#ff9ad6!important}" +
                ".visibility-icon-button{color:#9b93b5!important}" +
                ".visibility-icon-button:hover{color:#ff9ad6!important}" +
                ".form-buttons .wl-button--primary{height:46px!important;border:none!important;border-radius:100px!important;" +
                "color:#fff!important;font-weight:700!important;letter-spacing:.01em;" +
                "background:linear-gradient(135deg,#ff3d9f,#8b3dff)!important;" +
                "box-shadow:0 16px 34px -16px rgba(255,45,149,.95),inset 0 1px 0 rgba(255,255,255,.25)!important;" +
                "transition:filter .18s ease,box-shadow .18s ease!important}" +
                ".form-buttons .wl-button--primary:hover:not(:disabled){filter:brightness(1.09)!important;" +
                "box-shadow:0 20px 42px -16px rgba(255,45,149,1)!important}" +
                ".form-buttons .wl-button--primary:disabled{opacity:.4!important;box-shadow:none!important;filter:grayscale(.2)!important}" +
                ".disclaimer-message{color:#8d85a6!important;font-size:12.5px!important;line-height:1.5!important}" +
                ".disclaimer-message a,.need-help-link{color:#ff9ad6!important;text-decoration:none!important}" +
                ".disclaimer-message a:hover,.need-help-link:hover{color:#fff!important;text-decoration:underline!important}" +
                ".need-help-wrapper-ui-evo{text-align:center!important;margin:6px 0 2px!important}" +
                ".need-help-link{font-size:13px!important;font-weight:600!important}"));
            sb.Append(";var __aa=function(){try{(document.head||document.documentElement).appendChild(__a);}catch(e){}};__aa();document.addEventListener('DOMContentLoaded',__aa);}catch(e){}return;}");
            sb.Append("try{var __CSS=");
            sb.Append(JsonString(cssText + (autoMode ? "\n#onetrust-consent-sdk,#onetrust-banner-sdk,#onetrust-pc-sdk,.onetrust-pc-dark-filter{display:none!important}\n.commentPopover{display:none!important}" : "")));
            sb.Append(";function __apply(){try{var s=window.__SCN_SHEET;");
            sb.Append("if(!s||s.__css!==__CSS){s=new CSSStyleSheet();s.replaceSync(__CSS);s.__css=__CSS;window.__SCN_SHEET=s;}");
            sb.Append("var a=document.adoptedStyleSheets,has=false;for(var i=0;i<a.length;i++){if(a[i]===s){has=true;break;}}");
            sb.Append("if(!has){document.adoptedStyleSheets=a.concat([s]);}}catch(e){console.error('[SCN css]',e);}}");
            sb.Append("__apply();document.addEventListener('DOMContentLoaded',__apply);");
            sb.Append("setTimeout(__apply,60);setTimeout(__apply,700);\n");
            sb.Append(jsText);
            sb.Append("\n}catch(e){console.error('[SCN]',e);}})();");
            return sb.ToString();
        }

        static string JsonString(string s)
        {
            var sb = new StringBuilder(s.Length + 64);
            sb.Append('"');
            foreach (char c in s)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
            return sb.ToString();
        }

        void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string msg;
            try { msg = e.TryGetWebMessageAsString(); } catch { return; }
            if (string.IsNullOrEmpty(msg)) return;

            var p = msg.Split('|');
            if (p[0] == "state" && p.Length >= 5)
            {
                bar.Track.Text = p[1];
                bar.Sub.Text = p[2];
                bool playing = p[4] == "1";
                bar.Bars.Active = playing;
                // idle bars read as a stray row of dashes in an empty title bar
                bar.Bars.Visible = playing;
            }
            else if (p[0] == "jserr" || p[0] == "probe")
            {
                var log = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto", "js-errors.log");
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(log));
                    File.AppendAllText(log, msg + "\n");
                }
                catch { }
            }
        }

        void OnNewWindow(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            Uri uri;
            if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out uri)) return;
            if (uri.Host.EndsWith("soundcloud.com", StringComparison.OrdinalIgnoreCase) ||
                uri.Host.EndsWith("sndcdn.com", StringComparison.OrdinalIgnoreCase))
            {
                web.CoreWebView2.Navigate(e.Uri);
            }
            else
            {
                try { Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true }); } catch { }
            }
        }

        // ---------- custom window chrome ----------

        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.Style |= 0x00040000 | 0x00C00000 | 0x00080000 | 0x00020000 | 0x00010000; // THICKFRAME | CAPTION | SYSMENU | MIN/MAX
                return cp;
            }
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == Native.WM_NCCALCSIZE && m.WParam != IntPtr.Zero)
            {
                m.Result = IntPtr.Zero;
                return;
            }

            if (m.Msg == Native.WM_GETMINMAXINFO)
            {
                var mmi = (Native.MINMAXINFO)System.Runtime.InteropServices.Marshal.PtrToStructure(m.LParam, typeof(Native.MINMAXINFO));
                var mon = Native.MonitorFromWindow(Handle, 2);
                var info = new Native.MONITORINFO { cbSize = System.Runtime.InteropServices.Marshal.SizeOf(typeof(Native.MONITORINFO)) };
                if (Native.GetMonitorInfo(mon, ref info))
                {
                    mmi.ptMaxPosition.X = info.rcWork.Left - info.rcMonitor.Left;
                    mmi.ptMaxPosition.Y = info.rcWork.Top - info.rcMonitor.Top;
                    mmi.ptMaxSize.X = info.rcWork.Right - info.rcWork.Left;
                    mmi.ptMaxSize.Y = info.rcWork.Bottom - info.rcWork.Top;
                }
                mmi.ptMinTrackSize.X = MinimumSize.Width;
                mmi.ptMinTrackSize.Y = MinimumSize.Height;
                System.Runtime.InteropServices.Marshal.StructureToPtr(mmi, m.LParam, true);
                m.Result = IntPtr.Zero;
                return;
            }

            if (m.Msg == Native.WM_NCHITTEST)
            {
                base.WndProc(ref m);
                if ((int)m.Result == Native.HTCLIENT && WindowState != FormWindowState.Maximized)
                {
                    int lp = m.LParam.ToInt32();
                    var pt = PointToClient(new Point((short)(lp & 0xFFFF), (short)((lp >> 16) & 0xFFFF)));
                    bool l = pt.X < RESIZE_GRIP, r = pt.X >= ClientSize.Width - RESIZE_GRIP;
                    bool t = pt.Y < RESIZE_GRIP, b = pt.Y >= ClientSize.Height - RESIZE_GRIP;
                    if (t && l) m.Result = (IntPtr)Native.HTTOPLEFT;
                    else if (t && r) m.Result = (IntPtr)Native.HTTOPRIGHT;
                    else if (b && l) m.Result = (IntPtr)Native.HTBOTTOMLEFT;
                    else if (b && r) m.Result = (IntPtr)Native.HTBOTTOMRIGHT;
                    else if (l) m.Result = (IntPtr)Native.HTLEFT;
                    else if (r) m.Result = (IntPtr)Native.HTRIGHT;
                    else if (t) m.Result = (IntPtr)Native.HTTOP;
                    else if (b) m.Result = (IntPtr)Native.HTBOTTOM;
                }
                return;
            }

            base.WndProc(ref m);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(Color.FromArgb(5, 3, 10));
            using (var pen = new Pen(Color.FromArgb(48, 132, 60, 220), 1f))
                g.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
        }

        // ---------- automation / diagnostics ----------

        async Task RunAutoAsync()
        {
            var outDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto");
            Directory.CreateDirectory(outDir);
            await Task.Delay(6000);
            if (!noPlay)
            {
                try
                {
                    var played = await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var b=document.querySelector('.fullHero .sc-button-play')||document.querySelector('.sc-button-play');if(b){b.click();return 'clicked';}return 'none';})()");
                    File.WriteAllText(Path.Combine(outDir, "play.txt"), played, Encoding.UTF8);
                }
                catch { }
                await Task.Delay(3500);
                try
                {
                    await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var c=document.querySelector('.modal__closeButton');if(c)c.click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',keyCode:27,bubbles:true}));return 'closed';})()");
                }
                catch { }
            }
            await Task.Delay(5000);
            try { await web.CoreWebView2.ExecuteScriptAsync("window.scrollTo(0,0);"); } catch { }
            await Task.Delay(700);
            await DumpDiagnosticsAsync(outDir);
            Close();
        }

        async Task DumpDiagnosticsAsync(string outDir = null)
        {
            if (web.CoreWebView2 == null) return;
            outDir = outDir ?? Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto");
            Directory.CreateDirectory(outDir);
            try
            {
                var html = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync("document.documentElement.outerHTML"));
                File.WriteAllText(Path.Combine(outDir, "dom.html"), html, Encoding.UTF8);

                var sheets = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "JSON.stringify([...document.styleSheets].map(s=>s.href).filter(Boolean))"));
                File.WriteAllText(Path.Combine(outDir, "styles.json"), sheets, Encoding.UTF8);

                var url = web.CoreWebView2.Source;
                File.WriteAllText(Path.Combine(outDir, "url.txt"), url, Encoding.UTF8);

                var geo = web.ClientSize.Width + "x" + web.ClientSize.Height +
                          " form=" + Width + "x" + Height + " state=" + WindowState +
                          " bounds=" + Bounds;
                File.WriteAllText(Path.Combine(outDir, "size.txt"), geo, Encoding.UTF8);

                var probeJs =
                    "(function(){var r={};try{r.boot=!!window.__SCN_BOOT__;r.probe=document.documentElement.getAttribute('data-scn-probe');" +
                    "r.sheets=(document.adoptedStyleSheets||[]).length;" +
                    "r.font=getComputedStyle(document.body).fontFamily;" +
                    "r.bodyBg=getComputedStyle(document.body).backgroundColor;" +
                    "r.htmlBg=getComputedStyle(document.documentElement).backgroundColor;" +
                    "r.amb=!!document.getElementById('scn-ambient');r.art=!!document.getElementById('scn-art-backdrop');" +
                    "r.vis=document.visibilityState;r.ready=document.readyState;r.top=window.top===window;" +
                    "r.size=innerWidth+'x'+innerHeight;r.text=(document.body.innerText||'').slice(0,200);" +
                    "var h=document.querySelector('[class*=fullHero]');if(h){var b=h.getBoundingClientRect();r.hero=[Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)];}" +
                    "var bt=document.querySelector('.sc-button-primary');r.btn=bt?getComputedStyle(bt).backgroundImage:'none';" +
                    "}catch(e){r.err=String(e);}return JSON.stringify(r);})()";
                var probe = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(probeJs));
                File.WriteAllText(Path.Combine(outDir, "probe.json"), probe, Encoding.UTF8);

                var styleJs =
                    "(function(){var out=[];var sels=['.fullHero','.fullHero .backgroundGradient','.backgroundGradient__buffer','.backgroundGradient__imageOverlay','.fullHero__foreground','.soundTitle__title','.playControls__play','.playControls','.playControls__inner','.playControls__bg','.playbackSoundBadge','.l-about-main','.commentItem','.commentsList','.commentsList .lazyLoadingList__list','.l-about-right','.commentsList .loading','.commentsList__item','.truncatedAudioInfo','.truncatedAudioInfo__content','.listenDetails__partialInfo','.listenInfo','.commentsList__header','.commentsList__title','.commentsList__actualTitle','.commentsList__sortSelect'];" +
                    "for(var i=0;i<sels.length;i++){var el=document.querySelector(sels[i]);if(!el){out.push(sels[i]+' : NONE');continue;}" +
                    "var c=getComputedStyle(el),b=el.getBoundingClientRect();" +
                    "out.push(sels[i]+' | bg='+c.backgroundColor+' | img='+c.backgroundImage.slice(0,120)+' | filter='+c.filter+' | op='+c.opacity+' | size='+c.fontSize+' | rect='+[Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)].join(',')+' | z='+c.zIndex+' | vis='+c.visibility);}" +
                    "var tw=document.querySelector('.truncatedAudioInfo__wrapper');if(tw){var ca=getComputedStyle(tw,'::after');out.push('trunc-after | img='+ca.backgroundImage.slice(0,140)+' | bg='+ca.backgroundColor+' | h='+ca.height+' | disp='+ca.display);}" +
                    "var h=document.elementFromPoint(Math.round(innerWidth/2),innerHeight-20);out.push('hit@center,'+(innerHeight-20)+' = '+(h?h.tagName+'.'+(h.className&&h.className.baseVal!==undefined?h.className.baseVal:h.className):'none'));" +
                    "return out.join('\\n');})()";
                var styleTxt = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(styleJs));
                File.WriteAllText(Path.Combine(outDir, "styles-probe.txt"), styleTxt, Encoding.UTF8);

                var shot = await web.CoreWebView2.CallDevToolsProtocolMethodAsync(
                    "Page.captureScreenshot", "{\"format\":\"png\",\"fromSurface\":true}");
                var b64 = ExtractJsonField(shot, "data");
                if (!string.IsNullOrEmpty(b64)) File.WriteAllBytes(Path.Combine(outDir, "shot.png"), Convert.FromBase64String(b64));

                try
                {
                    var metrics = await web.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.getLayoutMetrics", "{}");
                    File.WriteAllText(Path.Combine(outDir, "metrics.json"), metrics, Encoding.UTF8);
                    var mm = System.Text.RegularExpressions.Regex.Match(metrics,
                        "\"contentSize\"\\s*:\\s*\\{[^}]*\"height\"\\s*:\\s*([0-9.]+)[^}]*\"width\"\\s*:\\s*([0-9.]+)");
                    if (mm.Success)
                    {
                        var h = (int)double.Parse(mm.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
                        var w = (int)double.Parse(mm.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture);
                        if (w > 0 && h > 0 && h < 20000)
                        {
                            var fullJson = "{\"format\":\"png\",\"captureBeyondViewport\":true,\"clip\":{\"x\":0,\"y\":0,\"width\":" +
                                           w + ",\"height\":" + h + ",\"scale\":0.5}}";
                            var full = await web.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", fullJson);
                            var fb64 = ExtractJsonField(full, "data");
                            if (!string.IsNullOrEmpty(fb64)) File.WriteAllBytes(Path.Combine(outDir, "shot-full.png"), Convert.FromBase64String(fb64));
                        }
                    }
                }
                catch (Exception fex) { try { File.WriteAllText(Path.Combine(outDir, "full-error.txt"), fex.ToString(), Encoding.UTF8); } catch { } }

                TopMost = true;
                Activate();
                Native.SetForegroundWindow(Handle);
                await Task.Delay(600);
                var r = Bounds;
                using (var bmp = new Bitmap(r.Width, r.Height))
                {
                    bool printed = false;
                    try { printed = Native.CaptureWindow(Handle, bmp); } catch { }
                    if (printed && !IsMostlyBlack(bmp))
                    {
                        bmp.Save(Path.Combine(outDir, "window.png"), System.Drawing.Imaging.ImageFormat.Png);
                    }
                    else
                    {
                        using (var g = Graphics.FromImage(bmp))
                            g.CopyFromScreen(r.Location, Point.Empty, r.Size);
                        bmp.Save(Path.Combine(outDir, "window.png"), System.Drawing.Imaging.ImageFormat.Png);
                    }
                }
                TopMost = false;
            }
            catch (Exception ex)
            {
                File.WriteAllText(Path.Combine(outDir, "error.txt"), ex.ToString(), Encoding.UTF8);
            }
        }

        static bool IsMostlyBlack(Bitmap bmp)
        {
            long sum = 0;
            int n = 0;
            for (int y = 0; y < bmp.Height; y += 24)
            {
                for (int x = 0; x < bmp.Width; x += 24)
                {
                    var c = bmp.GetPixel(x, y);
                    sum += c.R + c.G + c.B;
                    n++;
                }
            }
            return n == 0 || sum / (n * 3) < 4;
        }

        static string ExtractJsonField(string json, string field)
        {
            var m = System.Text.RegularExpressions.Regex.Match(json, "\"" + field + "\"\\s*:\\s*\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : null;
        }

        static string UnescapeJson(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            if (s.Length >= 2 && s[0] == '"' && s[s.Length - 1] == '"') s = s.Substring(1, s.Length - 2);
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
                    case 'b': sb.Append('\b'); break;
                    case 'f': sb.Append('\f'); break;
                    case '"': sb.Append('"'); break;
                    case '\\': sb.Append('\\'); break;
                    case '/': sb.Append('/'); break;
                    case 'u':
                        if (i + 4 < s.Length)
                        {
                            sb.Append((char)Convert.ToInt32(s.Substring(i + 1, 4), 16));
                            i += 4;
                        }
                        break;
                    default: sb.Append(n); break;
                }
            }
            return sb.ToString();
        }
    }
}
