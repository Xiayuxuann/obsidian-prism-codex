// Independent Codex port modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

[assembly: AssemblyTitle("Obsidian Prism for Codex")]
[assembly: AssemblyProduct("Prism for Codex - Community Port")]
[assembly: AssemblyVersion("0.1.8.0")]
[assembly: AssemblyCopyright("2026 Xiayuxuann. Based on Obsidian Prism by RMvdesi and contributors. GPL-3.0-only.")]

internal sealed partial class Prism {
    const string Site = "https://prism.localhost/ui/index.html";
    const string Instance = @"Local\ObsidianPrism.Codex";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string State = Path.Combine(Root, "..", "Prism.Data");
    static readonly LaunchPolicy Policy = new LaunchPolicy(State);
    static readonly string Downloads = Path.Combine(State, "Updates");
    static readonly string Preferences = Path.Combine(State,"overlay-preferences.json");
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly DispatcherTimer watch = new DispatcherTimer();
    readonly DispatcherTimer frame = new DispatcherTimer(DispatcherPriority.Input);
    HwndSource child;
    WebView2CompositionControl web;
    Composer composer;
    IntPtr host;
    bool attaching;
    static bool verify;
    static EventWaitHandle stop;
    static EventWaitHandle launch;
    Embedded embedded;
    object Renderer { get { return (object)embedded ?? web; } }
    uint launchId;
    DateTime launched;
    DateTime retryAfter;
    bool fallback, usedOverlay, handingOff;
    static RenderRecovery recovery;

