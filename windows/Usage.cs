// Local Codex usage counters. Independent port, 2026-12-15. GPL-3.0-only.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed class Usage {
    readonly string root;
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly Dictionary<Guid,string> index = new Dictionary<Guid,string>();
    readonly Dictionary<Guid,FileInfo> files = new Dictionary<Guid,FileInfo>();
    readonly Dictionary<Guid,Record> records = new Dictionary<Guid,Record>();
    long indexSize = -1;
    DateTime indexStamp, scanned;

    internal Usage(string path) { root=path; }
    internal class Counts {
        public long? input, cached, output, total;
        public Counts(long? i, long? c, long? o, long? t) { input=i; cached=c; output=o; total=t; }
    }
    internal class Record {
        internal long size;
        internal DateTime stamp;
        public Counts last, total;
        public long? window;
    }
    static object Get(Map map,string name) {
        object item;
        return map!=null && map.TryGetValue(name,out item) ? item : null;
    }
    static long? Number(Map map,string key) {
        var value=Get(map,key);
        if (!(value is int || value is long)) return null;
        var count=Convert.ToInt64(value);
        return count>=0 ? (long?)count : null;
    }
    static Counts Tokens(Map map) {
        return map==null ? null : new Counts(Number(map,"input_tokens"),Number(map,"cached_input_tokens"),
            Number(map,"output_tokens"),Number(map,"total_tokens"));
    }
    Map Parse(string line) {
        try { return json.DeserializeObject(line) as Map; }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
    }
    static FileStream Open(string path) {
        return new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
    }
    void Refresh() {
        var meta=new FileInfo(Path.Combine(root,"session_index.jsonl"));
        if (!meta.Exists) { index.Clear(); indexSize=-1; return; }
        bool changed=meta.Length!=indexSize || meta.LastWriteTimeUtc!=indexStamp;
        if (changed) {
            index.Clear();
            using (var reader=new StreamReader(Open(meta.FullName))) {
                string line;
                while ((line=reader.ReadLine())!=null) {
                    var item=Parse(line);
                    Guid id;
                    if (Guid.TryParse(Get(item,"id") as string,out id)) index[id]=Get(item,"thread_name") as string;
                }
            }
            indexSize=meta.Length; indexStamp=meta.LastWriteTimeUtc;
        }
        if (!changed && DateTime.UtcNow<scanned) return;
        var folder=Path.Combine(root,"sessions");
        files.Clear();
        if (!Directory.Exists(folder)) return;
        // Only dated rollout directories. Do not follow links to other storage.
        IEnumerable<DirectoryInfo> dirs=new [] {new DirectoryInfo(folder)};
        foreach (var mask in new [] {"????","??","??"}) {
            string part=mask;
            dirs=dirs.SelectMany(d=>d.EnumerateDirectories(part)).Where(d=>(d.Attributes&FileAttributes.ReparsePoint)==0);
        }
        foreach (var file in dirs.SelectMany(d=>d.EnumerateFiles("rollout-*.jsonl"))) {
            var name=Path.GetFileNameWithoutExtension(file.Name);
            Guid id;
            if (name.Length>=36 && Guid.TryParseExact(name.Substring(name.Length-36),"D",out id) && index.ContainsKey(id) &&
                (file.Attributes&FileAttributes.ReparsePoint)==0) files[id]=file;
        }
        scanned=DateTime.UtcNow.AddSeconds(60);
    }
    // Read backwards in bounded blocks. Only event_msg/token_count is decoded or retained.
    Record Read(Guid id) {
        FileInfo file;
        if (!files.TryGetValue(id,out file)) return null;
        file.Refresh();
        if (!file.Exists) return null;
        Record prior;
        if (records.TryGetValue(id,out prior) && prior.size==file.Length && prior.stamp==file.LastWriteTimeUtc) return prior;
        var next=new Record {size=file.Length,stamp=file.LastWriteTimeUtc};
        using (var stream=Open(file.FullName)) {
            var buf=new byte[65536];
            long end=stream.Length;
            for (int n=0; n<16 && end>0; n++) {
                long start=Math.Max(0,end-buf.Length);
                stream.Position=start;
                int count=stream.Read(buf,0,(int)(end-start));
                int lineEnd=count;
                for (int i=count-1; i>=-1; i--) {
                    if (i>=0 && buf[i]!=10) continue;
                    if (i<0 && start>0) break;
                    int length=lineEnd-i-1;
                    lineEnd=i;
                    if (length<60 || length>16384) continue;
                    var line=Encoding.UTF8.GetString(buf,i+1,length);
                    if (!line.Contains("\"token_count\"")) continue;
                    var item=Parse(line);
                    if (!Object.Equals(Get(item,"type"),"event_msg")) continue;
                    var payload=Get(item,"payload") as Map;
                    if (!Object.Equals(Get(payload,"type"),"token_count")) continue;
                    var info=Get(payload,"info") as Map;
                    if (info==null) continue;
                    next.last=Tokens(Get(info,"last_token_usage") as Map);
                    next.total=Tokens(Get(info,"total_token_usage") as Map);
                    next.window=Number(info,"model_context_window");
                    records[id]=next;
                    return next;
                }
                // Overlap by one maximum record so a split line can be parsed in the next block.
                if (start==0) break;
                end=start+16384;
            }
        }
        return null;
    }
    internal Record Thread(string title) {
        if (String.IsNullOrWhiteSpace(title)) return null;
        Refresh();
        var matches=index.Where(kv=>String.Equals(kv.Value,title,StringComparison.Ordinal)).Take(2).ToArray();
        return matches.Length==1 ? Read(matches[0].Key) : null;
    }
    internal object Overview() {
        Refresh();
        var totals=new Counts(0,0,0,0);
        int count=0;
        foreach (var pair in files.OrderByDescending(p=>p.Value.LastWriteTimeUtc).Take(100)) {
            Record item;
            try { item=Read(pair.Key); } catch (IOException) {continue;} catch (UnauthorizedAccessException) {continue;}
            if (item==null || item.total==null || !item.total.total.HasValue) continue;
            count++;
            totals.input+=item.total.input; totals.cached+=item.total.cached;
            totals.output+=item.total.output; totals.total+=item.total.total;
        }
        return count==0 ? null : new {count,totals};
    }
}

internal sealed partial class Prism {
    Usage local;
    string conversationTitle;
    int epoch;
    bool readingStats, localEnabled;
    DateTime nextStats;
    string previousStats;
    void ResetStats() {
        ++epoch;
        nextStats=DateTime.MinValue;
        previousStats=null;
    }
    async void ReadStats() {
        if (readingStats || !localEnabled || thread.IsEmpty || !active || DateTime.UtcNow<nextStats) return;
        if (local==null) local=new Usage(Environment.GetEnvironmentVariable("CODEX_HOME") ??
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".codex"));
        int revision=epoch;
        string title=conversationTitle;
        bool overview=home;
        var source=local;
        readingStats=true;
        try {
            object stats=null;
            try { stats=await Task.Run(()=>overview ? source.Overview() : source.Thread(title)); }
            catch (Exception) { /* Missing or changing local files are not zero usage. */ }
            if (revision!=epoch || !ready || !localEnabled) return;
            nextStats=DateTime.UtcNow.AddMilliseconds(overview ? 30000 : 1600);
            var signature=json.Serialize(stats);
            if (signature==previousStats) return;
            previousStats=signature;
            Send(new {type="stats",revision,stats});
        } finally { readingStats=false; }
    }
}
