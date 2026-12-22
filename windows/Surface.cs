// Codex surface adapter modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using Microsoft.Web.WebView2.Core;

internal sealed partial class Prism {
    int[][] zones = new int[0][];
    bool ready, active, interactive, dragging, registered, surfaceFocused;
    int width, height, previousX, previousY;
    Rect editor = Rect.Empty, thread = Rect.Empty, composerBox = Rect.Empty, footer = Rect.Empty;
    int originX, originY;
    bool shown, home, mouseDown;
    double scale;
    DateTime probe, moveUntil, resizeUntil, trackingUntil;
    DateTime releaseAt, lowerMemoryAt;
    readonly HostPace pace=new HostPace();
    bool lowMemory;
    int geometry, measuredGeometry;
    IntPtr locationHook;
    Native.LocationHandler onLocation;
    bool positioning;
    PrismRelease available;
    string updateStatus="idle";
    int updatePercent;
    bool updateBusy;
    CancellationTokenSource download;
    void ReportUpdate(string status,int percent=0) {
        updateStatus=status;
        updatePercent=percent;
        Send(new { type="update", status, percent, tag=available==null ? null : available.Tag });
    }
    async void RunUpdate(bool install) {
        if (updateBusy || (install && available==null)) return;
        updateBusy=true;
        var release=available;
        available=null;
        try {
            if (!install) {
                ReportUpdate("checking");
                var version=typeof(Prism).Assembly.GetName().Version;
                available=await Task.Run(()=>PrismRelease.Check(version));
                ReportUpdate(available==null ? "current" : "available");
            } else {
                var operation=download=new CancellationTokenSource();
                ReportUpdate("downloading");
                IProgress<int> progress=new Progress<int>(p=>{
                    if (download==operation && updateStatus=="downloading") ReportUpdate("downloading",p);
                });
                // Serialize the last cancellation check with the Dock command handler.
                await Task.Run(()=>release.Install(Downloads,progress.Report,operation.Token,()=>{
                    frame.Dispatcher.Invoke((Action)(()=>{
                        operation.Token.ThrowIfCancellationRequested();
                        ReportUpdate("installing",100);
                    }));
                }));
                ReportUpdate("idle");
            }
        } catch (Exception ex) {
            var network=ex as WebException;
            using (var response=network==null ? null : network.Response as HttpWebResponse) {
                int code=response==null ? 0 : (int)response.StatusCode;
                if (download!=null && download.IsCancellationRequested) {
                    available=release;
                    ReportUpdate("available");
                } else if (ex is InvalidDataException) ReportUpdate("invalid");
                else if (code==403 || code==429) ReportUpdate("limited");
                else ReportUpdate(!install || network!=null || ex is OperationCanceledException ? "network" : "failed");
            }
        } finally {
            if (download!=null) download.Dispose();
            download=null;
            updateBusy=false;
        }
    }
    void OpenProject(string command) {
        string url=PrismRelease.Project;
        if (command=="update:notes") {
            if (available==null) return;
            url=available.Notes;
        } else if (command=="update:releases") url+="/releases/latest";
        try {
            using (Process.Start(new ProcessStartInfo(url) { UseShellExecute=true })) {}
        } catch (Exception) { Send(new {type="linkFailed"}); }
    }
    void FollowHost() {
        uint pid;
        uint uiThread = Native.GetWindowThreadProcessId(host, out pid);
        if (uiThread == 0 || pid == 0) return;
        onLocation = (hook,kind,target,id,item,threadId,time) => {
            if (target == host && id == 0 && item == 0 && shown && !positioning && !Native.IsIconic(host)) SyncPosition();
        };
        // EVENT_OBJECT_LOCATIONCHANGE, out-of-context, only the Codex window's UI thread.
        locationHook = Native.SetWinEventHook(0x800B,0x800B,IntPtr.Zero,onLocation,pid,uiThread,0);
    }
    void SyncPosition() {
        Native.Rect rect;
        var position = new Native.Point();
        if (positioning || !Native.ClientToScreen(host,ref position) || !Native.GetClientRect(host, out rect)) return;
        positioning = true;
        try {
            if (rect.Right != width || rect.Bottom != height || Native.GetDpiForWindow(host) != scale*96) Size(rect);
            else if (position.X != originX || position.Y != originY) {
                // Pure moves never need a WebView resize or an accessibility tree walk.
                originX = position.X; originY = position.Y;
                Native.SetWindowPos(child.Handle,IntPtr.Zero,originX,originY,0,0,0x15);
                var now=DateTime.UtcNow;
                pace.Touch(now);
                moveUntil=now.AddMilliseconds(20);
                probe=moveUntil;
            }
        } finally { positioning = false; }
    }
    void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if (e.Source != Site || child == null || child.IsDisposed) return;
        var msg = e.TryGetWebMessageAsString();
        if (msg == "ready") {
            ready = true;
            Status("Ready child=" + child.Handle + " parent=" + Native.GetParent(child.Handle)+(fallback?" overlay fallback":""));
            if (fallback) {Send(new {type="overlayFallback"});fallback=false;}
            Send(new { type = "active", value = active, hidden=!shown });
            if (updateStatus!="idle") ReportUpdate(updateStatus,updatePercent);
            Bounds();
            Update();
            if (verify) VerifySurface();
        } else if (msg.StartsWith("zones:") && msg.Length < 2048) {
            var rects = json.Deserialize<int[][]>(msg.Substring(6));
            if (rects != null && Array.TrueForAll(rects, b => b != null && b.Length == 4)) zones = rects;
        } else if (msg == "drag" || msg == "release") {
            dragging = active && msg == "drag";
            pace.Touch(DateTime.UtcNow);
        }
        else if (msg.StartsWith("prefs:") && msg.Length<=4096) {
            try { File.WriteAllText(Preferences,msg.Substring(6)); } catch (IOException) {} catch (UnauthorizedAccessException) {}
        } else ReceiveCommand(msg);
    }
    sealed class EmbeddedView {
        public int revision { get; set; }
        public string id { get; set; }
        public string title { get; set; }
        public bool home { get; set; }
        public bool visible { get; set; }
    }
    void EmbeddedMessage(string msg) {
        active=Native.GetForegroundWindow()==host && !Native.IsIconic(host);
        if (msg.StartsWith("view:")) {
            var view=json.Deserialize<EmbeddedView>(msg.Substring(5));
            if (view==null || view.revision<=embeddedRevision) return;
            embeddedRevision=view.revision;embeddedVisible=view.visible;home=view.home;
            conversationTitle=view.title;conversationId=view.id;
            ResetStats();ReadStats();
        } else if (msg=="ready") {
            ReportStartup(false);
            if (updateStatus!="idle") ReportUpdate(updateStatus,updatePercent);
        } else if (msg=="startup:shortcut" || msg=="startup:auto") {
            if (!active) { ReportStartup(true); return; }
            try {
                Policy.SetShortcutOnly(msg=="startup:shortcut");
                ReportStartup(false);
            } catch (IOException) { ReportStartup(true); }
              catch (UnauthorizedAccessException) { ReportStartup(true); }
        } else ReceiveCommand(msg);
    }
    void ReportStartup(bool failed) {
        Send(new { type="startup",shortcutOnly=Policy.ShortcutOnly,failed });
    }
    void ReceiveCommand(string msg) {
        if (msg=="usage") { nextStats=DateTime.MinValue; ReadAccount(null); }
        else if (msg=="stats:on" || msg=="stats:off" || msg=="stats:home" || msg=="stats:thread") {
            overviewEnabled=msg=="stats:on" || msg=="stats:home";
            meterEnabled=msg=="stats:on" || msg=="stats:thread";
            if (!overviewEnabled && !meterEnabled) local=null;
            ResetStats(); if (embedded==null) Bounds();
        }
        else if (msg.StartsWith("model:") && msg.Length<512) ReadAccount(msg.Substring(6));
        else if (msg.StartsWith("settings:")) OpenSettings(msg.Substring(9),null);
        else if (msg.StartsWith("theme:")) SaveTheme(msg.Substring(6));
        else if (msg.StartsWith("syncAppearance:")) OpenSettings("appearance",msg.Substring(15));
        else if (msg=="checkLanguage" || msg=="refreshLanguage") CheckLanguage(msg=="refreshLanguage");
        else if (msg=="language:zh-CN" || msg=="language:en") OpenSettings("general",null,msg.Substring(9));
        else if (msg=="update:check" || msg=="update:install") {
            if (active) RunUpdate(msg=="update:install");
            else ReportUpdate(updateStatus,updatePercent);
        }
        else if (msg=="update:dismiss" && !updateBusy) { available=null; updateStatus="idle"; }
        else if (msg=="update:cancel" && updateStatus=="downloading" && download!=null) {
            ReportUpdate("cancelling",updatePercent);
            download.Cancel();
        }
        else if (active && (msg=="github" || msg=="update:notes" || msg=="update:releases")) OpenProject(msg);
        else if (msg == "stop") stop.Set();
        else if (msg.StartsWith("error:")) Status(msg.Substring(0,Math.Min(360,msg.Length)));
    }
    IntPtr Message(IntPtr hwnd, int msg, IntPtr wp, IntPtr lp, ref bool handled) {
        if (msg == 0x312 && wp.ToInt32() == 1 && active) {
            Send(new { type="toggle" });
            handled = true;
        }
        return IntPtr.Zero;
    }
    void Send(object data) {
        if (ready && embedded!=null) {embedded.Post(json.Serialize(data));return;}
        if (ready && web != null && web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(json.Serialize(data));
    }
    object Box(Rect rect) {
        rect.Intersect(new Rect(0, 0, width, height));
        if (rect.IsEmpty) return null;
        return new {x=rect.X/scale, y=rect.Y/scale, w=rect.Width/scale, h=rect.Height/scale};
    }
    void Bounds() {
        if (scale<=0 || (!thread.IsEmpty && measuredGeometry!=geometry)) return;
        Send(new {type="layout", viewport=new {w=width/scale,h=height/scale}, composer=Box(editor), box=Box(composerBox), footer=Box(footer), thread=Box(thread), home,revision=epoch});
    }
    void Size(Native.Rect r) {
        var dpi = Math.Max(1, Native.GetDpiForWindow(host) / 96.0);
        bool resized = scale != dpi || width != r.Right || height != r.Bottom;
        scale = dpi;
        width = r.Right; height = r.Bottom;
        if (width <= 0 || height <= 0) return;
        web.Width = width / scale; web.Height = height / scale;
        var origin = new Native.Point();
        Native.ClientToScreen(host,ref origin);
        originX=origin.X; originY=origin.Y;
        Native.SetWindowPos(child.Handle, IntPtr.Zero, originX, originY, width, height, 0x14);
        if (resized) {
            ++geometry;
            // The renderer follows its viewport during the drag. Query the controls once it settles.
            moveUntil=DateTime.MinValue;
            var now=DateTime.UtcNow;
            pace.Touch(now);
            resizeUntil=now.AddMilliseconds(20);
            trackingUntil=now.AddMilliseconds(320);
        }
        probe = DateTime.MinValue;
    }
    void HitTest(bool enabled) {
        if (interactive == enabled) return;
        interactive = enabled;
        int style = Native.GetWindowLong(child.Handle, -20);
        Native.SetWindowLong(child.Handle, -20, enabled ? style & ~0x20 : style | 0x20);
    }
    void SetMemoryTarget(bool low) {
        if (lowMemory==low) return;
        lowMemory=low;
        try {
            web.CoreWebView2.MemoryUsageTargetLevel=low ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal;
        } catch (NotImplementedException) { /* Older WebView2 runtime. */ }
    }
    void Update() {
        if (child == null || child.IsDisposed || !Native.IsWindow(host)) { Detach(); return; }
        bool visible = Native.IsWindowVisible(host) && !Native.IsIconic(host);
        var front = Native.GetForegroundWindow();
        bool focused = visible && (front == host || front == child.Handle);
        var now=DateTime.UtcNow;
        if (!applying && ((surfaceFocused && front != child.Handle) || (active && !focused))) Send(new {type="outside"});
        surfaceFocused = front == child.Handle;
        bool visibilityChanged=shown!=visible;
        if (visibilityChanged) {
            shown = visible;
            releaseAt=now.AddSeconds(45);
            web.Visibility=shown ? Visibility.Visible : Visibility.Hidden;
            Native.ShowWindow(child.Handle, shown ? 4 : 0);
        }
        if (focused != active) {
            active = focused;
            probe = DateTime.MinValue;
            if (active) {
                pace.Touch(now);
                registered = Native.RegisterHotKey(child.Handle, 1, 0x4005, 0x50);
            }
            else {
                lowerMemoryAt=now.AddSeconds(4);
                if (registered) Native.UnregisterHotKey(child.Handle, 1);
                registered = dragging = mouseDown = false;
                HitTest(false);
            }
            Send(new {type="active", value=active, hidden=!visible});
        } else if (visibilityChanged) Send(new {type="active", value=active, hidden=!visible});
        bool typed=active && ready && composer.TakeTyping();
        if (typed || dragging || mouseDown) pace.Touch(now);
        var interval=pace.Tick(now,active);
        if (frame.Interval.TotalMilliseconds!=interval) frame.Interval=TimeSpan.FromMilliseconds(interval);
        if (ready && (active || !visible || now>=lowerMemoryAt)) SetMemoryTarget(!active || pace.LowMemory(now));
        if (typed) Send(new {type="typing"});
        if (!visible) {
            if (!attaching && !applying && !accountBusy && now>=releaseAt) ReleaseHiddenView();
            return;
        }
        SyncPosition();
        if (!ready || !active) return;
        if (now>=moveUntil && now>=resizeUntil && (composer.Changed || now >= probe)) {
            // UIA notifications bypass the slower fallback poll when the pane is at rest.
            var requestedGeometry=geometry;
            probe = now.AddMilliseconds(now<trackingUntil ? 48 : thread.IsEmpty ? 500 : interval==32 ? 1200 : 650);
            composer.Measure((input,pane,box,slot,isHome,label) => {
                if (geometry!=requestedGeometry) { probe=DateTime.MinValue; return; }
                if (measuredGeometry==geometry && editor == input && pane == thread && box == composerBox && footer==slot && home == isHome && conversationTitle==label) return;
                measuredGeometry=geometry;
                trackingUntil=DateTime.UtcNow.AddMilliseconds(420);
                if (home!=isHome || pane.IsEmpty!=thread.IsEmpty || conversationTitle!=label) ResetStats();
                editor = input; thread = pane; home = isHome; composerBox=box; footer=slot; conversationTitle=label;
                Bounds();
                ReadStats();
            });
        }
        if (now<moveUntil || now<resizeUntil) return;
        ReadStats();
        // WPF mouse coordinates can stay stale while WS_EX_TRANSPARENT is set.
        Native.Point p;
        if (!Native.GetCursorPos(out p) || !Native.ScreenToClient(child.Handle, ref p)) { HitTest(false); return; }
        int px = (int)Math.Floor(p.X/scale), py = (int)Math.Floor(p.Y/scale);
        bool inside = p.X >= 0 && p.Y >= 0 && p.X < width && p.Y < height;
        if (!dragging && !web.IsMouseCaptureWithin) {
            bool hit=false;
            if (inside) foreach (var z in zones) {
                if (px>=z[0] && py>=z[1] && px<z[2] && py<z[3]) { hit=true; break; }
            }
            HitTest(hit);
        }
        // Only sample the left mouse button while the pointer is over foreground Codex.
        bool down=inside && Native.GetAsyncKeyState(1)<0;
        bool pressed=down && !mouseDown;
        mouseDown=down;
        if (pressed || (inside && (previousX!=px || previousY!=py) && down)) {
            trackingUntil=now.AddMilliseconds(420);
            if (pressed) probe=DateTime.MinValue;
        }
        if (inside && (pressed || previousX!=px || previousY!=py)) {
            pace.Touch(now);
            if (interval!=16) frame.Interval=TimeSpan.FromMilliseconds(16);
            Send(new { type="pointer", x=px, y=py, burst=pressed && !interactive });
        }
        previousX = px; previousY = py;
    }
    void ResetInput() {
        if (locationHook != IntPtr.Zero) Native.UnhookWinEvent(locationHook);
        locationHook = IntPtr.Zero; onLocation = null;
        if (registered && child != null && !child.IsDisposed) Native.UnregisterHotKey(child.Handle, 1);
        ready = registered = dragging = active = interactive = shown = surfaceFocused = home = mouseDown = false;
        editor = thread = composerBox = footer = Rect.Empty;
        trackingUntil=resizeUntil=moveUntil=probe=DateTime.MinValue;
        lowMemory=false; lowerMemoryAt=DateTime.UtcNow.AddSeconds(4);
        local=null; overviewEnabled=meterEnabled=embeddedVisible=false; conversationTitle=conversationId=null;embeddedRevision=0;
        ResetStats();
        zones = new int[0][];
    }
}
