// Local Codex usage counters modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Collections.Generic;
using System.Globalization;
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
    readonly Dictionary<Guid,History> history = new Dictionary<Guid,History>();
    object cachedOverview;
    // ReadStats serializes all reads on a Usage instance. Reuse its buffers between polls.
    readonly byte[] buffer = new byte[65536];
    byte[] partial;
    static readonly byte[] tokenMarker=Encoding.ASCII.GetBytes("\"token_count\"");
    static readonly byte[] modelMarker=Encoding.ASCII.GetBytes("\"turn_context\"");
    long indexSize = -1;
    DateTime indexStamp, scanned;

    internal Usage(string path) { root=path; }
    internal class Counts {
        public long? input, cached, output, total;
        public Counts(long? i, long? c, long? o, long? t) { input=i; cached=c; output=o; total=t; }
        public Counts():this(0,0,0,0) {}
        public void Add(Counts other) {
            input+=other.input; cached+=other.cached; output+=other.output; total+=other.total;
        }
        static long? Delta(long? now,long? previous) { return now>=previous ? now-previous : null; }
        public Counts Since(Counts previous) {
            if (total<previous.total) return this;
            return new Counts(Delta(input,previous.input),Delta(cached,previous.cached),Delta(output,previous.output),total-previous.total);
        }
    }
    sealed class History {
        internal long offset, size;
        internal bool paused;
        internal DateTime stamp, created;
        internal string model;
        internal Counts previous=new Counts(), sum=new Counts();
        internal Dictionary<Tuple<string,string>,Counts> buckets=new Dictionary<Tuple<string,string>,Counts>();
    }
    internal class Record {
        internal bool found, endsLine;
        internal long size;
        internal DateTime stamp, created;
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
        if (!meta.Exists) { index.Clear(); files.Clear(); history.Clear(); records.Clear(); cachedOverview=null; indexSize=-1; return; }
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
        foreach (var key in records.Keys.Except(files.Keys).ToArray()) records.Remove(key);
    }
    // Reject unrelated JSONL records without allocating strings for prompts or tool output.
    static bool Contains(byte[] bytes,int start,int length,byte[] marker) {
        int last=start+length-marker.Length;
        while (start<=last) {
            int at=Array.IndexOf(bytes,marker[0],start,last-start+1);
            if (at<0) return false;
            int i=1;
            while (i<marker.Length && bytes[at+i]==marker[i]) i++;
            if (i==marker.Length) return true;
            start=at+1;
        }
        return false;
    }
    // Read backwards in bounded blocks. Only event_msg/token_count is retained.
    Record Read(Guid id) {
        FileInfo file;
        if (!files.TryGetValue(id,out file)) return null;
        file.Refresh();
        if (!file.Exists || (file.Attributes&FileAttributes.ReparsePoint)!=0) { records.Remove(id); return null; }
        Record prior;
        bool same=records.TryGetValue(id,out prior) && prior.created==file.CreationTimeUtc;
        if (same && prior.size==file.Length && prior.stamp==file.LastWriteTimeUtc)
            return prior.found ? prior : null;
        bool append=same && prior.size<file.Length;
        var next=new Record {size=file.Length,stamp=file.LastWriteTimeUtc,created=file.CreationTimeUtc};
        // A writer may split an event across polls. Revisit only the unfinished tail.
        long floor=append ? Math.Max(0,prior.size-(prior.endsLine ? 0 : 16384)) : 0;
        using (var stream=Open(file.FullName)) {
            var buf=buffer;
            long end=next.size;
            if (stream.Length<end) return null;
            for (int n=0; (append || n<16) && end>floor; n++) {
                long start=Math.Max(floor,end-buf.Length);
                stream.Position=start;
                int count=stream.Read(buf,0,(int)(end-start));
                if (count!=end-start) throw new EndOfStreamException();
                if (n==0) next.endsLine=buf[count-1]==10;
                int lineEnd=count;
                for (int i=count-1; i>=-1; i--) {
                    if (i>=0 && buf[i]!=10) continue;
                    if (i<0 && start!=0 && (start!=floor || !prior.endsLine)) break;
                    int length=lineEnd-i-1;
                    lineEnd=i;
                    if (length<60 || length>16384) continue;
                    if (!Contains(buf,i+1,length,tokenMarker)) continue;
                    var item=Parse(Encoding.UTF8.GetString(buf,i+1,length));
                    if (!Object.Equals(Get(item,"type"),"event_msg")) continue;
                    var payload=Get(item,"payload") as Map;
                    if (!Object.Equals(Get(payload,"type"),"token_count")) continue;
                    var info=Get(payload,"info") as Map;
                    if (info==null) continue;
                    next.last=Tokens(Get(info,"last_token_usage") as Map);
                    next.total=Tokens(Get(info,"total_token_usage") as Map);
                    next.window=Number(info,"model_context_window");
                    next.found=true;
                    records[id]=next;
                    return next;
                }
                // Overlap by one maximum record so a split line can be parsed in the next block.
                if (start==floor) break;
                end=start+16384;
            }
        }
        if (append && prior.found) {
            next.found=true;
            next.last=prior.last; next.total=prior.total; next.window=prior.window;
        }
        records[id]=next;
        return next.found ? next : null;
    }
    internal Record Thread(string title,string routeId=null) {
        Guid id;
        bool routed=Guid.TryParseExact(routeId,"D",out id);
        if (!routed && String.IsNullOrWhiteSpace(title)) return null;
        Refresh();
        if (routed) return Read(id);
        var matches=index.Where(kv=>String.Equals(kv.Value,title,StringComparison.Ordinal)).Take(2).ToArray();
        return matches.Length==1 ? Read(matches[0].Key) : null;
    }
    void Collect(History log,byte[] bytes,int start,int length) {
        if (!Contains(bytes,start,length,tokenMarker) && !Contains(bytes,start,length,modelMarker)) return;
        var item=Parse(Encoding.UTF8.GetString(bytes,start,length));
        var payload=Get(item,"payload") as Map;
        if (Object.Equals(Get(item,"type"),"turn_context")) {
            var model=Get(payload,"model") as string;
            log.model=String.IsNullOrWhiteSpace(model) || model.Length>128 ? null : model;
            return;
        }
        if (!Object.Equals(Get(item,"type"),"event_msg") || !Object.Equals(Get(payload,"type"),"token_count")) return;
        var info=Get(payload,"info") as Map;
        var current=Tokens(Get(info,"total_token_usage") as Map);
        if (current==null || !current.total.HasValue) return;
        // Consecutive events may repeat the same cumulative counters. Attribute only the increment.
        var delta=current.Since(log.previous);
        log.previous=current;
        if (delta.total==0) return;
        log.sum.Add(delta);
        DateTimeOffset time;
        if (!DateTimeOffset.TryParse(Get(item,"timestamp") as string,CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal,out time)) return;
        var key=Tuple.Create(time.LocalDateTime.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture),log.model);
        Counts day;
        if (!log.buckets.TryGetValue(key,out day)) log.buckets[key]=day=new Counts();
        day.Add(delta);
    }
    History Scan(Guid id,FileInfo file,Func<bool> current) {
        History log;
        var size=file.Length;
        if (!history.TryGetValue(id,out log) || log.created!=file.CreationTimeUtc || size<log.size ||
            (log.paused && size!=log.size) ||
            (size==log.size && log.stamp!=file.LastWriteTimeUtc)) log=new History {created=file.CreationTimeUtc};
        if (!log.paused && log.size==size) {
            if (size==0) { log.stamp=file.LastWriteTimeUtc; history[id]=log; }
            return log;
        }
        // Limit memory for long tool replies. Resume at the last complete newline on append.
        using (var stream=Open(file.FullName)) {
            stream.Position=log.offset;
            int length=0;
            while (stream.Position<size) {
                // Counters and offset advance together at complete newlines. Do not publish a prefix.
                if (current!=null && !current()) {
                    log.paused=true; log.size=size; log.stamp=file.LastWriteTimeUtc;
                    history[id]=log;
                    return null;
                }
                int n=stream.Read(buffer,0,(int)Math.Min(buffer.Length,size-stream.Position));
                if (n==0) throw new EndOfStreamException();
                for (int i=0;i<n;) {
                    int end=Array.IndexOf(buffer,(byte)10,i,n-i);
                    int part=(end<0 ? n:end)-i;
                    if (length==0 && end>=0) {
                        Collect(log,buffer,i,part);
                    } else if (length>=0 && part<=131072-length) {
                        if (partial==null) partial=new byte[131072];
                        Buffer.BlockCopy(buffer,i,partial,length,part);
                        length+=part;
                    } else length=-1;
                    if (end<0) break;
                    if (length>0) Collect(log,partial,0,length);
                    i=end+1;
                    log.offset=stream.Position-n+i;
                    length=0;
                }
            }
        }
        log.paused=false; log.size=size; log.stamp=file.LastWriteTimeUtc;
        history[id]=log;
        return log;
    }
    bool Unchanged(KeyValuePair<Guid,FileInfo> pair) {
        History log;
        var file=pair.Value;
        return history.TryGetValue(pair.Key,out log) && !log.paused && log.created==file.CreationTimeUtc &&
            log.size==file.Length && log.stamp==file.LastWriteTimeUtc;
    }
    internal object Overview(Func<bool> current=null) {
        if (current!=null && !current()) return null;
        Refresh();
        foreach (var file in files.Values) {
            if (current!=null && !current()) return null;
            file.Refresh();
        }
        var recent=files.Where(p=>p.Value.Exists && (p.Value.Attributes&FileAttributes.ReparsePoint)==0)
            .OrderByDescending(p=>p.Value.LastWriteTimeUtc).Take(100).ToArray();
        if (current!=null && !current()) return null;
        if (cachedOverview!=null && history.Count==recent.Length && recent.All(Unchanged)) return cachedOverview;
        // A cancelled append may update some files before the view changes. Never reuse that partial set.
        cachedOverview=null;
        var totals=new Counts();
        var daily=new Dictionary<Tuple<string,string>,Counts>();
        foreach (var key in history.Keys.Except(recent.Select(p=>p.Key)).ToArray()) history.Remove(key);
        int count=0;
        foreach (var pair in recent) {
            History item;
            try { item=Scan(pair.Key,pair.Value,current); }
            catch (IOException) {history.Remove(pair.Key);continue;} catch (UnauthorizedAccessException) {history.Remove(pair.Key);continue;}
            if (item==null) return null;
            if (item.sum.total==0) continue;
            count++;
            totals.Add(item.sum);
            foreach (var row in item.buckets) {
                Counts bucket;
                if (!daily.TryGetValue(row.Key,out bucket)) daily[row.Key]=bucket=new Counts();
                bucket.Add(row.Value);
            }
        }
        var days=daily.OrderBy(p=>p.Key.Item1).ThenBy(p=>p.Key.Item2).Select(p=>new {
            date=p.Key.Item1,model=p.Key.Item2,tokens=p.Value.total,input=p.Value.input,cached=p.Value.cached,output=p.Value.output
        }).ToArray();
        if (count==0) return null;
        cachedOverview=new {count,totals,days};
        return cachedOverview;
    }
}