    static void Status(string text) {
        try { File.WriteAllText(Path.Combine(State, "status.txt"), DateTime.Now.ToString("s") + " " + text); }
        catch (IOException) {}
        catch (UnauthorizedAccessException) {}
    }
    [STAThread] static void Main(string[] args) {
        verify = Array.IndexOf(args,"--verify") >= 0;
        if (args.Length == 1 && args[0] == "--stop") {
            EventWaitHandle e;
            if (EventWaitHandle.TryOpenExisting(Instance + ".Stop", out e)) using (e) e.Set();
            return;
        }
        bool recovering = args.Length == 1 && args[0] == "--recover";
        bool handoff = args.Length == 1 && args[0] == "--handoff";
        bool shortcut = args.Length == 1 && args[0] == "--launch";
        // Shortcut-only installs do not keep a dispatcher or window scanner at sign-in.
        if (!Policy.ShouldStart(shortcut || handoff)) return;
        using (var mutex = new Mutex(false, Instance))
        using (launch = new EventWaitHandle(false, EventResetMode.AutoReset, Instance + ".Launch"))
        using (stop = new EventWaitHandle(false, EventResetMode.ManualReset, Instance + ".Stop")) {
            if (shortcut) launch.Set();
            if (!RenderRecovery.Enter(mutex, recovering || handoff)) return;
            try {
                if (stop.WaitOne(recovering ? 500 : 0)) return;
                if (handoff) launch.Set();
                Directory.CreateDirectory(State);
                if (Directory.Exists(Downloads)) {
                    var started=DateTime.UtcNow;
                    Task.Delay(12000).ContinueWith(t=>PrismRelease.Clean(Downloads,started));
                }
                recovery = new RenderRecovery(recovering, stop, Status);
                AppDomain.CurrentDomain.UnhandledException += (s,e) => {
                    recovery.OnError(e.ExceptionObject as Exception);
                    Status(e.ExceptionObject.ToString());
                };
                var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
                app.DispatcherUnhandledException += (s,e) => recovery.OnError(e.Exception);
                var prism = new Prism();
                if (Array.IndexOf(args,"--restored")>=0) prism.updateStatus="restored";
                app.Exit += (s,e) => { if (!prism.handingOff) stop.Set(); prism.Detach(); };
                prism.watch.Interval = TimeSpan.FromMilliseconds(900);
                prism.watch.Tick += (s,e) => prism.CheckHost();
                prism.frame.Tick += (s,e) => prism.Update();
                prism.watch.Start();
                Status("Waiting for Codex");
                app.Startup += (s,e) => prism.CheckHost();
                var shutdown=ThreadPool.RegisterWaitForSingleObject(stop,(s,timedOut)=>
                    app.Dispatcher.BeginInvoke((Action)app.Shutdown),null,Timeout.Infinite,true);
                try { app.Run(); }
                finally { shutdown.Unregister(null); }
            } finally { mutex.ReleaseMutex(); }
        }
    }
    static string Localized(string zh,string en) {
        return System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="zh" ? zh:en;
    }
    bool FreshHelper() {
        // Disposing a WebView does not unload its native graphics stack. Only recycle
        // after an explicit shortcut request, never during an update or a settings write.
        if (!usedOverlay || updateBusy || accountBusy || applying || !recovery.TryHandoff()) return false;
        handingOff=true;
        watch.Stop();
        Application.Current.Shutdown();
        return true;
    }
    async Task LaunchEmbedded() {
        if (launchId!=0 && (DateTime.UtcNow-launched).TotalSeconds<30) return;
        var consent=Path.Combine(State,"embedded-consent-v1");
        var current=Native.FindCodex();
        if (current!=IntPtr.Zero) {
            if (embedded!=null && embedded.Connected) { Native.SetForegroundWindow(host);return; }
            uint pid;
            Native.GetWindowThreadProcessId(current,out pid);
            if (File.Exists(consent) && await Task.Run(()=>Embedded.CanRetry(pid)) && Native.FindCodex()==current) {
                if (FreshHelper()) return;
                if (child!=null) Detach();
                launched=DateTime.UtcNow;launchId=pid;
                return;
            }
            MessageBox.Show(Localized("Codex 已在运行。请先完全退出，再打开 Codex (Prism)。当前窗口不会被关闭。",
                "Codex is running. Quit it completely before opening Codex (Prism). Your current window will stay open."),"Codex (Prism)");
            return;
        }
        if (FreshHelper()) return;
        if (!File.Exists(consent)) {
            if (MessageBox.Show(Localized("内嵌模式会在本次 Codex 运行期间打开本机调试端口。其他本机程序也可能通过它读取或控制窗口。仅在受信任的电脑上使用。继续并记住选择？",
                "Embedded mode opens a local debugging port for the lifetime of Codex. Other local programs could read or control the window. Only use this on a trusted PC. Continue and remember this choice?"),
                "Codex (Prism)",MessageBoxButton.OKCancel,MessageBoxImage.Warning,MessageBoxResult.Cancel)!=MessageBoxResult.OK) return;
            try {File.WriteAllText(consent,"1");} catch (IOException) {} catch (UnauthorizedAccessException) {}
        }
        if (Native.FindCodex()!=IntPtr.Zero) return;
        launched=DateTime.UtcNow;
        try {launchId=Embedded.Launch();}
        catch (Exception) {
            launchId=0;
            MessageBox.Show(Localized("无法启动内嵌模式，请用原快捷方式打开 Codex。","Embedded launch failed. Open Codex from its original shortcut."),"Codex (Prism)");
        }
    }
    async void CheckHost() {
        if (attaching || handingOff) return;
        if (launch.WaitOne(0)) {
            attaching=true;
            try {await LaunchEmbedded();} finally {attaching=false;}
            if (handingOff || stop.WaitOne(0)) return;
            if (launchId==0 && embedded==null && Policy.ShortcutOnly) { stop.Set(); return; }
        }
        if (embedded!=null) {
            if (Native.IsWindow(host) && embedded.Connected) {
                active=Native.GetForegroundWindow()==host && !Native.IsIconic(host);
                ReadStats();
                return;
            }
            fallback=Native.IsWindow(host);
            if (fallback) retryAfter=DateTime.UtcNow.AddMilliseconds(Embedded.LeaseMs);
            Detach();
            if (launchId==0 && Policy.ShortcutOnly) { stop.Set(); return; }
        }
        if (launchId!=0 && DateTime.UtcNow-launched>=TimeSpan.FromMinutes(2)) {
            launchId=0;
            if (Policy.ShortcutOnly) { stop.Set(); return; }
        }
        if (DateTime.UtcNow<retryAfter) return;
        if (child != null && !child.IsDisposed && Native.IsWindow(host)) return;
        if (child != null) Detach();
        if (host!=IntPtr.Zero && Native.IsWindow(host) && (!Native.IsWindowVisible(host) || Native.IsIconic(host))) return;
        if (host==IntPtr.Zero && launchId==0 && !pace.ScanWhenIdle(DateTime.UtcNow,Native.GetForegroundWindow())) return;
        var previous=host;
        host=Native.FindCodex();
        if (host==IntPtr.Zero) {
            if (previous!=IntPtr.Zero) Status("Waiting for Codex");
            watch.Interval=TimeSpan.FromMilliseconds(900);
            return;
        }
        pace.ResetScan();
        if (!Native.IsWindowVisible(host) || Native.IsIconic(host)) { Status("Sleeping while Codex is hidden"); return; }
        attaching = true;
        try {
            if (launchId!=0) {
                uint pid;
                Native.GetWindowThreadProcessId(host,out pid);
                var target=launchId;
                launchId=0;
                if (pid==target && DateTime.UtcNow-launched<TimeSpan.FromMinutes(2)) {
                    var renderer=embedded=new Embedded();
                    try {
                        string initial=File.Exists(Preferences) && new FileInfo(Preferences).Length<=4096 ? File.ReadAllText(Preferences) : "{}";
                        await renderer.Connect(pid,Root,initial);
                        if (renderer!=embedded) return;
                        ready=true;active=Native.GetForegroundWindow()==host;
                        watch.Interval=TimeSpan.FromMilliseconds(900);
                        Status("Embedded parent="+host);
                        renderer.Listen(msg=>{if(embedded==renderer) EmbeddedMessage(msg);});
                        return;
                    } catch (Exception) {
                        renderer.Dispose();embedded=null;
                        if (renderer.MountStarted && !Policy.ShortcutOnly) {
                            // Let an unacknowledged mount expire before drawing a second interface.
                            fallback=true;retryAfter=DateTime.UtcNow.AddMilliseconds(Embedded.LeaseMs);
                            Status("Waiting for renderer cleanup");
                            return;
                        }
                    }
                }
                fallback=true;
            }
            if (Policy.ShortcutOnly) {
                MessageBox.Show(Localized("内嵌连接未成功。请重试 Codex (Prism)，或在安装器中恢复兼容模式。",
                    "Embedded connection failed. Retry Codex (Prism) or enable the overlay in setup."),"Codex (Prism)");
                stop.Set();
                return;
            }
            await Attach(); watch.Interval = TimeSpan.FromMilliseconds(900);
        }
        catch (Exception ex) { recovery.OnError(ex); Status(ex.ToString()); Detach(); watch.Interval = TimeSpan.FromSeconds(5); }
        finally { attaching = false; }
    }
    void ReleaseHiddenView() {
        // Remember just the owner so checking for restore doesn't enumerate processes.
        var owner=host;
        Detach();
        host=owner;
        Status("Sleeping while Codex is hidden");
        watch.Interval=TimeSpan.FromMilliseconds(180);
    }
    async Task Attach() {
        usedOverlay=true;
        // An owned surface stays over Chromium's DirectComposition content, without
        // making Prism topmost over other apps or adding an Alt-Tab entry.
        Native.Rect r;
        Native.GetClientRect(host, out r);
        child = new HwndSource(new HwndSourceParameters("Prism.Codex") {
            ParentWindow = host, WindowStyle = unchecked((int)0x80000000), ExtendedWindowStyle = 0xA0,
            Width = Math.Max(1,r.Right), Height = Math.Max(1,r.Bottom),
            PositionX = 0, PositionY = 0, UsesPerPixelTransparency = true,
            HwndSourceHook = Message
        });
        if (Native.GetParent(child.Handle) != host) throw new InvalidOperationException("Codex ownership failed");
        child.CompositionTarget.BackgroundColor = Colors.Transparent;
        Native.ShowWindow(child.Handle, 4);
        shown = true;
        web = new WebView2CompositionControl { DefaultBackgroundColor = System.Drawing.Color.Transparent, AllowExternalDrop = false };
        child.RootVisual = web;
        Size(r);
        var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(State, "WebView"));
        await web.EnsureCoreWebView2Async(environment);
        var core = web.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsSwipeNavigationEnabled = false;
        core.SetVirtualHostNameToFolderMapping("prism.localhost", Root, CoreWebView2HostResourceAccessKind.Deny);
        core.NewWindowRequested += (s,e) => { e.Handled = true; };
        core.NavigationStarting += (s,e) => { e.Cancel = e.Uri != Site; };
        core.PermissionRequested += (s,e) => { e.State = CoreWebView2PermissionState.Deny; };
        core.WebMessageReceived += Receive;
        var surface=web;
        core.ProcessFailed += (s,e) => Dispatcher.CurrentDispatcher.BeginInvoke((Action)(()=>{if (web==surface) Detach();}));
        composer = new Composer(host);
        lowerMemoryAt=DateTime.UtcNow.AddSeconds(4);
        FollowHost();
        frame.Interval = TimeSpan.FromMilliseconds(150);
        if (!Native.IsWindow(host)) throw new InvalidOperationException("Codex closed during startup");
        Update();
        core.Navigate(Site);
        frame.Start();
        Status("Loading child " + child.Handle + " in Codex " + host);
    }
    async void VerifySurface() {
        // Inspect only the local Prism renderer. No host pixels or text are read.
        var surface = web;
        for (int i=0; i<300; i++) {
            await Task.Delay(250);
            if (!ready || web != surface) return;
            string data;
            try {
                data = await surface.CoreWebView2.ExecuteScriptAsync(
                    "({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,active,icon:trigger.getBoundingClientRect().toJSON(),pane,composer:editor,box:composerBox,"+
                    "footer,lightRect:light.getBoundingClientRect().toJSON(),petRect:pets.getBoundingClientRect().toJSON(),meterRect:meter.getBoundingClientRect().toJSON(),actors:[...pets.querySelectorAll('.ag-v2-mascot-actor')].map(a=>({...a.getBoundingClientRect().toJSON(),moving:a.dataset.dragging==='1'})),"+
                    "field:field?.mode,glow:glow?.mode,open,tab,quota:usage?.limits?.length,models:usage?.models?.length,account:usage?.status,"+
                    "language:app.lang,nativeLanguage:languageResult,studio:!studio.hidden,meter:!meter.hidden,readings:!!stats,context:contextFill()!=null,popup:!telemetry.hidden,revision,"+
                    "heat:studio.hidden?0:studio.querySelectorAll('.daily-cell:not(:disabled)').length,vial:contextVial?.engine?.getDebugState()?.rendererMode,statsEnabled,theme:prefs.theme,"+
                    "wavePixels:$('waves').width*$('waves').height,asleep:app.dataset.agCsWinBlur,animating:!!frame,winter:prefs.winter,video:!!$('wall').querySelector('video')})");
            } catch (InvalidOperationException) { return; }
            if (!ready || web != surface) return;
            Status("Ready child=" + child.Handle + " parent=" + Native.GetParent(child.Handle) + " zones=" + zones.Length + " interactive=" + interactive + " dragging=" + dragging + " " + data);
        }
    }
    void Detach() {
        frame.Stop();
        if (embedded!=null) {embedded.Dispose();embedded=null;}
        if (ready) Status("Waiting for Codex");
        ResetInput();
        if (composer != null) composer.Dispose();
        if (web != null) web.Dispose();
        if (child != null && !child.IsDisposed) child.Dispose();
        composer=null; web=null; child=null; account=null; host=IntPtr.Zero;
    }
}
