// Stand-in for the Windows host modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Web.Script.Serialization;
internal sealed partial class Prism {
    bool active=true, ready=true;
    bool home=false;
    static readonly JavaScriptSerializer json=new JavaScriptSerializer();
    void Send(object message) {}
    static void Main(string[] args) {
        var source=new Usage(args[0]);
        if (args.Length==3 && args[2]=="pacing") {
            var host=new Prism();
            host.ResetStats();
            int[] delays=new int[6];
            for (int i=0;i<delays.Length;i++) delays[i]=host.StatsDelay();
            host.nextStats=DateTime.UtcNow.AddSeconds(12);
            host.WakeStats(true);
            bool immediate=host.nextStats==DateTime.MinValue;
            int[] activeDelays=new int[6];
            for (int i=0;i<activeDelays.Length;i++) activeDelays[i]=host.StatsDelay();
            host.WakeStats(false);
            int[] after=new int[4];
            for (int i=0;i<after.Length;i++) after[i]=host.StatsDelay();
            host.home=true;host.ResetStats();
            Console.WriteLine(json.Serialize(new {delays,immediate,activeDelays,after,overview=host.StatsDelay()}));
            return;
        }
        if (args.Length==3 && args[2]=="background") {
            var host=new Prism {home=true,overviewEnabled=true,embeddedVisible=true,readingStats=true};
            int checks=0,revision=host.epoch;
            var cancelled=source.Overview(()=>{
                if (++checks==8) {host.active=false;host.ReadStats();host.active=true;}
                return revision==host.epoch;
            });
            Console.WriteLine(json.Serialize(new {checks,cancelled,resumed=source.Overview()}));
            return;
        }
        if (args.Length==3 && args[2]=="checkpoint") {
            int cold=0,checks=0,warm=0;
            var full=new Usage(args[0]).Overview(()=>{cold++;return true;});
            var cancelled=source.Overview(()=>++checks<cold/2);
            var resumed=source.Overview(()=>{warm++;return true;});
            var other=new Usage(args[0]);
            checks=0;
            other.Overview(()=>++checks<cold/2);
            var stamp=System.IO.File.GetLastWriteTimeUtc(args[1]);
            var row=System.IO.File.ReadAllText(args[1]);
            System.IO.File.WriteAllText(args[1],row.Replace("alpha","gamma"));
            System.IO.File.SetLastWriteTimeUtc(args[1],stamp.AddSeconds(3));
            Console.WriteLine(json.Serialize(new {cold,warm,full,cancelled,resumed,rewritten=other.Overview()}));
            return;
        }
        if (args.Length==3 && args[2]=="reuse") {
            var first=source.Overview();
            bool reused=Object.ReferenceEquals(first,source.Overview());
            var thread=source.Thread("Test");
            string row=System.IO.File.ReadAllText(args[1]);
            var stamp=System.IO.File.GetLastWriteTimeUtc(args[1]);
            System.IO.File.WriteAllText(args[1],row.Replace("123","456"));
            System.IO.File.SetLastWriteTimeUtc(args[1],stamp.AddSeconds(2));
            var changed=source.Overview();
            var cached=Object.ReferenceEquals(changed,source.Overview());
            System.IO.File.WriteAllText(args[1],"");
            var truncated=source.Overview();
            System.IO.File.WriteAllText(args[1],row);
            var restored=source.Overview();
            System.IO.File.Delete(args[1]);
            Console.WriteLine(json.Serialize(new {first,reused,thread,changed,cached,truncated,restored,removed=source.Overview()}));
            return;
        }
        if (args.Length==3 && args[2]=="cancel") {
            var initial=source.Overview();
            var addition=json.Serialize(new {type="event_msg",timestamp="2026-12-14T08:01:00Z",
                payload=new {type="token_count",info=new {total_token_usage=new {total_tokens=20}}}});
            System.IO.File.AppendAllText(args[1],addition+"\n"+new string('x',1024*1024)+"\n");
            int checks=0;
            var cancelled=source.Overview(()=>++checks<6);
            var resumed=source.Overview();
            Console.WriteLine(json.Serialize(new {initial,cancelled,resumed,cached=source.Overview()}));
            return;
        }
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
