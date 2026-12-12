using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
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
        Form lyricsHost;
        WebView2 lyricsView;
        readonly TitleBar bar = new TitleBar();
        readonly string assetsDir;
        readonly string dataDir;
        readonly bool autoMode;
        readonly bool authProbe;
        readonly string authProbeMode;
        readonly string startUrl;
        readonly bool noPlay;
        readonly bool fullProbe;
        readonly bool settingsProbe;
        readonly bool barPinned;
        readonly bool statsProbe;
        readonly bool lyricsProbe;
        readonly bool audioTest;
        readonly bool uiProbe;

        const int BAR_FULL = 52;

        CoreWebView2Environment env;
        readonly System.Collections.Generic.List<string> authMessages = new System.Collections.Generic.List<string>();
        string cssText = "";
        string jsText = "";
        string hlsText = "";
        string scriptId;

        public MainForm(bool auto, string url, bool noPlay, string profile, string authProbeMode, bool fullProbe = false, bool settingsProbe = false, bool barProbe = false, bool statsProbe = false, bool audioTest = false, bool lyricsProbe = false, bool uiProbe = false)
        {
            autoMode = auto;
            this.authProbeMode = authProbeMode;
            authProbe = !string.IsNullOrEmpty(authProbeMode);
            this.noPlay = noPlay;
            this.fullProbe = fullProbe;
            this.settingsProbe = settingsProbe;
            this.barPinned = barProbe;
            this.statsProbe = statsProbe;
            this.audioTest = audioTest;
            this.lyricsProbe = lyricsProbe;
            this.uiProbe = uiProbe;

            assetsDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "assets");
            dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SoundCloudNeon");
            // a named profile keeps a second instance (diagnostics) off the real session
            if (!string.IsNullOrWhiteSpace(profile))
                dataDir = Path.Combine(dataDir, "profiles", profile.Trim());

            // restore the last visited page unless an explicit URL was given
            string savedStart = string.IsNullOrWhiteSpace(url) ? LoadLastUrl() : null;
            startUrl = !string.IsNullOrWhiteSpace(url) ? url : (!string.IsNullOrEmpty(savedStart) ? savedStart : START_URL);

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

        /// <summary>Last page is kept in the profile so the next launch opens where the user left off.</summary>
        string LoadLastUrl()
        {
            try
            {
                var file = Path.Combine(dataDir, "scn-state", "last.json");
                if (!File.Exists(file)) return null;
                var text = File.ReadAllText(file, Encoding.UTF8);
                var key = "\"url\"";
                var i = text.IndexOf(key, StringComparison.Ordinal);
                if (i < 0) return null;
                i = text.IndexOf('"', i + key.Length);
                if (i < 0) return null;
                var sb = new StringBuilder();
                for (i++; i < text.Length; i++)
                {
                    var c = text[i];
                    if (c == '\\' && i + 1 < text.Length)
                    {
                        var n = text[++i];
                        sb.Append(n == '/' ? '/' : n == 'n' ? '\n' : n == 't' ? '\t' : n);
                        continue;
                    }
                    if (c == '"') break;
                    sb.Append(c);
                }
                var url = sb.ToString();
                if (url.StartsWith("https://soundcloud.com/", StringComparison.OrdinalIgnoreCase)) return url;
            }
            catch { }
            return null;
        }

        void SaveSessionUrl(string url)
        {
            try
            {
                Uri uri;
                if (string.IsNullOrEmpty(url) || !Uri.TryCreate(url, UriKind.Absolute, out uri)) return;
                if (!uri.Host.EndsWith("soundcloud.com", StringComparison.OrdinalIgnoreCase)) return;
                var dir = Path.Combine(dataDir, "scn-state");
                Directory.CreateDirectory(dir);
                var json = "{\"url\":\"" + url.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"}";
                var file = Path.Combine(dir, "last.json");
                try { if (File.Exists(file) && File.ReadAllText(file, Encoding.UTF8) == json) return; } catch { }
                File.WriteAllText(file, json, Encoding.UTF8);
            }
            catch { }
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
            bar.Home.Click += (s, e) => GoHome();
            bar.Brand.Click += (s, e) => GoHome();
            bar.Badge.Click += (s, e) => GoHome();
            bar.Island.Click += (s, e) => SetIsland(!islandMode);
            bar.Stats.Click += (s, e) => RunPageScript("window.__SCN_OPEN_STATS__&&window.__SCN_OPEN_STATS__()");
            bar.Skin.Click += (s, e) => RunPageScript("window.__SCN_OPEN_LOOK__&&window.__SCN_OPEN_LOOK__()");
            bar.MouseDoubleClick += (s, e) => { if (e.Button == MouseButtons.Left) ToggleMaximize(); };

            foreach (Control c in new Control[] { bar, bar.Track, bar.Sub, bar.Bars })
            {
                if (c == bar) continue;
                c.MouseDown += DragWindow;
                c.MouseDoubleClick += (s, e) => { if (e.Button == MouseButtons.Left) ToggleMaximize(); };
            }
            bar.MouseDown += DragWindow;

            KeyDown += OnKeyDown;
            InitBar();
        }

        /// <summary>The title strip is permanent: the window buttons must stay
        /// reachable at any scroll position. Only full screen hides it.</summary>
        void InitBar()
        {
            bar.Height = BAR_FULL;
        }

        /// <summary>Home button in the title bar and Alt+Home both return to the discovery screen.
        /// The click goes through the page's own router, so the audio element is never
        /// recreated and the current track keeps playing.</summary>
        void GoHome()
        {
            var core = web.CoreWebView2;
            if (core == null) return;
            try
            {
                core.ExecuteScriptAsync(
                    "(function(){try{var a=document.querySelector('a[href=\"/discover\"]');" +
                    "if(a){a.click();return 1;}" +
                    "history.pushState({}, '', '/discover');window.dispatchEvent(new PopStateEvent('popstate'));return 2;" +
                    "}catch(e){return 0;}})()").ContinueWith(t =>
                    {
                        if (t.IsFaulted || t.Result != "0") return;
                        try { core.Navigate("https://soundcloud.com/discover"); } catch { }
                    }, TaskScheduler.FromCurrentSynchronizationContext());
            }
            catch { try { core.Navigate("https://soundcloud.com/discover"); } catch { } }
        }

        void ToggleMaximize()
        {
            WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
            bar.Max.ButtonKind = WindowState == FormWindowState.Maximized ? CaptionButton.Kind.Restore : CaptionButton.Kind.Maximize;
            bar.Max.Invalidate();
        }

        void RunPageScript(string js)
        {
            var core = web.CoreWebView2;
            if (core == null) return;
            try { core.ExecuteScriptAsync(js); } catch { }
        }

        void PostPage(string msg)
        {
            try { web.CoreWebView2.PostWebMessageAsString(msg); } catch { }
        }

        /// <summary>The dynamic island is the same window and the same document, just
        /// much smaller and always on top. The page hides the site and paints its own
        /// compact player, so the music never stops while the window changes shape.</summary>
        void SetIsland(bool on)
        {
            if (on == islandMode)
            {
                if (on) PostPage("scnisland|1");
                return;
            }
            if (on)
            {
                islandState = WindowState;
                islandBounds = Bounds;
                islandTopMost = TopMost;
                islandMinSize = MinimumSize;
                if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
                MinimumSize = Size.Empty;
                TopMost = true;
                islandMode = true;
                bar.Visible = false;
                Padding = new Padding(0);
                var wa = Screen.FromControl(this).WorkingArea;
                const int w = 404, h = 116;
                Bounds = new Rectangle(wa.X + (wa.Width - w) / 2, wa.Y + 14, w, h);
                try { Region = null; } catch { }
                Native.RoundCorners(Handle);
                ShowInTaskbar = false;
                try { Activate(); } catch { }
                islandPosted = Environment.TickCount;
                PostPage("scnisland|1");
            }
            else
            {
                islandMode = false;
                try { Region = null; } catch { }
                MinimumSize = islandMinSize;
                TopMost = islandTopMost;
                ShowInTaskbar = true;
                if (islandState == FormWindowState.Maximized) WindowState = FormWindowState.Maximized;
                else Bounds = islandBounds;
                bool hidden = chromeHidden || playerFull;
                bar.Visible = !hidden;
                Padding = hidden ? new Padding(0) : new Padding(RESIZE_GRIP);
                PostPage("scnisland|0");
            }
        }

        void ApplyRoundRegion(int radius)
        {
            try
            {
                using (var path = CaptionButton.Round(new Rectangle(0, 0, Math.Max(1, Width), Math.Max(1, Height)), radius))
                    Region = new Region(path);
            }
            catch { }
        }

        void SetWidgets(bool on)
        {
            widgetsWanted = on;
            if (on)
            {
                if (widgets == null || widgets.IsDisposed)
                {
                    widgets = new WidgetsForm();
                    widgets.TogglePlay = () => PostPage("scncmd|playpause");
                    widgets.Next = () => PostPage("scncmd|next");
                    widgets.Prev = () => PostPage("scncmd|prev");
                    widgets.OpenApp = () => { SetIsland(false); try { Activate(); } catch { } };
                    widgets.HideWidgets = () => { SetWidgets(false); PostPage("scncmd|widgetsoff"); };
                }
                try { widgets.Show(); widgets.BringToFront(); } catch { }
            }
            else if (widgets != null) widgets.Hide();
        }

        void UpdateWidgetSnapshot(string json)
        {
            if (widgets == null || widgets.IsDisposed) return;
            try { widgets.ApplySnapshot(json); } catch { }
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            try { if (widgets != null && !widgets.IsDisposed) widgets.Close(); } catch { }
            try { if (lyricsHost != null && !lyricsHost.IsDisposed) lyricsHost.Close(); } catch { }
            base.OnFormClosed(e);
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
            else if (e.KeyCode == Keys.F12 || (e.Control && e.Shift && e.KeyCode == Keys.I))
{
    try { core.OpenDevToolsWindow(); } catch { }
    e.Handled = true;
}
            else if (e.KeyCode == Keys.F11) { ToggleFullScreen(); e.Handled = true; }
            else if (e.Alt && e.KeyCode == Keys.Home) { GoHome(); e.Handled = true; }
            else if (e.Control && e.Alt && e.KeyCode == Keys.M) { SetIsland(!islandMode); e.Handled = true; }
            else if (e.Control && e.Alt && e.KeyCode == Keys.W) { SetWidgets(!widgetsWanted); e.Handled = true; }
            else if (e.Control && !e.Shift && !e.Alt && e.KeyCode == Keys.K)
            {
                RunPageScript("window.__SCN_SEARCH__&&window.__SCN_SEARCH__()");
                e.Handled = true;
            }
        }

        bool chromeHidden;
        bool playerFull;
        bool islandMode;
        int islandPosted;
        bool widgetsWanted;
        Rectangle islandBounds;
        FormWindowState islandState;
        bool islandTopMost;
        Size islandMinSize;
        WidgetsForm widgets;

        /// <summary>The window chrome is visible while browsing; it steps aside only for
        /// F11 or a deliberately expanded player, which has its own close button.</summary>
        void SyncChrome()
        {
            bool hidden = chromeHidden || playerFull;
            if (bar.Visible == !hidden && Padding.All == (hidden ? 0 : RESIZE_GRIP)) return;
            bar.Visible = !hidden;
            Padding = hidden ? new Padding(0) : new Padding(RESIZE_GRIP);
        }

        void ToggleFullScreen()
        {
            chromeHidden = !chromeHidden;
            SyncChrome();
        }

        void ToggleFullScreenTo(bool full)
        {
            chromeHidden = full;
            SyncChrome();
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
                    var hlsPath = Path.Combine(assetsDir, "hls.light.min.js");
                    hlsText = File.Exists(hlsPath) ? File.ReadAllText(hlsPath) : "";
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
            env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            await web.EnsureCoreWebView2Async(env);

            var core = web.CoreWebView2;
            var st = core.Settings;
            st.IsStatusBarEnabled = false;
            st.AreDefaultContextMenusEnabled = false;
            st.IsSwipeNavigationEnabled = false;
            st.IsPinchZoomEnabled = false;
            st.IsZoomControlEnabled = false;
            st.AreBrowserAcceleratorKeysEnabled = true;
            st.AreDevToolsEnabled = true;  
            st.IsPasswordAutosaveEnabled = true;
            st.IsGeneralAutofillEnabled = true;
            st.IsWebMessageEnabled = true;

            try { core.Profile.PreferredColorScheme = CoreWebView2PreferredColorScheme.Dark; } catch { }
            // OAuth providers hand the session back through cookies set in popups;
            // tracking prevention must not drop them.
            try { core.Profile.PreferredTrackingPreventionLevel = CoreWebView2TrackingPreventionLevel.None; } catch { }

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
            else if (authProbe) RunAuthProbeAsync();
        }

        /// <summary>Diagnostic: clicks "Continue with Google" inside the auth frame and reports
        /// whether SoundCloud got a real popup instead of its "enable popup windows" error.</summary>
        async Task RunAuthProbeAsync()
        {
            var outDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto");
            Directory.CreateDirectory(outDir);
            var log = new StringBuilder();
            try
            {
                if (authProbeMode == "modal")
                {
                    await Task.Delay(8000);
                    var click = await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var all=[].slice.call(document.querySelectorAll('button,a'));" +
                        "var b=all.filter(function(e){return /^(sign in|войти)$/i.test((e.textContent||'').trim());})[0];" +
                        "if(!b)return 'no-button';b.click();return 'clicked';})()");
                    log.AppendLine("sign-in click: " + click);
                    await Task.Delay(6000);
                    try
                    {
                        var rects = await web.CoreWebView2.ExecuteScriptAsync(
                            "(function(){var out=[];['.modal__modal','.webAuthContainerWrapper','.webAuthContainerWrapper iframe','.webAuthContainer'].forEach(function(s){" +
                            "var e=document.querySelector(s);if(!e){out.push(s+'=none');return;}var r=e.getBoundingClientRect(),c=getComputedStyle(e);" +
                            "out.push(s+'='+[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)].join(',')+' h='+c.height+' pad='+c.padding+' border='+c.borderTopWidth+'/'+c.borderBottomWidth+' bg='+c.backgroundColor+' pos='+c.position+' top='+c.top+' mt='+c.marginTop+' tr='+c.transform);});" +
                            "return out.join('\\n');})()");
                        log.AppendLine("rects: " + UnescapeJson(rects));
                        var kids = await web.CoreWebView2.ExecuteScriptAsync(
                            "(function(){var w=document.querySelector('.webAuthContainer');if(!w)return 'none';" +
                            "var k=[].slice.call(w.children).map(function(e){var r=e.getBoundingClientRect();return e.tagName+'.'+(e.className||'')+'='+Math.round(r.height);});" +
                            "return k.join(' | ')+'\\nHTML: '+w.innerHTML.slice(0,900);})()");
                        log.AppendLine("kids: " + UnescapeJson(kids));
                    }
                    catch (Exception ex) { log.AppendLine("rects err: " + ex.Message); }
                    await Task.Delay(4000);
                }
                else
                {
                    await Task.Delay(22000);
                }
                log.AppendLine("auth messages:");
                foreach (var m in authMessages) log.AppendLine("  " + m);
            }
            catch (Exception ex) { log.AppendLine("err: " + ex.Message); }
            log.AppendLine("open forms: " + Application.OpenForms.Count);
            foreach (Form f in Application.OpenForms)
            {
                log.AppendLine("  " + f.GetType().Name + " | " + f.Text + " | " + f.Bounds);
                if (f != this)
                {
                    try
                    {
                        using (var bmp = new Bitmap(f.Width, f.Height))
                        {
                            if (Native.CaptureWindow(f.Handle, bmp))
                                bmp.Save(Path.Combine(outDir, "popup.png"), System.Drawing.Imaging.ImageFormat.Png);
                        }
                    }
                    catch { }
                }
            }
            log.AppendLine("frames:");
            File.WriteAllText(Path.Combine(outDir, "authprobe.txt"), log.ToString(), Encoding.UTF8);
            await Task.Delay(2000);
            await DumpDiagnosticsAsync(outDir);
            await Task.Delay(1500);
            Close();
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
                "html{min-height:100vh!important;background:#0b0718!important}" +
                "body{background:transparent!important;font-family:Inter,'Segoe UI',system-ui,sans-serif!important}" +
                "::-webkit-scrollbar{width:0!important;height:0!important}" +
                "body::before{content:none!important}" +
                "body::after{content:none!important}" +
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
                ".app-header{display:none!important}" +
                "main{min-height:0!important;height:auto!important}" +
                "main.vertically-centered{display:block!important;justify-content:flex-start!important;" +
                "min-height:0!important;padding:26px 26px 22px!important;box-sizing:border-box!important}" +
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
                ".header-wrapper{display:flex!important;align-items:center!important;gap:12px!important;margin:0 0 20px!important}" +
                ".simple-header-title{font-family:Inter,'Segoe UI',system-ui,sans-serif!important;" +
                "font-size:21px!important;line-height:1.2!important;font-weight:800!important;" +
                "letter-spacing:-.02em!important;background:linear-gradient(120deg,#fff 0%,#ffd6ee 45%,#ff9ad6 72%,#c9a7ff 100%);" +
                "-webkit-background-clip:text;background-clip:text;color:transparent!important;text-align:left!important}" +
                ".back-button{flex:0 0 auto;width:34px!important;height:34px!important;border-radius:50%!important;" +
                "background:rgba(255,255,255,.05)!important;border:1px solid rgba(170,130,255,.18)!important;" +
                "color:#c9bfff!important;display:flex!important;align-items:center!important;justify-content:center!important;" +
                "transition:background .18s ease,color .18s ease,border-color .18s ease!important}" +
                ".back-button:hover{background:rgba(255,45,149,.18)!important;border-color:rgba(255,45,149,.5)!important;color:#fff!important}" +
                ".back-button svg{width:16px!important;height:16px!important}" +
                ".form-element-wrapper--readonly label{opacity:.62!important}" +
                ".form-element-wrapper--readonly .ui-evo-input{color:#c9c2e0!important}" +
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
            sb.Append(";var __aa=function(){try{(document.head||document.documentElement).appendChild(__a);}catch(e){}};__aa();document.addEventListener('DOMContentLoaded',__aa);}catch(e){}");
            // the neon card is the iframe itself, so the form reports its own height to the parent
            sb.Append("try{var __hT=null;var __scnH=function(){if(__hT)clearTimeout(__hT);__hT=setTimeout(function(){__hT=null;");
            sb.Append("var m=document.querySelector('main')||document.querySelector('#app');if(!m)return;");
            sb.Append("try{var mr=m.getBoundingClientRect();var h=mr.height;");
            sb.Append("var nh=document.querySelector('.need-help-wrapper-ui-evo')||document.querySelector('.need-help-link');");
            sb.Append("if(nh){var nr=nh.getBoundingClientRect();if(nr.height>0&&nr.bottom>mr.bottom)h+=nr.bottom-mr.bottom;}");
            sb.Append("h=Math.ceil(h)+16;window.top.postMessage('scnheight:'+h,'*');}catch(e){}},120);};");
            sb.Append("__scnH();setTimeout(__scnH,300);setTimeout(__scnH,1200);setTimeout(__scnH,2500);");
            sb.Append("window.addEventListener('load',__scnH);document.addEventListener('DOMContentLoaded',__scnH);window.addEventListener('resize',__scnH);");
            sb.Append("try{new MutationObserver(__scnH).observe(document.documentElement,{childList:true,subtree:true});}catch(e){}");
            sb.Append("}catch(e){}");
            if (authProbe) sb.Append(AuthProbeJs());
            sb.Append("return;}");
            if (authProbe)
            {
                sb.Append("try{window.addEventListener('message',function(e){try{chrome.webview.postMessage('authprobe|'+(e.origin||'')+'|'+String(e.data).slice(0,400000));}catch(x){}});}catch(e){}");
                sb.Append("try{setTimeout(function(){var f=document.querySelector('.webAuthContainerWrapper iframe');");
                sb.Append("if(!f){chrome.webview.postMessage('authprobe|rect|none');return;}var r=f.getBoundingClientRect();var cs=getComputedStyle(f);");
                sb.Append("chrome.webview.postMessage('authprobe|rect|top='+Math.round(r.top)+' h='+Math.round(r.height)+' cssH='+cs.height+' radius='+cs.borderRadius+' attrH='+f.getAttribute('height'));},20000);}catch(e){}");
            }
            sb.Append("try{window.addEventListener('message',function(e){var d=String(e.data||'');");
            sb.Append("if(d.indexOf('scnheight:')!==0)return;var h=parseInt(d.slice(10),10);if(!h||h<160)return;");
            sb.Append("var f=document.querySelector('.webAuthContainerWrapper iframe');if(!f)return;");
            sb.Append("var cur=parseInt(f.style.height||'0',10);if(Math.abs(cur-h)<6)return;");
            sb.Append("f.style.setProperty('height',h+'px','important');");
            sb.Append("var w=f.parentElement;if(w){var t=Math.max(72,Math.round((window.innerHeight-h)/2));w.style.setProperty('top',t+'px','important');}});}catch(e){}");
            sb.Append("try{var __CSS=");
            sb.Append(JsonString(cssText + (autoMode ? "\n#onetrust-consent-sdk,#onetrust-banner-sdk,#onetrust-pc-sdk,.onetrust-pc-dark-filter{display:none!important}\n.commentPopover{display:none!important}" : "")));
            sb.Append(";function __apply(){try{var s=window.__SCN_SHEET;");
            sb.Append("if(!s||s.__css!==__CSS){s=new CSSStyleSheet();s.replaceSync(__CSS);s.__css=__CSS;window.__SCN_SHEET=s;}");
            sb.Append("var a=document.adoptedStyleSheets,has=false;for(var i=0;i<a.length;i++){if(a[i]===s){has=true;break;}}");
            sb.Append("if(!has){document.adoptedStyleSheets=a.concat([s]);}}catch(e){console.error('[SCN css]',e);}}");
            sb.Append("__apply();document.addEventListener('DOMContentLoaded',__apply);");
            sb.Append("setTimeout(__apply,60);setTimeout(__apply,700);\n");
            if (!string.IsNullOrEmpty(hlsText))
            {
                sb.Append("try{\n");
                sb.Append(hlsText);
                sb.Append("\n}catch(e){console.error('[SCN hls]',e);}\n");
            }
            sb.Append(jsText);
            sb.Append("\n}catch(e){console.error('[SCN]',e);}})();");
            return sb.ToString();
        }

        /// <summary>Probe injected into the auth iframe: walks the sign-in form and reports back.</summary>
        string AuthProbeJs()
        {
            var sb = new StringBuilder();
            sb.Append("try{");
            sb.Append("function __rep(m){try{window.top.postMessage('scnprobe:'+m,'*');}catch(e){}}");
            sb.Append("__rep('href='+location.href);");
            sb.Append("__rep('frame='+innerWidth+'x'+innerHeight);");
            if (authProbeMode == "email")
            {
                sb.Append("setTimeout(function(){");
                sb.Append("var inp=document.querySelector('.connect-form input,input[type=email],input[type=text]');");
                sb.Append("if(!inp){__rep('no-input');return;}");
                sb.Append("var set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;");
                sb.Append("set.call(inp,'probe@example.com');");
                sb.Append("inp.dispatchEvent(new Event('input',{bubbles:true}));");
                sb.Append("inp.dispatchEvent(new Event('change',{bubbles:true}));");
                sb.Append("var btn=document.querySelector('#sign_in_up_submit')||document.querySelector('button[type=submit]');");
                sb.Append("__rep('filled, submitDisabled='+(btn?btn.disabled:'none'));");
                sb.Append("if(btn&&!btn.disabled){btn.click();__rep('submitted');}");
                sb.Append("},4000);");
                sb.Append("setTimeout(function(){");
                sb.Append("var pw=document.querySelector('input[type=password]');");
                sb.Append("__rep('passwordField='+(pw?'yes':'no'));");
                sb.Append("var btn=document.querySelector('#sign_in_up_submit')||document.querySelector('button[type=submit]');");
                sb.Append("if(btn){var r=btn.getBoundingClientRect();");
                sb.Append("__rep('submit='+Math.round(r.top)+'..'+Math.round(r.bottom)+' view='+innerHeight+' scroll='+document.documentElement.scrollHeight);}");
                sb.Append("var t=(document.body.innerText||'').replace(/\\s+/g,' ');");
                sb.Append("__rep('text='+t.slice(0,200));");
                sb.Append("var eb=document.elementFromPoint(Math.round(innerWidth/2),innerHeight-30);");
                sb.Append("__rep('atBottom='+(eb?eb.tagName+'.'+String(eb.className||''):'none')+' bg='+(eb?getComputedStyle(eb).backgroundColor:'')+' rect='+(eb?[Math.round(eb.getBoundingClientRect().top),Math.round(eb.getBoundingClientRect().height)].join(','):''));");
                sb.Append("},12000);");
            }
            else if (authProbeMode == "none")
            {
                sb.Append("setTimeout(function(){var t=(document.body.innerText||'').replace(/\\s+/g,' ');");
                sb.Append("__rep('text='+t.slice(0,200));");
                sb.Append("var out=[];['main','.web-library-surface','.sign-in-up-form','#app','.entry-screen-title','.l-content'].forEach(function(sel){");
                sb.Append("var e=document.querySelector(sel);out.push(sel+'='+(e?Math.round(e.getBoundingClientRect().height):'x'));});");
                sb.Append("__rep('sizes '+out.join(' ')+' inner='+innerHeight+' scrollH='+document.documentElement.scrollHeight+' clientH='+document.documentElement.clientHeight);");
                sb.Append("},6000);");
            }
            else
            {
                sb.Append("setTimeout(function(){");
                sb.Append("var b=document.querySelector('[data-testid=\"sign_in_up_provider_google\"]');");
                sb.Append("__rep('btn='+(b?'yes':'no'));if(b){try{b.click();__rep('clicked');}catch(e){__rep('clickerr='+e);}}");
                sb.Append("},4000);");
                sb.Append("setTimeout(function(){var t=(document.body.innerText||'');");
                sb.Append("__rep('popupErr='+(t.toLowerCase().indexOf('popup')>=0));__rep('url='+location.href);},13000);");
            }
            sb.Append("}catch(e){}");
            return sb.ToString();
        }

        /// <summary>Theme-only injection for popup windows: no page scripts, just the stylesheet.</summary>
        string BuildCssBootstrap()
        {
            var sb = new StringBuilder();
            sb.Append("(function(){try{var __CSS=");
            sb.Append(JsonString(cssText));
            sb.Append(";function __apply(){try{var s=window.__SCN_SHEET;");
            sb.Append("if(!s||s.__css!==__CSS){s=new CSSStyleSheet();s.replaceSync(__CSS);s.__css=__CSS;window.__SCN_SHEET=s;}");
            sb.Append("var a=document.adoptedStyleSheets,has=false;for(var i=0;i<a.length;i++){if(a[i]===s){has=true;break;}}");
            sb.Append("if(!has){document.adoptedStyleSheets=a.concat([s]);}}catch(e){}}");
            sb.Append("__apply();document.addEventListener('DOMContentLoaded',__apply);");
            sb.Append("setTimeout(__apply,60);setTimeout(__apply,700);}catch(e){}})();");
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

            if (msg.StartsWith("scnbar|", StringComparison.Ordinal))
            {
                try { bar.ApplyTheme(msg.Substring(7)); } catch { }
                if (widgets != null && !widgets.IsDisposed) { try { widgets.ApplyTheme(msg.Substring(7)); } catch { } }
                return;
            }
            if (msg.StartsWith("scnfull|", StringComparison.Ordinal))
            {
                playerFull = msg.EndsWith("|1", StringComparison.Ordinal);
                SyncChrome();
                return;
            }
            if (msg.StartsWith("scnlyrics|", StringComparison.Ordinal))
            {
                RequestLyrics(msg.Substring(10));
                return;
            }
            if (msg.StartsWith("scnisland|", StringComparison.Ordinal))
            {
                SetIsland(msg.EndsWith("|1", StringComparison.Ordinal));
                return;
            }
            if (msg.StartsWith("scnislandmin|", StringComparison.Ordinal))
            {
                SetIsland(false);
                WindowState = FormWindowState.Minimized;
                return;
            }
            if (msg.StartsWith("scnislanddrag|", StringComparison.Ordinal))
            {
                Native.ReleaseCapture();
                Native.SendMessage(Handle, Native.WM_NCLBUTTONDOWN, (IntPtr)Native.HTCAPTION, IntPtr.Zero);
                return;
            }
            if (msg.StartsWith("scnwidgets|", StringComparison.Ordinal))
            {
                SetWidgets(msg.EndsWith("|1", StringComparison.Ordinal));
                return;
            }
            if (msg.StartsWith("scnwidget|", StringComparison.Ordinal))
            {
                UpdateWidgetSnapshot(msg.Substring(10));
                return;
            }

            var p = msg.Split('|');
            if (p[0] == "state" && p.Length >= 5)
            {
                bar.Track.Text = p[1];
                bar.Sub.Text = p[2];
                bool playing = p[4] == "1";
                bar.Bars.Active = playing;
                // idle bars read as a stray row of dashes in an empty title bar
                bar.Bars.Visible = playing;
                // after an SPA navigation the page is a fresh document: restore
                // the compact player if the window is still an island
                if (islandMode && Environment.TickCount - islandPosted > 1200)
                {
                    islandPosted = Environment.TickCount;
                    PostPage("scnisland|1");
                }
            }
            else if (p[0] == "session" && p.Length >= 2)
            {
                SaveSessionUrl(p[1]);
            }
            else if (p[0] == "authprobe")
            {
                authMessages.Add(msg);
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

        sealed class LyricsResult
        {
            public string Text;
            public string Lrc;
            public string Url;
            public string Source;
            public string Error;
        }

        /// <summary>Lyrics lookup requested by the page. LRCLIB answers directly and
        /// usually ships timings; Genius is used as a fallback and is loaded in a
        /// hidden WebView2 because direct HTTP requests get a Cloudflare 403.</summary>
        async void RequestLyrics(string payload)
        {
            int id;
            int.TryParse(ExtractJsonField(payload, "id") ?? "", out id);
            var artist = LyricField(payload, "artist");
            var title = LyricField(payload, "title");
            int duration;
            int.TryParse(ExtractJsonField(payload, "duration") ?? "", out duration);

            LyricsResult r;
            try
            {
                r = await FetchLrclibAsync(artist, title, duration);
                if (r == null)
                    r = await FetchLyricsAsync((artist + " " + title).Trim());
            }
            catch (Exception ex)
            {
                LyrLog("request EX " + ex.GetType().Name + ": " + ex.Message);
                r = new LyricsResult { Error = "net" };
            }

            var sb = new StringBuilder();
            sb.Append("scnlyrics|{\"id\":").Append(id);
            sb.Append(",\"ok\":").Append(string.IsNullOrEmpty(r.Text) && string.IsNullOrEmpty(r.Lrc) ? "false" : "true");
            if (!string.IsNullOrEmpty(r.Text)) sb.Append(",\"text\":").Append(JsonString(r.Text));
            if (!string.IsNullOrEmpty(r.Lrc)) sb.Append(",\"lrc\":").Append(JsonString(r.Lrc));
            if (!string.IsNullOrEmpty(r.Url)) sb.Append(",\"url\":").Append(JsonString(r.Url));
            if (!string.IsNullOrEmpty(r.Source)) sb.Append(",\"source\":").Append(JsonString(r.Source));
            if (!string.IsNullOrEmpty(r.Error)) sb.Append(",\"error\":").Append(JsonString(r.Error));
            sb.Append('}');
            try { web.CoreWebView2.PostWebMessageAsString(sb.ToString()); } catch { }
        }

        /// <summary>LRCLIB is a plain JSON API without Cloudflare in front, so the host
        /// can read it directly. A synced version is preferred; a plain one is enough
        /// to show the sheet when no timings exist.</summary>
        async Task<LyricsResult> FetchLrclibAsync(string artist, string title, int duration)
        {
            if (string.IsNullOrWhiteSpace(artist) || string.IsNullOrWhiteSpace(title)) return null;
            var exact = "https://lrclib.net/api/get?artist_name=" + Uri.EscapeDataString(artist) +
                        "&track_name=" + Uri.EscapeDataString(title) +
                        (duration > 0 ? "&duration=" + duration : "");
            var body = await Task.Run(() => TryGet(exact));
            if (string.IsNullOrEmpty(body) || body.IndexOf("\"syncedLyrics\":", StringComparison.Ordinal) < 0)
            {
                var search = "https://lrclib.net/api/search?q=" + Uri.EscapeDataString(artist + " " + title);
                var list = await Task.Run(() => TryGet(search));
                if (!string.IsNullOrEmpty(list)) body = list;
            }
            if (string.IsNullOrEmpty(body)) return null;

            var pick = PickLrclib(body, duration);
            LyrLog("lrclib found=" + (pick != null) +
                   " synced=" + (pick != null && pick.Lrc != null ? pick.Lrc.Length : 0) +
                   " plain=" + (pick != null && pick.Text != null ? pick.Text.Length : 0));
            if (pick != null) return pick;
            if (body.IndexOf("\"instrumental\":true", StringComparison.Ordinal) >= 0)
                return new LyricsResult { Error = "instrumental", Source = "lrclib" };
            return null;
        }

        /// <summary>LRCLIB returns either a single object or an array. Timings win
        /// over a plain sheet, and among several candidates the one whose length is
        /// closest to the playing track is used.</summary>
        static LyricsResult PickLrclib(string body, int duration)
        {
            var objs = new System.Collections.Generic.List<string>();
            foreach (Match m in Regex.Matches(body ?? "", "\\{[^{}]*\\}")) objs.Add(m.Value);
            if (objs.Count == 0 && !string.IsNullOrEmpty(body)) objs.Add(body);

            LyricsResult best = null;
            double bestScore = double.MaxValue;
            foreach (var o in objs)
            {
                var synced = LyricField(o, "syncedLyrics");
                var plain = LyricField(o, "plainLyrics");
                if (synced.Length == 0 && plain.Length == 0) continue;
                double d = 0;
                double.TryParse(ExtractJsonField(o, "duration") ?? "",
                    System.Globalization.NumberStyles.Float,
                    System.Globalization.CultureInfo.InvariantCulture, out d);
                double score = (duration > 0 && d > 0) ? Math.Abs(d - duration) : 999;
                if (synced.Length > 0) score -= 1000;
                if (best == null || score < bestScore)
                {
                    bestScore = score;
                    best = new LyricsResult
                    {
                        Lrc = synced,
                        Text = plain.Length > 0 ? plain : DemoTiming(synced),
                        Url = "https://lrclib.net",
                        Source = "lrclib"
                    };
                }
            }
            return best;
        }

        static string DemoTiming(string lrc)
        {
            if (string.IsNullOrEmpty(lrc)) return "";
            var sb = new StringBuilder();
            foreach (var line in lrc.Split('\n'))
            {
                var text = Regex.Replace(line, "^\\[[^\\]]*\\]", "").Trim();
                if (text.Length > 0) sb.AppendLine(text);
            }
            return sb.ToString().Trim();
        }

        string TryGet(string url)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(url);
                req.Timeout = 12000;
                req.ReadWriteTimeout = 12000;
                req.UserAgent = "SoundCloudNeon/1.0 (desktop client)";
                req.Accept = "application/json";
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var stream = resp.GetResponseStream())
                using (var reader = new StreamReader(stream, Encoding.UTF8))
                    return reader.ReadToEnd();
            }
            catch (Exception ex) { LyrLog("lrclib GET failed: " + ex.Message); return null; }
        }

        const string LYRICS_JS =
            "(function(){var cs=document.querySelectorAll('[data-lyrics-container=\"true\"]');" +
            "if(!cs.length)return '';var out=[];" +
            "for(var i=0;i<cs.length;i++){var d=cs[i].cloneNode(true);" +
            "var x=d.querySelectorAll('[data-exclude-from-selection=\"true\"]');" +
            "for(var j=0;j<x.length;j++)x[j].parentNode.removeChild(x[j]);" +
            "var br=d.querySelectorAll('br');" +
            "for(var k=0;k<br.length;k++)br[k].parentNode.replaceChild(document.createTextNode('\\n'),br[k]);" +
            "out.push(d.textContent);}return out.join('\\n');})()";

        async Task EnsureLyricsViewAsync()
        {
            if (lyricsView != null && lyricsView.CoreWebView2 != null) return;
            LyrLog("creating hidden view");
            if (lyricsHost == null)
            {
                lyricsHost = new Form();
                lyricsHost.Text = "SoundCloudNeon";
                lyricsHost.FormBorderStyle = FormBorderStyle.None;
                lyricsHost.ShowInTaskbar = false;
                lyricsHost.StartPosition = FormStartPosition.Manual;
                lyricsHost.Location = new Point(-4000, -4000);
                lyricsHost.Size = new Size(1000, 780);
                lyricsHost.Opacity = 0;
                lyricsHost.Owner = this;

                lyricsView = new WebView2();
                lyricsView.Dock = DockStyle.Fill;
                lyricsHost.Controls.Add(lyricsView);
                lyricsHost.Show();
                try { Activate(); } catch { }
            }
            await lyricsView.EnsureCoreWebView2Async(env);
            try
            {
                var s = lyricsView.CoreWebView2.Settings;
                s.AreDefaultContextMenusEnabled = false;
                s.AreDevToolsEnabled = false;
                s.IsStatusBarEnabled = false;
            }
            catch { }
        }

        void LyricsNavigate(string url)
        {
            try { lyricsView.CoreWebView2.Navigate(url); }
            catch { }
        }

        async Task<string> LyricsReadAsync(string js, Func<string, bool> accept, int tries)
        {
            var core = lyricsView.CoreWebView2;
            for (var i = 0; i < tries; i++)
            {
                string text = null;
                try { text = UnescapeJson(await core.ExecuteScriptAsync(js)); }
                catch { }
                if (!string.IsNullOrEmpty(text))
                {
                    text = text.Trim();
                    if (accept == null || accept(text)) return text;
                }
                await Task.Delay(350);
            }
            return null;
        }

        async Task<LyricsResult> FetchLyricsAsync(string query)
        {
            LyrLog("query=[" + query + "]");
            if (string.IsNullOrEmpty(query)) return new LyricsResult { Error = "empty" };
            await EnsureLyricsViewAsync();
            if (lyricsView == null || lyricsView.CoreWebView2 == null)
                return new LyricsResult { Error = "net" };

            var searchUrl = "https://genius.com/api/search/multi?q=" + Uri.EscapeDataString(query);
            LyricsNavigate(searchUrl);
            var body = await LyricsReadAsync("document.body?document.body.innerText:''",
                x => x.IndexOf("\"sections\"", StringComparison.Ordinal) >= 0, 70);
            LyrLog("search body len=" + (body == null ? -1 : body.Length));
            if (string.IsNullOrEmpty(body)) return new LyricsResult { Error = "net" };

            var hit = Regex.Match(body, "\"path\"\\s*:\\s*\"(\\/[^\"]*-lyrics)\"");
            if (!hit.Success) { LyrLog("no hit"); return new LyricsResult { Error = "empty" }; }

            if (body.Substring(0, hit.Index).IndexOf("\"instrumental\":true", StringComparison.Ordinal) >= 0)
                return new LyricsResult { Error = "instrumental" };

            var slug = hit.Groups[1].Value.Replace("\\/", "/");
            var url = "https://genius.com" + slug;
            LyrLog("song url=" + url);
            LyricsNavigate(url);
            var landed = await LyricsReadAsync("location.href",
                x => x.IndexOf(slug, StringComparison.OrdinalIgnoreCase) >= 0, 70);
            if (string.IsNullOrEmpty(landed)) { LyrLog("song nav failed, href=" + landed); return new LyricsResult { Error = "net" }; }

            var text = await LyricsReadAsync(LYRICS_JS, x => x.Length > 0, 70);
            LyrLog("lyrics len=" + (text == null ? -1 : text.Length));
            if (string.IsNullOrEmpty(text)) return new LyricsResult { Error = "empty", Url = url };
            text = Regex.Replace(text, "\\n{3,}", "\n\n").Trim();
            return new LyricsResult { Text = text, Url = url, Source = "genius" };
        }

        void LyrLog(string msg)
        {
            if (!autoMode) return;
            try
            {
                var dir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto");
                Directory.CreateDirectory(dir);
                File.AppendAllText(Path.Combine(dir, "lyrics-debug.txt"), DateTime.Now.ToString("HH:mm:ss.fff") + " " + msg + "\n", Encoding.UTF8);
            }
            catch { }
        }

        /// <summary>Reads a JSON string field without breaking on escaped quotes.</summary>
        static string LyricField(string json, string field)
        {
            var m = Regex.Match(json ?? "", "\"" + field + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
            return m.Success ? UnescapeJson("\"" + m.Groups[1].Value + "\"") : "";
        }

        void OnNewWindow(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            string opener = null;
            try
            {
                if (e.OriginalSourceFrameInfo != null) opener = e.OriginalSourceFrameInfo.Source;
            }
            catch { }

            if (NeedsPopup(e.Uri, opener))
            {
                e.Handled = true;
                var deferral = e.GetDeferral();
                OpenPopupAsync(e, deferral);
                return;
            }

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
                OpenExternal(e.Uri);
            }
        }

        static void OpenExternal(string url)
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
        }

        /// <summary>
        /// window.open() from the auth frame or towards an identity provider has to become a
        /// real popup: the sign-in page checks the return value and refuses to continue otherwise.
        /// </summary>
        static bool NeedsPopup(string raw, string opener)
        {
            Uri uri;
            if (!Uri.TryCreate(raw, UriKind.Absolute, out uri)) return false;
            var host = uri.Host.ToLowerInvariant();
            var path = uri.AbsolutePath.ToLowerInvariant();

            if (opener != null && opener.IndexOf("secure.soundcloud.com", StringComparison.OrdinalIgnoreCase) >= 0) return true;
            if (host == "accounts.google.com" || host.EndsWith(".google.com") || host.EndsWith(".gstatic.com")) return true;
            if (host.EndsWith("facebook.com") || host.EndsWith("apple.com")) return true;
            if (host.EndsWith("soundcloud.com") && path.IndexOf("/signin/oauth", StringComparison.Ordinal) >= 0) return true;
            return false;
        }

        async void OpenPopupAsync(CoreWebView2NewWindowRequestedEventArgs e, CoreWebView2Deferral deferral)
        {
            PopupWindow popup = null;
            try
            {
                var size = new Size(1000, 780);
                try
                {
                    var f = e.WindowFeatures;
                    if (f != null && f.Width >= 320 && f.Height >= 320)
                        size = new Size((int)f.Width, (int)f.Height + 40);
                }
                catch { }
                // identity providers lay out badly in SoundCloud's 450x600 popup
                if (size.Width < 520) size.Width = 520;
                if (size.Height < 700) size.Height = 700;

                var area = Screen.FromControl(this).WorkingArea;
                size.Width = Math.Min(size.Width, area.Width - 40);
                size.Height = Math.Min(size.Height, area.Height - 40);
                var loc = new Point(
                    Math.Max(area.Left, Left + (Width - size.Width) / 2),
                    Math.Max(area.Top, Top + (Height - size.Height) / 2));

                popup = new PopupWindow("SoundCloud Neon", size, loc);
                popup.Owner = this;

                await popup.Web.EnsureCoreWebView2Async(env);
                var pc = popup.Web.CoreWebView2;
                pc.Settings.AreDefaultContextMenusEnabled = false;
                pc.Settings.IsStatusBarEnabled = false;
                pc.Settings.IsPasswordAutosaveEnabled = true;
                pc.Settings.IsGeneralAutofillEnabled = true;

                Uri target;
                bool own = Uri.TryCreate(e.Uri, UriKind.Absolute, out target) &&
                           target.Host.EndsWith("soundcloud.com", StringComparison.OrdinalIgnoreCase);
                if (own) await pc.AddScriptToExecuteOnDocumentCreatedAsync(BuildCssBootstrap());

                pc.WindowCloseRequested += delegate { try { popup.Close(); } catch { } };
                pc.DocumentTitleChanged += delegate { try { popup.SetTitle(pc.DocumentTitle); } catch { } };
                pc.NewWindowRequested += delegate (object s2, CoreWebView2NewWindowRequestedEventArgs e2)
                {
                    e2.Handled = true;
                    try { pc.Navigate(e2.Uri); } catch { }
                };

                e.NewWindow = pc;
                popup.Show(this);
            }
            catch (Exception ex)
            {
                Debug.WriteLine("popup failed: " + ex.Message);
                try { if (popup != null) popup.Close(); } catch { }
                try { web.CoreWebView2.Navigate(e.Uri); } catch { }
            }
            finally
            {
                try { deferral.Complete(); } catch { }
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
            if (audioTest) await RunAudioTestAsync(outDir);
            if (fullProbe)
            {
                try
                {
                    await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var b=document.getElementById('scn-expand');if(!b)return 'none';b.click();return 'full';})()");
                }
                catch { }
                await Task.Delay(1500);
            }
            if (settingsProbe)
            {
                try
                {
                    await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var b=document.getElementById('scn-gear');if(!b)return 'none';b.click();return 'settings';})()");
                }
                catch { }
                await Task.Delay(1200);
                try
                {
                    await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var b=document.querySelector('[data-tab=\"look\"]');if(b)b.click();" +
                        "try{var c=document.createElement('canvas');c.width=960;c.height=600;var g=c.getContext('2d');" +
                        "var lg=g.createLinearGradient(0,0,960,600);lg.addColorStop(0,'#141a33');lg.addColorStop(.5,'#2a1b46');lg.addColorStop(1,'#5a2450');" +
                        "g.fillStyle=lg;g.fillRect(0,0,960,600);" +
                        "var glows=[[190,120,260,'#ff2d95'],[760,420,320,'#5ee7ff'],[520,90,220,'#8b3dff']];" +
                        "for(var k=0;k<glows.length;k++){var q=glows[k];var rg=g.createRadialGradient(q[0],q[1],0,q[0],q[1],q[2]);rg.addColorStop(0,q[3]);rg.addColorStop(1,'rgba(0,0,0,0)');g.globalAlpha=.5;g.fillStyle=rg;g.fillRect(0,0,960,600);}" +
                        "window.__SCN_LOOK__.photo=c.toDataURL('image/jpeg',.82);window.__SCN_APPLY_LOOK__();}catch(e){}return 'look';})()");
                }
                catch { }
                await Task.Delay(700);
            }
            if (statsProbe)
            {
                // let a little real listening accumulate so the panel has data
                await Task.Delay(15000);
                try
                {
                    await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var b=document.getElementById('scn-stats-link');if(!b)return 'none';b.click();return 'stats';})()");
                }
                catch { }
                await Task.Delay(1500);
                // render every period once so a broken range shows up as an error
                foreach (var per in new[] { "month", "year", "all", "week" })
                {
                    try
                    {
                        await web.CoreWebView2.ExecuteScriptAsync(
                            "(function(){var b=document.querySelector('[data-stats-period=\"" + per + "\"]');if(b)b.click();return '" + per + "';})()");
                    }
                    catch { }
                    await Task.Delay(400);
                }
                // and the same statistics as a tab inside the settings window
                try
                {
                    await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var s=document.getElementById('scn-stats');if(s)s.classList.remove('m-open');" +
                        "var g=document.getElementById('scn-gear');if(g)g.click();" +
                        "var t=document.querySelector('[data-tab=\"stats\"]');if(t)t.click();return 'tab';})()");
                }
                catch { }
                await Task.Delay(900);
            }
            if (lyricsProbe)
            {
                await Task.Delay(1500);
                try
                {
                    await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var b=document.getElementById('scn-lyrics-btn');if(!b)return 'none';b.click();return 'lyrics';})()");
                }
                catch { }
                string lyr = null;
                for (var i = 0; i < 70; i++)
                {
                    await Task.Delay(500);
                    try
                    {
                        lyr = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                            "(function(){var b=document.getElementById('scn-lyrics-body');return b?b.innerText:'';})()"));
                    }
                    catch { }
                    if (!string.IsNullOrEmpty(lyr) && lyr.Length > 80 &&
                        lyr.IndexOf("Genius", StringComparison.OrdinalIgnoreCase) < 0) break;
                }
                try { File.WriteAllText(Path.Combine(outDir, "lyrics.txt"), lyr ?? "(none)", Encoding.UTF8); } catch { }

                try
                {
                    var syncState = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){var on=document.querySelector('#scn-lyrics-body .scn-lyric.m-on');" +
                        "return JSON.stringify({lines:document.querySelectorAll('#scn-lyrics-body .scn-lyric').length," +
                        "active:on?on.textContent:null});})()"));
                    File.WriteAllText(Path.Combine(outDir, "lyrics-sync.txt"), syncState ?? "null", Encoding.UTF8);
                }
                catch { }
                SaveShot("lyrics-live.png");

                // network check of the LRCLIB path, independent of the track
                try
                {
                    var lr = await FetchLrclibAsync("Alan Walker", "Faded", 213);
                    var lrTxt = lr == null ? "none"
                        : "source=" + lr.Source + " synced=" + (lr.Lrc ?? "").Length + " plain=" + (lr.Text ?? "").Length +
                          "\n" + (lr.Lrc ?? lr.Text ?? "").Substring(0, Math.Min(260, (lr.Lrc ?? lr.Text ?? "").Length));
                    File.WriteAllText(Path.Combine(outDir, "lyrics-lrclib.txt"), lrTxt, Encoding.UTF8);
                }
                catch (Exception lex) { File.WriteAllText(Path.Combine(outDir, "lyrics-lrclib.txt"), "ERR " + lex.Message, Encoding.UTF8); }

                // render a known synced sheet to verify highlighting and scrolling
                if (string.IsNullOrEmpty(lyr) || lyr.Length < 80 || lyr.IndexOf("LRC", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    var lrc = "[ti:Test]\n[00:00.00]First line of the sample\n[00:02.50]Second line lights up\n[00:05.00]Third line moves ahead\n[00:07.50]Fourth line follows\n[00:10.00]Fifth line stays in view\n[00:12.50]Sixth line ends the sheet";
                    var payload = "{\"ok\":true,\"lrc\":" + JsonString(lrc) + ",\"text\":\"\",\"source\":\"lrclib\"}";
                    try { await web.CoreWebView2.ExecuteScriptAsync("window.__SCN_TEST_LYRICS__&&window.__SCN_TEST_LYRICS__(" + payload + ")"); } catch { }
                    await Task.Delay(1400);
                    try
                    {
                        var state = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                            "(function(){var b=document.getElementById('scn-lyrics-body');var on=document.querySelector('#scn-lyrics-body .scn-lyric.m-on');" +
                            "return JSON.stringify({lines:document.querySelectorAll('#scn-lyrics-body .scn-lyric').length," +
                            "active:on?on.textContent:null,text:(b?b.innerText:'').slice(0,240)});})()"));
                        File.WriteAllText(Path.Combine(outDir, "lyrics-sample.txt"), state ?? "null", Encoding.UTF8);
                    }
                    catch { }
                    SaveShot("lyrics-sample.png");
                }
            }
            if (uiProbe)
            {
                var outDirUi = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto");
                // audio tab with the ten-band ladder
                RunPageScript("(function(){var g=document.getElementById('scn-gear');if(g)g.click();" +
                              "var t=document.querySelector('[data-tab=\"audio\"]');if(t)t.click();" +
                              "var w=document.getElementById('scn-settings');if(w)w.scrollTop=0;return 1;})()");
                await Task.Delay(1200);
                SaveShot("ui-audio.png");
                var eq = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){var n=document.querySelectorAll('.scn-eqbands input[data-eq]');var c=window.__SCN_AUDIO_CFG__;" +
                    "return JSON.stringify({sliders:n.length,bands:c&&c.bands?c.bands:null,speed:c?c.speed:null,pitch:c?c.pitch:null});})()"));
                File.WriteAllText(Path.Combine(outDirUi, "ui-audio.txt"), eq ?? "null", Encoding.UTF8);

                // quick search overlay
                RunPageScript("(function(){window.__SCN_SEARCH__&&window.__SCN_SEARCH__();return 1;})()");
                await Task.Delay(700);
                await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){var i=document.getElementById('scn-search-input');if(i){i.value='subtronics';" +
                    "i.dispatchEvent(new Event('input',{bubbles:true}));}return 1;})()");
                await Task.Delay(2600);
                SaveShot("ui-search.png");
                var found = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){var rows=document.querySelectorAll('#scn-search-body [data-url]');" +
                    "var arts=[];var nodes=document.querySelectorAll('#scn-search-body .scn-search__art');" +
                    "for(var i=0;i<nodes.length;i++){arts.push(nodes[i].getAttribute('src'));}" +
                    "return JSON.stringify({rows:rows.length,arts:arts});})()"));
                File.WriteAllText(Path.Combine(outDirUi, "ui-search.txt"), found ?? "null", Encoding.UTF8);
                RunPageScript("(function(){var b=document.querySelector('.scn-search [data-search-close]');if(b)b.click();return 1;})()");
                await Task.Delay(500);

                // dynamic island
                SetIsland(true);
                await Task.Delay(1800);
                SaveShot("ui-island.png");
                await SavePageShotAsync("ui-island-page.png");
                var isl = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){var w=document.getElementById('scn-island');var c=w?w.querySelector('.scn-island__card'):null;" +
                    "var r=w?w.getBoundingClientRect():null;var cr=c?c.getBoundingClientRect():null;" +
                    "return JSON.stringify({on:document.documentElement.classList.contains('scn-island')," +
                    "title:(document.getElementById('scn-island-title')||{}).textContent||''," +
                    "card:cr?{w:cr.width,h:cr.height}:null,rect:r?{w:r.width,h:r.height}:null," +
                    "vw:innerWidth,vh:innerHeight});})()"));
                File.WriteAllText(Path.Combine(outDirUi, "ui-island.txt"), isl ?? "null", Encoding.UTF8);

                // desktop widgets on top of the island
                SetWidgets(true);
                await Task.Delay(4500);
                SaveShotWidgets("ui-widgets.png");
                var wstate = (widgets != null && !widgets.IsDisposed && widgets.Visible) ? "visible" : "hidden";
                File.WriteAllText(Path.Combine(outDirUi, "ui-widgets.txt"), wstate, Encoding.UTF8);
                SetWidgets(false);
                SetIsland(false);
                await Task.Delay(900);
            }
            if (!barPinned)
            {
                // park the pointer over the page so the auto-hidden title strip is really hidden
                try { Cursor.Position = PointToScreen(new Point(ClientSize.Width / 2, ClientSize.Height / 2)); } catch { }
                await Task.Delay(900);
            }
            try { await web.CoreWebView2.ExecuteScriptAsync("window.scrollTo(0,0);"); } catch { }
            await Task.Delay(700);
            await DumpDiagnosticsAsync(outDir);
            Close();
        }

        async Task RunAudioTestAsync(string outDir)
        {
            var log = new StringBuilder();
            try
            {
                await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{var c=window.__SCN_AUDIO_CFG__;if(!c)return 'no-cfg';" +
                    "c.fadeOut=6;c.fadeIn=6;c.xfade=true;window.__SCN_APPLY_AUDIO__();" +
                    "return JSON.stringify({out:c.fadeOut,inn:c.fadeIn,xf:c.xfade});}catch(e){return 'ERR '+e;}})()");

                // pitch/speed must reach the native element and the deck
                var rateState = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{var c=window.__SCN_AUDIO_CFG__;if(!c)return 'no-cfg';" +
                    "c.speed=1.25;c.pitch=4;window.__SCN_APPLY_AUDIO__();" +
                    "var m=window.__SCN_MEDIA__?window.__SCN_MEDIA__():null;" +
                    "c.speed=1;c.pitch=0;window.__SCN_APPLY_AUDIO__();" +
                    "return JSON.stringify({rate:m?m.rate:null,keep:m?m.keep:null});}catch(e){return 'ERR '+e;}})()"));
                log.AppendLine("rate test: " + rateState);

                // make sure the native player is actually running
                await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{if(!window.__SCN_IS_PLAYING__||!window.__SCN_IS_PLAYING__()){var b=document.querySelector('.playControls__play');if(b)b.click();}}catch(e){}return 1;})()");
                await Task.Delay(2500);
                // move near the end so the silent deck starts buffering the
                // current track (it is only loaded in the last ~18 seconds)
                await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{var m=window.__SCN_MEDIA__();if(m&&m.dur)window.__SCN_SEEK_NATIVE__(m.dur-12);}catch(e){}return 1;})()");
                // wait for the outgoing track to be buffered on the deck
                for (int i = 0; i < 40; i++)
                {
                    var st = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){try{return JSON.stringify(window.__SCN_XF__?window.__SCN_XF__():null);}catch(e){return 'null';}})()"));
                    if (st != null && st.Contains("\"ready\":true")) break;
                    await Task.Delay(500);
                }
                var prep = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){return JSON.stringify(window.__SCN_XF__());})()"));
                log.AppendLine("prepared: " + prep);
                var media = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){return JSON.stringify(window.__SCN_MEDIA__());})()"));
                log.AppendLine("native media: " + media);

                // seek just inside the six-second window: the automatic
                // transition must start without any manual "next" click
                await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{var m=window.__SCN_MEDIA__();if(m&&m.dur)window.__SCN_SEEK_NATIVE__(m.dur-5.2);}catch(e){}return 1;})()");
                await Task.Delay(1500);
                var overlap = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{return JSON.stringify(window.__SCN_XF__());}catch(e){return 'null';}} )()"));
                log.AppendLine("swap: " + overlap);

                await Task.Delay(2600);
                var mid = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){return JSON.stringify(window.__SCN_XF__());})()"));
                log.AppendLine("mid: " + mid);

                // wait until the deck is finished and native carries the track
                string handoffEnd = null;
                for (int i = 0; i < 30; i++)
                {
                    await Task.Delay(500);
                    var st = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){return JSON.stringify(window.__SCN_XF__());})()"));
                    if (st != null && st.Contains("\"active\":false")) { handoffEnd = st; break; }
                }
                log.AppendLine("after handoff: " + (handoffEnd ?? "none"));
                await Task.Delay(1500);
                var after = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){var a=window.__SCN_AUDIO__,l=document.querySelector('.playbackSoundBadge__titleLink');" +
                    "return JSON.stringify({xf:window.__SCN_XF__(),link:l?l.getAttribute('href'):''," +
                    "gain:(a&&a.chain)?+ (a.chain.nativeGain||a.chain.master).gain.value.toFixed(3):null});})()"));
                log.AppendLine("after handoff +1.5s: " + after);

                // natural end: let the player reach the end on its own while the
                // deck carries the outgoing track; the next one must come in
                // exactly where it started, not restart from zero
                var ready2 = false;
                await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{var m=window.__SCN_MEDIA__();if(m&&m.dur)window.__SCN_SEEK_NATIVE__(m.dur-12);}catch(e){}return 1;})()");
                for (int i = 0; i < 24; i++)
                {
                    var st2 = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){try{return JSON.stringify(window.__SCN_XF__?window.__SCN_XF__():null);}catch(e){return 'null';}})()"));
                    if (st2 != null && st2.Contains("\"ready\":true")) { ready2 = true; break; }
                    await Task.Delay(500);
                }
                log.AppendLine("natural ready: " + ready2);
                var seek = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{var m=window.__SCN_MEDIA__();if(!m||!m.dur)return 'no-media';" +
                    "return JSON.stringify({at:window.__SCN_SEEK_NATIVE__(m.dur-7),dur:m.dur});}catch(e){return 'err:'+e;}})()"));
                log.AppendLine("natural seek: " + seek);
                string firstIn = null, naturalEnd = null;
                bool sawTransition = false;
                for (int i = 0; i < 40; i++)
                {
                    await Task.Delay(500);
                    var st3 = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                        "(function(){try{return JSON.stringify(window.__SCN_XF__?window.__SCN_XF__():null);}catch(e){return 'null';}})()"));
                    if (!sawTransition && st3 != null &&
                        (st3.Contains("\"active\":true") || st3.Contains("\"phase\":\"swap\"")))
                    {
                        sawTransition = true;
                        firstIn = st3;
                    }
                    if (sawTransition && st3 != null && st3.Contains("\"active\":false")) { naturalEnd = st3; break; }
                }
                log.AppendLine("natural transition: " + (firstIn ?? "none"));
                log.AppendLine("natural end: " + (naturalEnd ?? "none"));
                await Task.Delay(1500);
                var afterNat = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){return JSON.stringify(window.__SCN_XF__());})()"));
                log.AppendLine("natural end +1.5s: " + afterNat);

                var net = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{var a=window.__SCN_NET__||[];return JSON.stringify(a.filter(function(u){return /station|next|related|tracks\\?ids|stream/i.test(u);}).slice(-25));}catch(e){return '[]';}})()"));
                log.AppendLine("net: " + net);

                var ana = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{return JSON.stringify(window.__SCN_ANALYSIS__?window.__SCN_ANALYSIS__():null);}catch(e){return 'ERR '+e;}})()"));
                log.AppendLine("analysis: " + ana);
            }
            catch (Exception ex) { log.AppendLine("ERR " + ex.Message); }
            File.WriteAllText(Path.Combine(outDir, "audiotest.txt"), log.ToString(), Encoding.UTF8);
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
                          " bar=" + bar.Height + " barVis=" + bar.Visible +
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
                    "r.audio=window.__SCN_AUDIO__?(window.__SCN_AUDIO__.ctx?('ctx:'+window.__SCN_AUDIO__.ctx.state):'noctx'):'nohook';" +
                    "r.audioCfg=window.__SCN_AUDIO_CFG__||null;" +
                    "r.audioEq=(window.__SCN_AUDIO__&&window.__SCN_AUDIO__.chain)?{bass:window.__SCN_AUDIO__.chain.low.gain.value,mid:window.__SCN_AUDIO__.chain.mid.gain.value,treble:window.__SCN_AUDIO__.chain.high.gain.value,master:window.__SCN_AUDIO__.chain.master.gain.value}:null;" +
                    "r.playerFull=document.documentElement.classList.contains('scn-player-full');" +
                    "r.scnBtns=document.querySelectorAll('.scn-pbtn').length;" +
                    "r.settings=!!document.getElementById('scn-settings');" +
                    "r.xf=window.__SCN_XF__?window.__SCN_XF__():null;" +
                    "r.nativeMedia=window.__SCN_MEDIA__?window.__SCN_MEDIA__():null;" +
                    "r.playing=window.__SCN_IS_PLAYING__?window.__SCN_IS_PLAYING__():null;" +
                    "r.fadeCfg=window.__SCN_AUDIO_CFG__?{out:window.__SCN_AUDIO_CFG__.fadeOut,inn:window.__SCN_AUDIO_CFG__.fadeIn}:null;" +
                    "r.statsBtn=!!document.getElementById('scn-stats-link');" +
                    "r.statsOpen=!!document.getElementById('scn-stats');" +
                    "r.eqCanvas=(function(){var c=document.getElementById('scn-eq-graph');return c?c.width+'x'+c.height:null;})();" +
                    "r.stats=(function(){try{var s=window.__SCN_STATS__||{};return {days:Object.keys(s.days||{}).length,tracks:Object.keys(s.meta||{}).length,first:s.first||0};}catch(e){return null;}})();" +
                    "r.href=location.href;r.scroll=Math.round(window.scrollY||0);" +
                    "r.queue=(function(){try{var q=document.querySelector('.queue')||document.querySelector('.playbackSoundBadge__queue');if(!q)return null;var its=q.querySelectorAll('.queueItem,.queue__item');var arr=[];for(var i=0;i<its.length&&i<8;i++){arr.push((its[i].className||'').slice(0,40)+' :: '+(its[i].innerText||'').replace(/\\s+/g,' ').slice(0,70));}return {n:its.length,text:(q.innerText||'').replace(/\\s+/g,' ').slice(0,200),items:arr};}catch(e){return 'err';}})();" +
                    "r.session=(function(){try{return localStorage.getItem('scn-session-v1')||'';}catch(e){return '';}})();" +
                    "r.tech=(function(){var a=document.querySelectorAll('audio'),o={n:a.length,hls:typeof window.Hls,sc:typeof window.sc,ms:typeof window.MediaSource,srcs:[]};for(var i=0;i<a.length;i++)o.srcs.push((a[i].currentSrc||a[i].src||'').slice(0,80));try{var h=window.__sc_hydration||[];for(var j=0;j<h.length;j++)if(h[j].hydratable==='apiClient')o.cid=(h[j].data&&h[j].data.id)||'';}catch(e){}return o;})();" +
                    "r.profile=(function(){var u=document.querySelector('.profileHeaderInfo__userName');if(!u)return null;function cs(s){var e=document.querySelector(s);if(!e)return null;var c=getComputedStyle(e);return {bg:c.backgroundColor,img:c.backgroundImage.slice(0,70),color:c.color,radius:c.borderRadius};}return {user:cs('.profileHeaderInfo__userName'),add:cs('.profileHeaderInfo__additional'),content:cs('.profileHeaderInfo__content'),info:cs('.profileHeaderInfo'),hdr:cs('.profileHeader'),bar:cs('.userInfoBar'),tabs:cs('.profileTabs')};})();" +
                    "}catch(e){r.err=String(e);}return JSON.stringify(r);})()";
                var probe = UnescapeJson(await web.CoreWebView2.ExecuteScriptAsync(probeJs));
                File.WriteAllText(Path.Combine(outDir, "probe.json"), probe, Encoding.UTF8);

                var styleJs =
                    "(function(){var out=[];var sels=['.fullHero','.fullHero .backgroundGradient','.backgroundGradient__buffer','.backgroundGradient__imageOverlay','.fullHero__foreground','.soundTitle__title','.playControls__play','.playControls','.playControls__inner','.playControls__bg','.playbackSoundBadge','.playControls__wrapper','.playControls__elements','.playControls__timeline','.playControls__soundBadge','.playbackSoundBadge__titleContextContainer','.playControls__volume','.scn-pbtn','.scn-expand','.scn-gear','#scn-settings','.l-about-main','.commentItem','.commentsList','.commentsList .lazyLoadingList__list','.l-about-right','.commentsList .loading','.commentsList__item','.truncatedAudioInfo','.truncatedAudioInfo__content','.listenDetails__partialInfo','.listenInfo','.commentsList__header','.commentsList__title','.commentsList__actualTitle','.commentsList__sortSelect','.playbackSoundBadge__actions','.playbackSoundBadge__actions .sc-button','.playControls__prev','.playControls__shuffle','.playControls__repeat'];" +
                    "for(var i=0;i<sels.length;i++){var el=document.querySelector(sels[i]);if(!el){out.push(sels[i]+' : NONE');continue;}" +
                    "var c=getComputedStyle(el),b=el.getBoundingClientRect();" +
                    "out.push(sels[i]+' | bg='+c.backgroundColor+' | img='+c.backgroundImage.slice(0,120)+' | filter='+c.filter+' | op='+c.opacity+' | size='+c.fontSize+' | rect='+[Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)].join(',')+' | z='+c.zIndex+' | vis='+c.visibility);}" +
                    "var tw=document.querySelector('.truncatedAudioInfo__wrapper');if(tw){var ca=getComputedStyle(tw,'::after');out.push('trunc-after | img='+ca.backgroundImage.slice(0,140)+' | bg='+ca.backgroundColor+' | h='+ca.height+' | disp='+ca.display);}" +
                    "var h=document.elementFromPoint(Math.round(innerWidth/2),innerHeight-20);out.push('hit@center,'+(innerHeight-20)+' = '+(h?h.tagName+'.'+(h.className&&h.className.baseVal!==undefined?h.className.baseVal:h.className):'none'));" +
                    "var be=[],all=document.body.getElementsByTagName('*');" +
                    "for(var i=0;i<all.length;i++){var er=all[i].getBoundingClientRect();if(er.height<4||er.bottom<innerHeight-40||er.top>innerHeight)continue;" +
                    "var ec=getComputedStyle(all[i]);if(ec.backgroundColor==='rgba(0, 0, 0, 0)'&&ec.backgroundImage==='none')continue;" +
                    "be.push(all[i].tagName+'.'+(all[i].className&&all[i].className.baseVal!==undefined?all[i].className.baseVal:all[i].className)+' | '+ec.backgroundColor+' | '+ec.backgroundImage.slice(0,70)+' | '+[Math.round(er.x),Math.round(er.y),Math.round(er.width),Math.round(er.height)].join(','));}" +
                    "out.push('bottom:'+be.join(' ;; '));" +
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

        void SaveShot(string name)
        {
            try
            {
                var outDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto");
                Directory.CreateDirectory(outDir);
                var r = Bounds;
                using (var bmp = new Bitmap(Math.Max(1, r.Width), Math.Max(1, r.Height)))
                {
                    bool printed = false;
                    try { printed = Native.CaptureWindow(Handle, bmp); } catch { }
                    if (!printed || IsMostlyBlack(bmp))
                    {
                        using (var g = Graphics.FromImage(bmp))
                            g.CopyFromScreen(r.Location, Point.Empty, r.Size);
                    }
                    bmp.Save(Path.Combine(outDir, name), ImageFormat.Png);
                }
            }
            catch { }
        }

        async Task SavePageShotAsync(string name)
        {
            try
            {
                var outDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto");
                var json = await web.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", "{\"format\":\"png\"}");
                var b64 = ExtractJsonField(json, "data");
                if (!string.IsNullOrEmpty(b64)) File.WriteAllBytes(Path.Combine(outDir, name), Convert.FromBase64String(b64));
            }
            catch (Exception ex)
            {
                try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto", "page-shot-error.txt"), ex.Message); } catch { }
            }
        }

        void SaveShotWidgets(string name)
        {
            try
            {
                if (widgets == null || widgets.IsDisposed) return;
                var outDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".auto");
                var r = widgets.Bounds;
                using (var bmp = new Bitmap(Math.Max(1, r.Width), Math.Max(1, r.Height)))
                {
                    // PrintWindow sometimes returns an unpainted white frame for the
                    // borderless widget, so let the form paint itself into the bitmap
                    try { widgets.DrawToBitmap(bmp, new Rectangle(Point.Empty, bmp.Size)); } catch { }
                    if (IsMostlyBlack(bmp) || IsUniform(bmp))
                    {
                        using (var g = Graphics.FromImage(bmp))
                            g.CopyFromScreen(r.Location, Point.Empty, r.Size);
                    }
                    bmp.Save(Path.Combine(outDir, name), ImageFormat.Png);
                }
            }
            catch { }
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

        static bool IsUniform(Bitmap bmp)
        {
            long sum = 0, sum2 = 0;
            int n = 0;
            for (int y = 0; y < bmp.Height; y += 12)
            {
                for (int x = 0; x < bmp.Width; x += 12)
                {
                    var c = bmp.GetPixel(x, y);
                    long v = (c.R + c.G + c.B) / 3L;
                    sum += v;
                    sum2 += v * v;
                    n++;
                }
            }
            if (n == 0) return true;
            double mean = (double)sum / n;
            double var = (double)sum2 / n - mean * mean;
            return var < 6;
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






