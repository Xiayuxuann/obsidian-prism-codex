// Windows render recovery tests modified 2026-12-17 by Xiayuxuann. GPL-3.0-only.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Threading;

static class RecoveryTests {
    [STAThread] static int Main(string[] args) {
        var name = Environment.GetEnvironmentVariable("PRISM_TEST_MUTEX");
        bool recovering = args[0] == "--recover";
        bool handoff = args[0] == "--handoff";
        using (var mutex = new Mutex(false, name))
        using (var stop = new EventWaitHandle(args[0] == "stop",EventResetMode.ManualReset,name+".Stop")) {
            if (!RenderRecovery.Enter(mutex, recovering || handoff)) return 2;
            var recovery = new RenderRecovery(recovering, stop, line => File.AppendAllText("events", line.Split(':')[0]+"\n"));
            if (handoff) {
                if (!stop.WaitOne(0)) File.AppendAllText("handoff", "fresh\n");
                return 0;
            }
            if (args[0]=="switch") {
                if (!recovery.TryHandoff() || recovery.TryHandoff()) return 4;
                Thread.Sleep(150);
                if (File.Exists("handoff")) return 5;
                mutex.ReleaseMutex();
                return 0;
            }
            if (args[0]=="stop" && recovery.TryHandoff()) return 6;
            var dispatcher = Dispatcher.CurrentDispatcher;
            dispatcher.UnhandledException += (s,e) => recovery.OnError(e.Exception);
            recovery.OnError(new COMException("Other", unchecked((int)0x80004005)));
            if (args[0] == "other") return 0;
            dispatcher.BeginInvoke((Action)(() => {
                throw new COMException("Simulated WPF failure", unchecked((int)0x88980406));
            }));
            Dispatcher.Run();
            return 3;
        }
    }
}
