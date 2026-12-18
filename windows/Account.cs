// Codex model adapter modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed class Account {
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly string cli;
    readonly Dictionary<string,string[]> supported = new Dictionary<string,string[]>();
    readonly List<object> models = new List<object>(), limits = new List<object>();
    string model, effort, plan, status = "unavailable";
    public string Locale { get; private set; }
    public DateTime ConfigReadAt { get; private set; }
    object lifetime, credits;
    object[] days;
    public Account(IntPtr window) {
        uint id;
        Native.GetWindowThreadProcessId(window,out id);
        using (var process = Process.GetProcessById((int)id)) {
            cli = Path.Combine(Path.GetDirectoryName(process.MainModule.FileName),"resources","codex.exe");
        }
    }
    static object Get(Map source, string key) {
        object value;
        return source != null && source.TryGetValue(key,out value) ? value : null;
    }
    static string Text(Map source, string key) { return Get(source,key) as string; }
    static IEnumerable<Map> Rows(Map source, string key) {
        var rows = Get(source,key) as object[];
        return rows == null ? Enumerable.Empty<Map>() : rows.OfType<Map>();
    }
    static object Window(Map limit, string key) {
        var win = Get(limit,key) as Map;
        if (!(Get(win,"usedPercent") is int)) return null;
        return new { used=Get(win,"usedPercent"), minutes=Get(win,"windowDurationMins"), reset=Get(win,"resetsAt") };
    }
    void AddLimit(string id, Map limit) {
        var primary = Window(limit,"primary");
        var secondary = Window(limit,"secondary");
        if (primary == null && secondary == null) return;
        limits.Add(new {name=Text(limit,"limitName") ?? Text(limit,"normalModelSlug") ?? id, primary, secondary});
    }
    void Parse(int id,Map message) {
        // Only these display fields leave the worker. No account identifiers or raw responses are logged.
        var result = Get(message,"result") as Map;
        if (id == 2) {
            var quota = Get(result,"rateLimits") as Map;
            var groups = Get(result,"rateLimitsByLimitId") as Map;
            plan = Text(quota,"planType");
            var balance = Get(quota,"credits") as Map;
            if (balance!=null) credits=new {unlimited=Get(balance,"unlimited"),balance=Text(balance,"balance")};
            if (groups != null) foreach (var entry in groups) AddLimit(entry.Key,entry.Value as Map);
            if (limits.Count == 0) AddLimit(Text(quota,"limitId") ?? "Codex",quota);
            var error = Text(Get(message,"error") as Map,"message") ?? "";
            if (limits.Count > 0) status = "ok";
            else if (error.IndexOf("chatgpt authentication required",StringComparison.OrdinalIgnoreCase)>=0) status="signIn";
        } else if (id == 3) {
            foreach (var row in Rows(result,"data")) {
                var name = Text(row,"model");
                if (String.IsNullOrEmpty(name) || Object.Equals(Get(row,"hidden"),true)) continue;
                var levels = Rows(row,"supportedReasoningEfforts").Select(r=>Text(r,"reasoningEffort")).Where(s=>!String.IsNullOrEmpty(s)).ToArray();
                supported[name] = levels;
                models.Add(new {name,label=Text(row,"displayName") ?? name,levels,normal=Text(row,"defaultReasoningEffort"),preferred=Get(row,"isDefault")});
            }
        } else if (id == 4) {
            var settings = Get(result,"config") as Map;
            Locale=Text(Get(settings,"desktop") as Map,"localeOverride");
            ConfigReadAt=DateTime.UtcNow;
            model = Text(settings,"model"); effort = Text(settings,"model_reasoning_effort");
        } else if (id == 6) {
            lifetime=Get(Get(result,"summary") as Map,"lifetimeTokens");
            days=Rows(result,"dailyUsageBuckets").OrderBy(row=>Text(row,"startDate")).Reverse().Take(30).Reverse()
                .Select(row=>new {date=Text(row,"startDate"),tokens=Get(row,"tokens")}).ToArray();
        }
    }
    public object Snapshot() { return new {type="usage",status,models,model,effort,plan,limits,lifetime,days,credits}; }
    public bool Allows(string name,string level) {
        return !String.IsNullOrEmpty(name) && supported.ContainsKey(name) && supported[name].Contains(level);
    }
    void Request(Process process,int id,string method,object args) {
        process.StandardInput.WriteLine(json.Serialize(new {id,method,@params=args}));
    }
    public string Run(string name = null,string level = null,object[] appearance = null,bool configOnly=false) {
        if (name != null && !Allows(name,level)) return "error";
        var start = new ProcessStartInfo(cli,"app-server --stdio") {
            UseShellExecute=false, CreateNoWindow=true, WorkingDirectory=Path.GetDirectoryName(cli),
            RedirectStandardInput=true, RedirectStandardOutput=true, RedirectStandardError=true,
            StandardOutputEncoding=Encoding.UTF8
        };
        using (var process = Process.Start(start)) {
            process.ErrorDataReceived += (s,e)=>{};
            process.BeginErrorReadLine();
            var remaining = new HashSet<int>();
            var end = DateTime.UtcNow.AddSeconds(appearance==null && !configOnly ? 18:5);
            try {
                Request(process,1,"initialize",new {clientInfo=new {name="obsidian_prism_codex",version=typeof(Account).Assembly.GetName().Version.ToString(3)}});
                while (DateTime.UtcNow < end) {
                    var line = process.StandardOutput.ReadLineAsync();
                    if (!line.Wait(Math.Max(1,(int)(end-DateTime.UtcNow).TotalMilliseconds)) || line.Result==null) break;
                    var message = json.DeserializeObject(line.Result) as Map;
                    if (!(Get(message,"id") is int) || Get(message,"method")!=null) continue;
                    var id = (int)message["id"];
                    if (id == 1 && Get(message,"result")!=null) {
                        process.StandardInput.WriteLine("{\"method\":\"initialized\"}");
                        if (configOnly) {
                            Request(process,4,"config/read",new {includeLayers=false});
                            remaining.Add(4);
                        } else if (appearance!=null) {
                            Request(process,5,"config/batchWrite",new {edits=appearance});
                            remaining.Add(5);
                        } else if (name!=null) {
                            Request(process,5,"config/batchWrite",new {edits=new [] {
                                new {keyPath="model",value=name,mergeStrategy="replace"},
                                new {keyPath="model_reasoning_effort",value=level,mergeStrategy="replace"}
                            }});
                            remaining.Add(5);
                        } else {
                            Request(process,2,"account/rateLimits/read",new {excludeResetCreditDetails=true});
                            Request(process,3,"model/list",new {limit=100});
                            Request(process,4,"config/read",new {includeLayers=false});
                            Request(process,6,"account/usage/read",new {});
                            remaining.UnionWith(new [] {2,3,4,6});
                        }
                    } else if (remaining.Remove(id)) {
                        if (id == 5) return Text(Get(message,"result") as Map,"status") ?? "error";
                        Parse(id,message);
                        if (remaining.Count==0) return "ok";
                    }
                }
                return "error";
            } finally {
                process.StandardInput.Close();
                if (!process.WaitForExit(1600)) process.Kill();
            }
        }
    }
}

internal sealed partial class Prism {
    Account account;
    bool accountBusy;
    async void ReadAccount(string selection) {
        if (!active || accountBusy) {
            Send(new { type=selection==null?"usage":"saved",status="busy" });
            return;
        }
        var current = Renderer;
        accountBusy = true;
        try {
            if (selection == null) {
                var next = new Account(host);
                await Task.Run(()=>next.Run());
                if (Renderer!=current) return;
                account = next;
                Send(next.Snapshot());
            } else {
                string[] pair=json.Deserialize<string[]>(selection);
                var config=account;
                if (pair==null || pair.Length!=2 || config==null || !config.Allows(pair[0],pair[1])) throw new ArgumentException();
                string result=await Task.Run(()=>config.Run(pair[0],pair[1]));
                if (Renderer==current) Send(new {type="saved",status=result});
            }
        } catch (Exception) {
            if (Renderer==current) Send(new {type=selection==null?"usage":"saved",status="error"});
        } finally { accountBusy=false; }
    }
}
