// Stand-in for the Windows host, 2026-12-15. GPL-3.0-only.
using System;
using System.Web.Script.Serialization;
internal sealed partial class Prism {
    bool active=true, ready=true;
    bool home=false;
    static readonly JavaScriptSerializer json=new JavaScriptSerializer();
    class Pane { public bool IsEmpty=false; }
    Pane thread=new Pane();
    void Send(object message) {}
    static void Main(string[] args) {
        var source=new Usage(args[0]);
        Console.WriteLine(json.Serialize(new {thread=source.Thread("Test"),overview=source.Overview()}));
    }
}
