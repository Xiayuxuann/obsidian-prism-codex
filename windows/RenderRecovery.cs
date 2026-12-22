// Codex render recovery modified 2026-12-17 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

internal sealed class RenderRecovery {
    const int RenderThreadFailure = unchecked((int)0x88980406);
    readonly Stopwatch sinceRecovery;
    readonly EventWaitHandle stop;
    readonly Action<string> status;
    int restarting;

    public RenderRecovery(bool recovering, EventWaitHandle stop, Action<string> status) {
        this.stop = stop;
        this.status = status;
        if (recovering) sinceRecovery = Stopwatch.StartNew();
    }

    public static bool Enter(Mutex instance, bool replacement) {
        // The replacement may arrive before the previous helper releases its mutex.
        try { return instance.WaitOne(replacement ? 8000 : 0); }
        catch (AbandonedMutexException) { return true; }
    }

    static void StartReplacement(string argument) {
        var start = new ProcessStartInfo(Assembly.GetExecutingAssembly().Location, argument) {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = AppDomain.CurrentDomain.BaseDirectory
        };
        using (Process.Start(start)) {}
    }

    public bool TryHandoff() {
        if (stop.WaitOne(0) || Interlocked.Exchange(ref restarting,1)!=0) return false;
        try { StartReplacement("--handoff"); return true; }
        catch (System.ComponentModel.Win32Exception) {
            Interlocked.Exchange(ref restarting,0);
            return false;
        }
    }

    public void OnError(Exception error) {
        var failure = error == null ? null : error.GetBaseException() as COMException;
        if (failure == null || failure.ErrorCode != RenderThreadFailure) return;
        if (Interlocked.Exchange(ref restarting, 1) != 0) return;

        // A failed WPF composition channel cannot safely be reused on this dispatcher.
        try {
            if (stop.WaitOne(0)) return;
            if (sinceRecovery != null && sinceRecovery.Elapsed < TimeSpan.FromMinutes(1)) {
                status("Render recovery stopped after repeated failure: " + failure);
                return;
            }
            status("Restarting Prism after render failure: " + failure);
            StartReplacement("--recover");
        } catch (System.ComponentModel.Win32Exception ex) { status("Prism restart failed: " + ex.Message); }
        finally { Environment.Exit(1); }
    }
}
