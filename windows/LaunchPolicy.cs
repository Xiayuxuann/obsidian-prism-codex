// Optional shortcut-only startup, 2026-12-15 by Xiayuxuann. GPL-3.0-only.
using System.IO;

internal sealed class LaunchPolicy {
    readonly string marker;
    internal LaunchPolicy(string state) { marker=Path.Combine(state,"shortcut-only"); }
    internal bool ShortcutOnly { get { return File.Exists(marker); } }
    internal bool ShouldStart(bool shortcut) { return shortcut || !ShortcutOnly; }
    internal void SetShortcutOnly(bool enabled) {
        // A separate marker survives updates and never grants embedded launch consent.
        if (enabled==ShortcutOnly) return;
        if (!enabled) { File.Delete(marker); return; }
        Directory.CreateDirectory(Path.GetDirectoryName(marker));
        using (File.Open(marker,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {}
    }
}
