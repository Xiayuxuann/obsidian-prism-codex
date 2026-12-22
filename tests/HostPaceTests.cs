// Host cadence checks added 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
internal static class HostPaceTests {
    static int Main() {
        var pace=new HostPace();
        var now=DateTime.UtcNow;
        pace.Touch(now);
        if (pace.Tick(now,true)!=16 || pace.Tick(now,false)!=150) return 1;
        if (pace.Tick(now.AddSeconds(3),true)!=32 || pace.LowMemory(now.AddSeconds(3))) return 2;
        if (!pace.LowMemory(now.AddSeconds(15))) return 3;
        pace.Touch(now.AddSeconds(15));
        if (pace.LowMemory(now.AddSeconds(15)) || pace.Tick(now.AddSeconds(15),true)!=16) return 4;
        var front=new IntPtr(10);
        if (!pace.ScanWhenIdle(now,front)) return 5;
        for (int i=1;i<=5;i++) if (pace.ScanWhenIdle(now.AddMilliseconds(i*900),front)) return 6;
        if (!pace.ScanWhenIdle(now.AddSeconds(5.4),front)) return 7;
        if (!pace.ScanWhenIdle(now.AddSeconds(6.3),new IntPtr(11))) return 8;
        pace.ResetScan();
        if (!pace.ScanWhenIdle(now.AddSeconds(6.4),new IntPtr(11))) return 9;
        return 0;
    }
}
