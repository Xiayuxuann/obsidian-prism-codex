// Independent Codex port, 2026-12-15. GPL-3.0-only.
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
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyCopyright("2026 Xiayuxuann. Based on Obsidian Prism by RMvdesi and contributors. GPL-3.0-only.")]

internal sealed partial class Prism {
    const string Site = "https://prism.localhost/ui/index.html";
    const string Instance = @"Local\ObsidianPrism.Codex";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string State = Path.Combine(Root, "..", "Prism.Data");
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

    static void Status(string text) {
        try { File.WriteAllText(Path.Combine(State, "status.txt"), DateTime.Now.ToString("s") + " " + text); }
        catch (IOException) {}
    }
    [STAThread] static void Main(string[] args) {
        verify = Array.IndexOf(args,"--verify") >= 0;
        if (args.Length == 1 && args[0] == "--stop") {
            EventWaitHandle e;
            if (EventWaitHandle.TryOpenExisting(Instance + ".Stop", out e)) using (e) e.Set();
            return;
        }
        bool first;
        using (var mutex = new Mutex(true, Instance, out first)) {
            if (!first) return;
            Directory.CreateDirectory(State);
            AppDomain.CurrentDomain.UnhandledException += (s, e) => Status(e.ExceptionObject.ToString());
            using (stop = new EventWaitHandle(false, EventResetMode.ManualReset, Instance + ".Stop")) {
                var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
                var prism = new Prism();
                app.Exit += (s,e) => prism.Detach();
                prism.watch.Interval = TimeSpan.FromMilliseconds(900);
                prism.watch.Tick += (s,e) => prism.CheckHost();
                prism.frame.Tick += (s,e) => prism.Update();
                prism.watch.Start();
                Status("Waiting for Codex");
                app.Run();
            }
        }
    }
    async void CheckHost() {
        if (stop.WaitOne(0)) { Application.Current.Shutdown(); return; }
        if (attaching) return;
        if (child != null && !child.IsDisposed && Native.IsWindow(host)) return;
        Detach();
        host = Native.FindCodex();
        if (host == IntPtr.Zero) return;
        attaching = true;
        try { await Attach(); }
        catch (Exception ex) { Status(ex.ToString()); Detach(); watch.Interval = TimeSpan.FromSeconds(5); }
        finally { attaching = false; }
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
        core.ProcessFailed += (s,e) => Dispatcher.CurrentDispatcher.BeginInvoke((Action)Detach);
        composer = new Composer(host);
        core.Navigate(Site);
        frame.Interval = TimeSpan.FromMilliseconds(130);
        frame.Start();
        Status("Loading child " + child.Handle + " in Codex " + host);
    }
    async void VerifySurface() {
        // Inspect only the local Prism renderer. No host pixels or text are read.
        for (int i=0; i<6; i++) {
            await Task.Delay(1900);
            if (!ready || child == null || child.IsDisposed) return;
            var data = await web.CoreWebView2.ExecuteScriptAsync(
                "({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,active,hidden:document.hidden,icon:trigger.getBoundingClientRect().toJSON(),actors:pets.querySelectorAll('.ag-v2-mascot-actor').length,roster:stage?.getLayoutSnapshot().mascot,field:field?.mode,glow:glow?.mode,open})");
            if (!ready || child == null || child.IsDisposed) return;
            var bmp = new System.Windows.Media.Imaging.RenderTargetBitmap((int)web.ActualWidth,(int)web.ActualHeight,96,96,PixelFormats.Pbgra32);
            bmp.Render(web);
            var line = new byte[bmp.PixelWidth*4*32];
            bmp.CopyPixels(new Int32Rect(0,0,bmp.PixelWidth,32),line,bmp.PixelWidth*4,0);
            int n = 0;
            for(int j=3; j<line.Length; j+=4) if (line[j]>90) n++;
            Status("Ready child=" + child.Handle + " parent=" + Native.GetParent(child.Handle) + " editor=" + editorWidth + " zones=" + zones.Length + " iconPixels=" + n + " native=" + width + "x" + height + " visible=" + web.IsVisible + " " + data);
        }
    }
    void Detach() {
        frame.Stop();
        ResetInput();
        if (composer != null) composer.Dispose();
        if (web != null) web.Dispose();
        if (child != null && !child.IsDisposed) child.Dispose();
        composer=null; web=null; child=null; host=IntPtr.Zero;
    }
}
