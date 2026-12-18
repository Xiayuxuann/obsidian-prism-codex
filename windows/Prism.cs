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
[assembly: AssemblyVersion("0.1.6.0")]
[assembly: AssemblyCopyright("2026 Xiayuxuann. Based on Obsidian Prism by RMvdesi and contributors. GPL-3.0-only.")]

internal sealed partial class Prism {
    const string Site = "https://prism.localhost/ui/index.html";
    const string Instance = @"Local\ObsidianPrism.Codex";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string State = Path.Combine(Root, "..", "Prism.Data");
    static readonly string Downloads = Path.Combine(State, "Updates");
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
        using (var mutex = new Mutex(false, Instance))
        using (stop = new EventWaitHandle(false, EventResetMode.ManualReset, Instance + ".Stop")) {
            if (!RenderRecovery.Enter(mutex, recovering)) return;
            try {
                if (recovering && stop.WaitOne(500)) return;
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
                app.Exit += (s,e) => { stop.Set(); prism.Detach(); };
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
    async void CheckHost() {
        if (attaching) return;
        if (child != null && !child.IsDisposed && Native.IsWindow(host)) return;
        if (child != null) Detach();
        if (host!=IntPtr.Zero && Native.IsWindow(host) && (!Native.IsWindowVisible(host) || Native.IsIconic(host))) return;
        var previous=host;
        host=Native.FindCodex();
        if (host==IntPtr.Zero) {
            if (previous!=IntPtr.Zero) Status("Waiting for Codex");
            watch.Interval=TimeSpan.FromMilliseconds(900);
            return;
        }
        if (!Native.IsWindowVisible(host) || Native.IsIconic(host)) { Status("Sleeping while Codex is hidden"); return; }
        attaching = true;
        try { await Attach(); watch.Interval = TimeSpan.FromMilliseconds(900); }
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
                    "wavePixels:$('waves').width*$('waves').height,asleep:app.dataset.agCsWinBlur,animating:!!frame,winter:prefs.winter,video:!!$('wall').querySelector('video')})");
            } catch (InvalidOperationException) { return; }
            if (!ready || web != surface) return;
            Status("Ready child=" + child.Handle + " parent=" + Native.GetParent(child.Handle) + " zones=" + zones.Length + " interactive=" + interactive + " dragging=" + dragging + " " + data);
        }
    }
    void Detach() {
        frame.Stop();
        if (ready) Status("Waiting for Codex");
        ResetInput();
        if (composer != null) composer.Dispose();
        if (web != null) web.Dispose();
        if (child != null && !child.IsDisposed) child.Dispose();
        composer=null; web=null; child=null; account=null; host=IntPtr.Zero;
    }
}
