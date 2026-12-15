// Windows adapter for the independent Codex port, 2026-12-15. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Automation;
using Rect = System.Windows.Rect;

internal static class Native {
    [StructLayout(LayoutKind.Sequential)] internal struct Point { public int X,Y; }
    [StructLayout(LayoutKind.Sequential)] internal struct Rect { public int Left,Top,Right,Bottom; }
    [DllImport("user32")] internal static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] internal static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32")] internal static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    internal delegate void LocationHandler(IntPtr hook, uint kind, IntPtr hwnd, int id, int child, uint thread, uint time);
    [DllImport("user32")] internal static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module, LocationHandler callback, uint pid, uint thread, uint flags);
    [DllImport("user32")] internal static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32")] internal static extern IntPtr GetParent(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
    [DllImport("user32")] internal static extern bool GetCursorPos(out Point point);
    [DllImport("user32")] internal static extern bool ShowWindow(IntPtr hwnd, int command);
    [DllImport("user32")] internal static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool GetClientRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32")] internal static extern bool ScreenToClient(IntPtr hwnd, ref Point point);
    [DllImport("user32")] internal static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32")] internal static extern int GetWindowLong(IntPtr hwnd, int key);
    [DllImport("user32")] internal static extern int SetWindowLong(IntPtr hwnd, int key, int value);
    [DllImport("user32")] internal static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, int flags);
    [DllImport("user32")] internal static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint vk);
    [DllImport("user32")] internal static extern bool UnregisterHotKey(IntPtr hwnd, int id);

    public static IntPtr FindCodex() {
        foreach (var name in new [] { "ChatGPT", "Codex" }) {
            foreach (var p in Process.GetProcessesByName(name)) using (p) {
                try {
                    var hwnd = p.MainWindowHandle;
                    if (hwnd == IntPtr.Zero) continue;
                    var file = p.MainModule.FileName;
                    var dir = Path.GetDirectoryName(file);
                    if (dir.IndexOf(@"\WindowsApps\OpenAI.Codex_", StringComparison.OrdinalIgnoreCase) >= 0 &&
                        dir.EndsWith(@"\app", StringComparison.OrdinalIgnoreCase) &&
                        File.Exists(Path.Combine(dir, "resources", "codex.exe"))) return hwnd;
                } catch (InvalidOperationException) {} catch (System.ComponentModel.Win32Exception) {}
            }
        }
        return IntPtr.Zero;
    }
}

// Match the visible editor to its own transcript, never a sidebar or another pane.
// UI Automation runs off the input thread and never requests the editor's value.
internal sealed class Composer : IDisposable {
    readonly IntPtr host;
    AutomationElement editor, thread;
    bool home;
    volatile bool disposed;
    int busy, typed, dirty = 1;
    public Composer(IntPtr host) { this.host = host; }
    public bool TakeTyping() { return Interlocked.Exchange(ref typed, 0) != 0; }
    public bool Changed { get { return Volatile.Read(ref dirty) != 0; } }
    void ChangedBounds(object sender, AutomationPropertyChangedEventArgs args) { Interlocked.Exchange(ref dirty, 1); }
    void Watch(AutomationElement element, bool add) {
        if (element == null) return;
        try {
            if (add) Automation.AddAutomationPropertyChangedEventHandler(element, TreeScope.Element, ChangedBounds,
                AutomationElement.BoundingRectangleProperty, AutomationElement.IsOffscreenProperty);
            else Automation.RemoveAutomationPropertyChangedEventHandler(element, ChangedBounds);
        } catch (Exception) { /* Some Chromium builds expose only polling. */ }
    }
    void Edited(object sender, AutomationEventArgs args) { Interlocked.Exchange(ref typed, 1); }
    void Detach() {
        Watch(editor, false); Watch(thread, false);
        thread = null;
        home = false;
        if (editor == null) return;
        try { Automation.RemoveAutomationEventHandler(TextPattern.TextChangedEvent, editor, Edited); }
        catch (Exception) { /* The page may already be gone. */ }
        editor = null;
    }
    static bool HasClass(AutomationElement el, string token) {
        return (" " + el.Current.ClassName + " ").Contains(" " + token + " ");
    }
    void FindThread() {
        var root = AutomationElement.FromHandle(host);
        var fields = root.FindAll(TreeScope.Descendants,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit));
        foreach (AutomationElement field in fields) {
            if (!HasClass(field, "ProseMirror") || field.Current.IsOffscreen) continue;
            var node = field;
            for (int depth = 0; depth < 32; depth++) {
                node = TreeWalker.RawViewWalker.GetParent(node);
                if (node == null || node.Current.NativeWindowHandle == host.ToInt64()) break;
                bool isHome = HasClass(node, "group/home-composer-layout");
                if (!isHome && !HasClass(node, "group/thread-scroll-layout")) continue;
                editor = field;
                thread = node;
                home = isHome;
                if (home) {
                    var parent = TreeWalker.RawViewWalker.GetParent(node);
                    if (parent != null && HasClass(parent, "[container-name:home-main-content]")) thread = parent;
                }
                try { Automation.AddAutomationEventHandler(TextPattern.TextChangedEvent, editor, TreeScope.Element, Edited); }
                catch (InvalidOperationException) {}
                Watch(editor, true); Watch(thread, true);
                return;
            }
        }
    }
    public async void Measure(Action<Rect,Rect,bool> update) {
        if (disposed || Interlocked.Exchange(ref busy, 1) != 0) return;
        Interlocked.Exchange(ref dirty, 0);
        try {
            Rect input = Rect.Empty, pane = Rect.Empty;
            await Task.Run(() => {
                // On navigation Chromium destroys the old editor. Resolve its replacement immediately.
                for (int attempt = 0; attempt < 2; attempt++) try {
                    if (editor == null) FindThread();
                    if (editor == null) return;
                    var b = editor.Current.BoundingRectangle;
                    var t = thread.Current.BoundingRectangle;
                    var origin = new Native.Point();
                    if (b.IsEmpty || b.Width < 100 || t.IsEmpty || t.Height < 80 || !t.IntersectsWith(b) ||
                        editor.Current.IsOffscreen || thread.Current.IsOffscreen || !Native.ClientToScreen(host, ref origin)) {
                        Detach();
                        continue;
                    }
                    input = Rect.Offset(b, -origin.X, -origin.Y);
                    pane = Rect.Offset(t, -origin.X, -origin.Y);
                    return;
                } catch (Exception) { Detach(); }
            });
            if (disposed) { await Task.Run((Action)Detach); return; }
            update(input, pane, home);
        } finally { Interlocked.Exchange(ref busy, 0); }
    }
    public void Dispose() {
        disposed = true;
        if (Interlocked.Exchange(ref busy, 1) == 0) Task.Run((Action)Detach);
    }
}
