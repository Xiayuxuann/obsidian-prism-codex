// Stand-in for the Windows host modified 2026-12-17 by Xiayuxuann. GPL-3.0-only.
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
        if (args.Length>1) {
            var initial=source.Overview();
            var cached=source.Overview();
            System.IO.File.AppendAllText(args[1],System.IO.File.ReadAllText(args[2]));
            var appended=source.Overview();
            System.IO.File.WriteAllText(args[1],System.IO.File.ReadAllText(args[3]));
            Console.WriteLine(json.Serialize(new {initial,cached,appended,rewritten=source.Overview()}));
            return;
        }
        Console.WriteLine(json.Serialize(new {thread=source.Thread("Test"),overview=source.Overview()}));
    }
}
