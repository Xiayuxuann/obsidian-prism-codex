// Scope checks for the optional launcher, 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
class EmbeddedTests {
    static void Main() {
        uint self=(uint)Process.GetCurrentProcess().Id;
        var local=new TcpListener(IPAddress.Loopback,0);
        var other=new TcpListener(IPAddress.Loopback,0);
        try {
            local.Start();
            int port=((IPEndPoint)local.LocalEndpoint).Port;
            if (Embedded.LoopbackPort(self)!=port) throw new Exception("A missing DevToolsActivePort file must not block a single local listener");
            if (Embedded.LoopbackPort(0)!=0) throw new Exception("No process");
            if (Embedded.IsStoreApp(self)) throw new Exception("Unpackaged test process");
            other.Start();
            if (Embedded.LoopbackPort(self)!=0) throw new Exception("Ambiguous listeners");
        } finally {local.Stop();other.Stop();}
        const string exe=@"C:\Program Files\Codex\ChatGPT.exe";
        string command="\""+exe+"\" --remote-debugging-port=0 --remote-debugging-address=127.0.0.1 ";
        if (!Embedded.PrismLaunch(exe,command)) throw new Exception("Expected Prism launch");
        foreach (var cmd in new[]{null,exe,command.Replace("127.0.0.1","0.0.0.0"),command+"--other",command.Replace("port=0","port=9222")})
            if (Embedded.PrismLaunch(exe,cmd)) throw new Exception("Unexpected launch arguments");
        const string endpoint="ws://127.0.0.1:50123/devtools/page/AA000000BB000000CC000000DD000000";
        if (!Embedded.Allowed("page","app://-/index.html",endpoint,50123)) throw new Exception("Main page missing");
        foreach (var url in new[]{"https://example.org","app://-/detached-window.html","app://-/apps/index.html","app://other/index.html","app://-@example.org/index.html"})
            if (Embedded.Allowed("page",url,endpoint,50123)) throw new Exception("Bad page");
        if (Embedded.Allowed("iframe","app://-/index.html",endpoint,50123)) throw new Exception("Subframe");
        foreach (var ws in new[]{endpoint.Replace("50123","50124"),endpoint.Replace("127.0.0.1","localhost"),endpoint+"?x",endpoint.Replace("page","browser")})
            if (Embedded.Allowed("page","app://-/index.html",ws,50123)) throw new Exception("Wrong endpoint");
    }
}
