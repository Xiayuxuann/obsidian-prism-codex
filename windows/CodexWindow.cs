// Windows adapter for the independent Codex port, 2026-12-15. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Automation;

internal static class Native {
    [StructLayout(LayoutKind.Sequential)] internal struct Point { public int X,Y; }
    [StructLayout(LayoutKind.Sequential)] internal struct Rect { public int Left,Top,Right,Bottom; }
    [DllImport("user32")] internal static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] internal static extern IntPtr GetParent(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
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

// The only host UI data used here are the composer's bounds and change events.
// UI Automation runs on the pool so a busy renderer cannot block input.
internal sealed class Composer : IDisposable {
    readonly IntPtr host;
    AutomationElement editor;
    volatile bool disposed;
    int busy, typed;
    public Composer(IntPtr host) { this.host = host; }
    public bool TakeTyping() { return Interlocked.Exchange(ref typed, 0) != 0; }
    void Edited(object sender, AutomationEventArgs args) { Interlocked.Exchange(ref typed, 1); }
    void Detach() {
        if (editor == null) return;
        try { Automation.RemoveAutomationEventHandler(TextPattern.TextChangedEvent, editor, Edited); }
        catch (Exception) { /* The page may already be gone. */ }
        editor = null;
    }
    public async void Measure(Action<int,int,int> update) {
        if (disposed || Interlocked.Exchange(ref busy, 1) != 0) return;
        try {
            var bounds = await Task.Run(() => {
                try {
                    if (editor == null) {
                        var root = AutomationElement.FromHandle(host);
                        var fields = root.FindAll(TreeScope.Descendants,
                            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit));
                        foreach (AutomationElement field in fields) {
                            var classes = " " + field.Current.ClassName + " ";
                            if (classes.Contains(" ProseMirror ") && !field.Current.IsOffscreen) {
                                editor = field;
                                break;
                            }
                        }
                        if (editor == null) return System.Windows.Rect.Empty;
                        try { Automation.AddAutomationEventHandler(TextPattern.TextChangedEvent, editor, TreeScope.Element, Edited); }
                        catch (InvalidOperationException) {}
                    }
                    var b = editor.Current.BoundingRectangle;
                    if (b.IsEmpty || b.Width < 100) Detach();
                    return b;
                } catch (Exception) { Detach(); return System.Windows.Rect.Empty; }
            });
            if (disposed) { await Task.Run((Action)Detach); return; }
            if (bounds.IsEmpty) { update(0, 0, 0); return; }
            var p = new Native.Point { X = (int)bounds.Left, Y = (int)bounds.Top };
            Native.ScreenToClient(host, ref p);
            update(p.X, p.Y, (int)bounds.Width);
        } finally { Interlocked.Exchange(ref busy, 0); }
    }
    public void Dispose() {
        disposed = true;
        if (Interlocked.Exchange(ref busy, 1) == 0) Task.Run((Action)Detach);
    }
}
