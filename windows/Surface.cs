// Local-only surface events for the Codex port, 2026-12-15. GPL-3.0-only.
using System;
using System.Windows;
using Microsoft.Web.WebView2.Core;

internal sealed partial class Prism {
    int[][] zones = new int[0][];
    bool ready, active, interactive, dragging, registered, surfaceFocused;
    int width, height, previousX, previousY;
    Rect editor = Rect.Empty, thread = Rect.Empty;
    int originX, originY;
    bool shown, home;
    double scale;
    DateTime probe;
    IntPtr locationHook;
    Native.LocationHandler onLocation;
    bool positioning;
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
            }
        } finally { positioning = false; }
    }
    void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if (e.Source != Site || child == null || child.IsDisposed) return;
        var msg = e.TryGetWebMessageAsString();
        if (msg == "ready") {
            ready = true;
            Status("Ready child=" + child.Handle + " parent=" + Native.GetParent(child.Handle));
            Send(new { type = "active", value = active });
            Bounds();
            if (verify) VerifySurface();
        } else if (msg.StartsWith("zones:") && msg.Length < 2048) {
            var rects = json.Deserialize<int[][]>(msg.Substring(6));
            if (rects != null && Array.TrueForAll(rects, b => b != null && b.Length == 4)) zones = rects;
        } else if (msg == "drag" || msg == "release") dragging = active && msg == "drag";
        else if (msg=="usage") ReadAccount(null);
        else if (msg.StartsWith("model:") && msg.Length<512) ReadAccount(msg.Substring(6));
        else if (msg.StartsWith("settings:")) OpenSettings(msg.Substring(9),null);
        else if (msg.StartsWith("theme:")) OpenSettings("appearance",msg.Substring(6));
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
        if (ready && web != null && web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(json.Serialize(data));
    }
    object Box(Rect rect) {
        rect.Intersect(new Rect(0, 0, width, height));
        if (rect.IsEmpty) return null;
        return new {x=rect.X/scale, y=rect.Y/scale, w=rect.Width/scale, h=rect.Height/scale};
    }
    void Bounds() { Send(new {type="layout", composer=Box(editor), thread=Box(thread), home}); }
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
        if (resized) Bounds();
        probe = DateTime.MinValue;
    }
    void HitTest(bool enabled) {
        if (interactive == enabled) return;
        interactive = enabled;
        int style = Native.GetWindowLong(child.Handle, -20);
        Native.SetWindowLong(child.Handle, -20, enabled ? style & ~0x20 : style | 0x20);
    }
    void Update() {
        if (child == null || child.IsDisposed || !Native.IsWindow(host)) { Detach(); return; }
        bool visible = Native.IsWindowVisible(host) && !Native.IsIconic(host);
        var front = Native.GetForegroundWindow();
        bool focused = visible && (front == host || front == child.Handle);
        if (!applying && ((surfaceFocused && front != child.Handle) || (active && !focused))) Send(new {type="outside"});
        surfaceFocused = front == child.Handle;
        if (shown != visible) {
            shown = visible;
            Native.ShowWindow(child.Handle, shown ? 4 : 0);
        }
        if (focused != active) {
            active = focused;
            probe = DateTime.MinValue;
            if (active) registered = Native.RegisterHotKey(child.Handle, 1, 0x4005, 0x50);
            else {
                if (registered) Native.UnregisterHotKey(child.Handle, 1);
                registered = dragging = false;
                HitTest(false);
            }
            frame.Interval = TimeSpan.FromMilliseconds(active ? 16 : 150);
            Send(new {type="active", value=active});
        }
        if (!visible) return;
        SyncPosition();
        if (!ready) return;
        if ((active && composer.Changed) || DateTime.UtcNow >= probe) {
            probe = DateTime.UtcNow.AddMilliseconds(!active ? 950 : thread.IsEmpty ? 180 : 96);
            composer.Measure((input,pane,isHome) => {
                if (editor == input && pane == thread && home == isHome) return;
                editor = input; thread = pane; home = isHome;
                Bounds();
            });
        }
        if (!active) return;
        if (composer.TakeTyping()) Send(new { type="typing" });
        // WPF mouse coordinates can stay stale while WS_EX_TRANSPARENT is set.
        Native.Point p;
        if (!Native.GetCursorPos(out p) || !Native.ScreenToClient(child.Handle, ref p)) { HitTest(false); return; }
        int px = (int)Math.Floor(p.X/scale), py = (int)Math.Floor(p.Y/scale);
        bool inside = p.X >= 0 && p.Y >= 0 && p.X < width && p.Y < height;
        if (!dragging && !web.IsMouseCaptureWithin)
            HitTest(inside && Array.Exists(zones, z => px >= z[0] && py >= z[1] && px < z[2] && py < z[3]));
        if (inside && (previousX != px || previousY != py)) Send(new { type="pointer", x=px, y=py });
        previousX = px; previousY = py;
    }
    void ResetInput() {
        if (locationHook != IntPtr.Zero) Native.UnhookWinEvent(locationHook);
        locationHook = IntPtr.Zero; onLocation = null;
        if (registered && child != null && !child.IsDisposed) Native.UnregisterHotKey(child.Handle, 1);
        ready = registered = dragging = active = interactive = shown = surfaceFocused = home = false;
        editor = thread = Rect.Empty;
        zones = new int[0][];
    }
}
