// Codex host adapter modified 2026-12-22 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
internal static class Native {
    [DllImport("user32")] internal static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] internal static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32")] internal static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32")] internal static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool IsIconic(IntPtr hwnd);
    public static IntPtr FindCodex(uint expected=0) {
        foreach (var name in new [] { "ChatGPT", "Codex" }) {
            var processes=Process.GetProcessesByName(name);
            try {
                foreach (var p in processes) try {
                    if (expected!=0 && p.Id!=expected) continue;
                    var hwnd = p.MainWindowHandle;
                    if (hwnd == IntPtr.Zero) continue;
                    var file = p.MainModule.FileName;
                    var dir = Path.GetDirectoryName(file);
                    if (dir.IndexOf(@"\WindowsApps\OpenAI.Codex_", StringComparison.OrdinalIgnoreCase) >= 0 &&
                        dir.EndsWith(@"\app", StringComparison.OrdinalIgnoreCase) &&
                        File.Exists(Path.Combine(dir, "resources", "codex.exe"))) return hwnd;
                } catch (InvalidOperationException) {} catch (System.ComponentModel.Win32Exception) {}
            } finally { foreach (var p in processes) p.Dispose(); }
        }
        return IntPtr.Zero;
    }
}
