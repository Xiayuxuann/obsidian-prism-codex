// Stand-in for the Windows host modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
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
        if (args.Length==2) {
            Console.WriteLine(json.Serialize(source.Thread("Test",args[1])));
            return;
        }
        if (args.Length==3 && args[2]=="tail") {
            var first=source.Thread("Test");
            System.IO.File.AppendAllText(args[1],new string('x',1200000)+"\n");
            var longReply=source.Thread("Test");
            string next="{\"type\":\"event_msg\",\"payload\":{\"type\":\"token_count\",\"info\":{\"last_token_usage\":{\"total_tokens\":45}}}}\n";
            System.IO.File.AppendAllText(args[1],next.Substring(0,47));
            var partial=source.Thread("Test");
            System.IO.File.AppendAllText(args[1],next.Substring(47));
            var complete=source.Thread("Test");
            System.IO.File.WriteAllText(args[1],"{}\n");
            Console.WriteLine(json.Serialize(new {first,longReply,partial,complete,empty=source.Thread("Test")}));
            return;
        }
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
