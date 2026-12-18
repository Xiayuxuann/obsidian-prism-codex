// Scope checks for the optional launcher, 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
class EmbeddedTests {
    static void Main() {
        const string endpoint="ws://127.0.0.1:50123/devtools/page/AA000000BB000000CC000000DD000000";
        if (!Embedded.Allowed("page","app://-/index.html",endpoint,50123)) throw new Exception("Main page missing");
        foreach (var url in new[]{"https://example.org","app://-/detached-window.html","app://-/apps/index.html","app://other/index.html","app://-@example.org/index.html"})
            if (Embedded.Allowed("page",url,endpoint,50123)) throw new Exception("Bad page");
        if (Embedded.Allowed("iframe","app://-/index.html",endpoint,50123)) throw new Exception("Subframe");
        foreach (var ws in new[]{endpoint.Replace("50123","50124"),endpoint.Replace("127.0.0.1","localhost"),endpoint+"?x",endpoint.Replace("page","browser")})
            if (Embedded.Allowed("page","app://-/index.html",ws,50123)) throw new Exception("Wrong endpoint");
    }
}
