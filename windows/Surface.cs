// Local-only surface events for the Codex port, 2026-12-15. GPL-3.0-only.
using System;
using System.Windows.Input;
using Microsoft.Web.WebView2.Core;

internal sealed partial class Prism {
    int[][] zones = new int[0][];
    bool ready, active, interactive, dragging, registered;
    int width, height, previousX, previousY, left, top, editorWidth;
    int originX, originY;
    bool shown;
    double scale;
    DateTime probe;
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
        } else if (msg == "drag" || msg == "release") dragging = msg == "drag";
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
    void Bounds() { Send(new {type="composer", x=left/scale, y=top/scale, w=editorWidth/scale}); }
    void Size(Native.Rect r) {
        scale = Math.Max(1, Native.GetDpiForWindow(host) / 96.0);
        width = r.Right; height = r.Bottom;
        if (width <= 0 || height <= 0) return;
        web.Width = width / scale; web.Height = height / scale;
        var origin = new Native.Point();
        Native.ClientToScreen(host,ref origin);
        originX=origin.X; originY=origin.Y;
        Native.SetWindowPos(child.Handle, IntPtr.Zero, originX, originY, width, height, 0x14);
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
        if (shown != visible) {
            shown = visible;
            Native.ShowWindow(child.Handle, shown ? 4 : 0);
        }
        if (focused != active) {
            active = focused;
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
        Native.Rect rect;
        var position = new Native.Point();
        Native.ClientToScreen(host,ref position);
        if (Native.GetClientRect(host, out rect) && (position.X!=originX || position.Y!=originY || rect.Right != width || rect.Bottom != height || Native.GetDpiForWindow(host) != scale*96)) Size(rect);
        if (!ready) return;
        if (DateTime.UtcNow >= probe) {
            probe = DateTime.UtcNow.AddMilliseconds(active ? 640 : 2400);
            composer.Measure((x,y,w) => {
                if (x == left && y == top && w == editorWidth) return;
                left = x; top = y; editorWidth = w;
                Bounds();
            });
        }
        if (!active) return;
        if (composer.TakeTyping()) Send(new { type="typing" });
        var p = Mouse.GetPosition(web);
        int px = (int)p.X, py = (int)p.Y;
        bool inside = p.X >= 0 && p.Y >= 0 && p.X < web.Width && p.Y < web.Height;
        if (!dragging) HitTest(inside && Array.Exists(zones, z => px >= z[0] && py >= z[1] && px < z[2] && py < z[3]));
        if (inside && (previousX != px || previousY != py)) Send(new { type="pointer", x=px, y=py });
        previousX = px; previousY = py;
    }
    void ResetInput() {
        if (registered && child != null && !child.IsDisposed) Native.UnregisterHotKey(child.Handle, 1);
        ready = registered = dragging = active = interactive = shown = false;
        left = top = editorWidth = 0;
        zones = new int[0][];
    }
}
