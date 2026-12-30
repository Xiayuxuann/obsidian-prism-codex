// Embedded-only Codex port modified 2026-12-30 by Xiayuxuann. GPL-3.0-only.
using System;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Threading;

[assembly: AssemblyTitle("Obsidian Prism for Codex")]
[assembly: AssemblyProduct("Prism for Codex - Community Port")]
[assembly: AssemblyVersion("0.1.10.0")]
[assembly: AssemblyCopyright("2026 Xiayuxuann. Based on Obsidian Prism by RMvdesi and contributors. GPL-3.0-only.")]

internal sealed partial class Prism {
    const string Instance = @"Local\ObsidianPrism.Codex";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string State = Path.Combine(Root, "..", "Prism.Data");
    static readonly string Downloads = Path.Combine(State, "Updates");
    static readonly string Preferences = Path.Combine(State,"overlay-preferences.json");
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly DispatcherTimer watch = new DispatcherTimer();
    IntPtr host;
    bool attaching;
    static EventWaitHandle stop;
    static EventWaitHandle launch;
    Embedded embedded;
    Embedded Renderer { get { return embedded; } }
    uint launchId;
    DateTime launched;

    static void Status(string text) {
        try { File.WriteAllText(Path.Combine(State, "status.txt"), DateTime.Now.ToString("s") + " " + text); }
        catch (IOException) {}
        catch (UnauthorizedAccessException) {}
    }
    [STAThread] static void Main(string[] args) {
        if (args.Length == 1 && args[0] == "--stop") {
            EventWaitHandle e;
            if (EventWaitHandle.TryOpenExisting(Instance + ".Stop", out e)) using (e) e.Set();
            return;
        }
        // Legacy sign-in entries invoke the binary without an explicit launch request.
        if (args.Length!=1 || args[0]!="--launch") return;
        using (var mutex = new Mutex(false, Instance))
        using (launch = new EventWaitHandle(false, EventResetMode.AutoReset, Instance + ".Launch"))
        using (stop = new EventWaitHandle(false, EventResetMode.ManualReset, Instance + ".Stop")) {
            launch.Set();
            try { if (!mutex.WaitOne(0)) return; } catch (AbandonedMutexException) {}
            try {
                if (stop.WaitOne(0)) return;
                Directory.CreateDirectory(State);
                if (Directory.Exists(Downloads)) {
                    var started=DateTime.UtcNow;
                    Task.Delay(12000).ContinueWith(t=>PrismRelease.Clean(Downloads,started));
                }
                var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
                var prism = new Prism();
                app.Exit += (s,e) => {
                    prism.watch.Stop();
                    prism.ready=false;
                    if (prism.embedded!=null) prism.embedded.Dispose();
                    Status("Stopped");
                };
                prism.watch.Interval = TimeSpan.FromMilliseconds(250);
                prism.watch.Tick += (s,e) => prism.CheckHost();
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
    async Task LaunchEmbedded() {
        if (launchId!=0) return;
        var consent=Path.Combine(State,"embedded-consent-v1");
        var current=Native.FindCodex();
        if (current!=IntPtr.Zero) {
            uint pid;
            Native.GetWindowThreadProcessId(current,out pid);
            if (File.Exists(consent) && await Task.Run(()=>Embedded.CanRetry(pid)) && Native.FindCodex()==current) {
                launched=DateTime.UtcNow;launchId=pid;
                return;
            }
            MessageBox.Show(Localized("Codex 已在运行。请先完全退出，再打开 ChatGPT(Prism)。当前窗口不会被关闭。",
                "Codex is running. Quit it completely before opening ChatGPT(Prism). Your current window will stay open."),"ChatGPT(Prism)");
            return;
        }
        if (!File.Exists(consent)) {
            if (MessageBox.Show(Localized("内嵌模式会在本次 Codex 运行期间打开本机调试端口。其他本机程序也可能通过它读取或控制窗口。仅在受信任的电脑上使用。继续并记住选择？",
                "Embedded mode opens a local debugging port for the lifetime of Codex. Other local programs could read or control the window. Only use this on a trusted PC. Continue and remember this choice?"),
                "ChatGPT(Prism)",MessageBoxButton.OKCancel,MessageBoxImage.Warning,MessageBoxResult.Cancel)!=MessageBoxResult.OK) return;
            try {File.WriteAllText(consent,"1");} catch (IOException) {} catch (UnauthorizedAccessException) {}
        }
        if (Native.FindCodex()!=IntPtr.Zero) return;
        launched=DateTime.UtcNow;
        try {launchId=Embedded.Launch();}
        catch (Exception) {
            launchId=0;
            MessageBox.Show(Localized("无法启动内嵌模式，请用原快捷方式打开 Codex。","Embedded launch failed. Open Codex from its original shortcut."),"ChatGPT(Prism)");
        }
    }
    async void CheckHost() {
        if (attaching || stop.WaitOne(0)) return;
        attaching=true;
        try {
            bool requested=launch.WaitOne(0);
            if (embedded!=null) {
                if (!Native.IsWindow(host) || !embedded.Connected) { stop.Set();return; }
                if (requested) Native.SetForegroundWindow(host);
                active=Native.GetForegroundWindow()==host && !Native.IsIconic(host);
                ReadStats();
                return;
            }
            if (requested) await LaunchEmbedded();
            if (stop.WaitOne(0)) return;
            if (launchId==0) { stop.Set();return; }
            if (DateTime.UtcNow-launched>=TimeSpan.FromMinutes(2)) throw new TimeoutException();
            host=Native.FindCodex(launchId);
            if (host==IntPtr.Zero || !Native.IsWindowVisible(host) || Native.IsIconic(host)) return;
            var renderer=embedded=new Embedded();
            string initial="{}";
            try {
                if (File.Exists(Preferences) && new FileInfo(Preferences).Length<=4096) initial=File.ReadAllText(Preferences);
            } catch (IOException) {} catch (UnauthorizedAccessException) {}
            await renderer.Connect(launchId,Root,initial);
            if (stop.WaitOne(0)) return;
            ready=true;active=Native.GetForegroundWindow()==host;
            watch.Interval=TimeSpan.FromMilliseconds(900);
            Status("Embedded parent="+host);
            renderer.Listen(EmbeddedMessage);
        } catch (Exception ex) {
            if (stop.WaitOne(0)) return;
            Status("Embedded launch failed: "+ex.GetType().Name);
            if (embedded!=null) {embedded.Dispose();embedded=null;}
            MessageBox.Show(Localized("内嵌连接未成功。请重试 ChatGPT(Prism)。若仍无法连接，请完全退出 Codex 后重新打开。",
                "Could not connect. Retry ChatGPT(Prism). If that fails, fully quit Codex before trying again."),"ChatGPT(Prism)");
            stop.Set();
        } finally {attaching=false;}
    }
}
