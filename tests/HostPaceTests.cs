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
        return 0;
    }
}