internal sealed partial class Prism {
    Usage local;
    string conversationTitle,conversationId;
    int embeddedRevision;
    bool embeddedVisible;
    volatile int epoch;
    bool readingStats, overviewEnabled, meterEnabled;
    DateTime nextStats;
    string previousStats;
    object previousReading;
    bool statsRunning;
    int followUps;
    void WakeStats(bool running) {
        statsRunning=running;
        followUps=3;
        nextStats=DateTime.MinValue;
    }
    int StatsDelay() {
        if (home) return 30000;
        // The final token event can land after the Stop button disappears.
        if (statsRunning) return 1600;
        if (followUps==0) return 12000;
        followUps--;
        return 1600;
    }
    void ResetStats(bool running=false) {
        ++epoch;
        WakeStats(running);
        previousStats=null;
        previousReading=null;
    }
    async void ReadStats() {
        if (!active) {
            // Invalidate only the in-flight read. Keep the last complete snapshot on screen.
            if (readingStats) ++epoch;
            return;
        }
        if (readingStats || !(home ? overviewEnabled : meterEnabled) || !embeddedVisible || DateTime.UtcNow<nextStats) return;
        if (local==null) local=new Usage(Environment.GetEnvironmentVariable("CODEX_HOME") ??
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".codex"));
        int revision=epoch;
        string title=conversationTitle,id=conversationId;
        bool overview=home;
        var source=local;
        readingStats=true;
        try {
            object stats=null;
            try { stats=await Task.Run(()=>overview ? source.Overview(()=>revision==epoch) : source.Thread(title,id)); }
            catch (Exception) { /* Missing or changing local files are not zero usage. */ }
            if (revision!=epoch || !ready || !active) return;
            nextStats=DateTime.UtcNow.AddMilliseconds(StatsDelay());
            if (previousStats!=null && Object.ReferenceEquals(previousReading,stats)) return;
            var signature=json.Serialize(stats);
            previousReading=stats;
            if (signature==previousStats) return;
            previousStats=signature;
            Send(new {type="stats",revision=embeddedRevision,stats});
        } finally {
            readingStats=false;
            if (revision!=epoch && ready) ReadStats();
        }
    }
}
