// Optional Codex renderer, 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed class Embedded : IDisposable {
    const string Family="OpenAI.Codex_2p2nqsd0c76g0";
    internal const int LeaseMs=12000;
    internal bool MountStarted { get; private set; }
    [ComImport,Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IActivationManager {
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string id,
            [MarshalAs(UnmanagedType.LPWStr)] string args,uint options,out uint pid);
    }
    internal static uint Launch() {
        var manager=Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")));
        try {
            uint pid;
            Marshal.ThrowExceptionForHR(((IActivationManager)manager).ActivateApplication(Family+"!App",
                "--remote-debugging-port=0 --remote-debugging-address=127.0.0.1",0,out pid));
            return pid;
        } finally { Marshal.FinalReleaseComObject(manager); }
    }
    [DllImport("iphlpapi.dll")]
    static extern uint GetExtendedTcpTable(IntPtr table,ref int size,bool order,int family,int kind,uint reserved);
    static bool OwnsListener(int port,uint pid) {
        // TCP_TABLE_OWNER_PID_LISTENER, IPv4. Never connect to another local browser.
        int size=0;
        if (GetExtendedTcpTable(IntPtr.Zero,ref size,false,2,3,0)!=122 || size<4 || size>16777216) return false;
        var table=Marshal.AllocHGlobal(size);
        try {
            if (GetExtendedTcpTable(table,ref size,false,2,3,0)!=0) return false;
            int count=Marshal.ReadInt32(table);
            for (int i=0;i<count && i<(size-4)/24;i++) {
                int pos=4+i*24;
                if (Marshal.ReadInt32(table,pos+4)==0x0100007f &&
                    (Marshal.ReadByte(table,pos+8)*256+Marshal.ReadByte(table,pos+9))==port &&
                    Marshal.ReadInt32(table,pos+20)==pid) return true;
            }
            return false;
        } finally { Marshal.FreeHGlobal(table); }
    }
    static bool MainPage(string url) {
        return Regex.IsMatch(url??"",@"\Aapp://-/(?:index\.html|(?:local|thread|conversation)/[a-fA-F0-9-]{36})?(?:[?#].*)?\z");
    }
    internal static bool Allowed(string type,string url,string endpoint,int port) {
        return type=="page" && MainPage(url) && port>=1024 && port<=65535 &&
            Regex.IsMatch(endpoint??"",@"\Aws://127\.0\.0\.1:"+port+@"/devtools/page/[A-Fa-f0-9]{32}\z");
    }
    static string Text(Map map,string key) {
        object value;
        return map.TryGetValue(key,out value) ? value as string : null;
    }
    static string Target(uint pid,DateTime launched) {
        var path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Packages",Family,"LocalCache","Roaming","Codex","DevToolsActivePort");
        var file=new FileInfo(path);
        if (!file.Exists || file.LastWriteTimeUtc<launched.AddSeconds(-1) || file.Length>512 || (file.Attributes&FileAttributes.ReparsePoint)!=0) return null;
        int port;
        if (!Int32.TryParse(File.ReadLines(path).FirstOrDefault(),out port) || port<1024 || port>65535 || !OwnsListener(port,pid)) return null;
        var req=(HttpWebRequest)WebRequest.Create("http://127.0.0.1:"+port+"/json/list");
        req.Proxy=null;req.AllowAutoRedirect=false;req.Timeout=800;req.ReadWriteTimeout=800;
        using (var res=(HttpWebResponse)req.GetResponse())
        using (var reader=new StreamReader(res.GetResponseStream())) {
            if (res.StatusCode!=HttpStatusCode.OK || res.ContentLength>1048576) return null;
            var targets=new JavaScriptSerializer().Deserialize<Map[]>(reader.ReadToEnd());
            var matches=targets.Where(t=>Allowed(Text(t,"type"),Text(t,"url"),Text(t,"webSocketDebuggerUrl"),port)).Take(2).ToList();
            if (matches.Count==1 && OwnsListener(port,pid)) return Text(matches[0],"webSocketDebuggerUrl");
        }
        return null;
    }
    readonly ClientWebSocket socket=new ClientWebSocket();
    readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=8000000};
    readonly CancellationTokenSource cancel=new CancellationTokenSource();
    readonly SemaphoreSlim writes=new SemaphoreSlim(1,1);
    readonly byte[] buffer=new byte[16384];
    int context,sequence;
    internal bool Connected { get { return !cancel.IsCancellationRequested && socket.State==WebSocketState.Open; } }
    async Task<int> Write(string method,object args) {
        var id=++sequence;
        var data=Encoding.UTF8.GetBytes(json.Serialize(new {id,method,@params=args}));
        await writes.WaitAsync(cancel.Token);
        try { await socket.SendAsync(new ArraySegment<byte>(data),WebSocketMessageType.Text,true,cancel.Token); }
        finally { writes.Release(); }
        return id;
    }
    async Task<Map> Call(string method,object args) {
        int id=await Write(method,args);
        while (Connected) using (var bytes=new MemoryStream()) {
            WebSocketReceiveResult item;
            do {
                item=await socket.ReceiveAsync(new ArraySegment<byte>(buffer),cancel.Token);
                if (item.MessageType!=WebSocketMessageType.Text || bytes.Length+item.Count>1048576) throw new IOException();
                bytes.Write(buffer,0,item.Count);
            } while (!item.EndOfMessage);
            var reply=json.Deserialize<Map>(Encoding.UTF8.GetString(bytes.GetBuffer(),0,(int)bytes.Length));
            if (!reply.ContainsKey("id") || !Object.Equals(reply["id"],id)) continue;
            if (reply.ContainsKey("error")) throw new InvalidDataException();
            return (Map)reply["result"];
        }
        throw new IOException();
    }
    async Task<object> Evaluate(string expression) {
        var response=await Call("Runtime.evaluate",new {expression,contextId=context,returnByValue=true,awaitPromise=true});
        if (response.ContainsKey("exceptionDetails")) throw new InvalidDataException();
        return ((Map)response["result"])["value"];
    }
    internal async Task Connect(uint pid,DateTime launched,string root,string prefs) {
        string target=null;
        for (int i=0;i<30 && target==null;i++) {
            try {target=await Task.Run(()=>Target(pid,launched));}
            catch (IOException) {} catch (WebException) {}
            if (target==null) await Task.Delay(180,cancel.Token);
        }
        if (target==null) throw new InvalidOperationException("Codex page unavailable");
        socket.Options.Proxy=null;
        cancel.CancelAfter(12000);
        await socket.ConnectAsync(new Uri(target),cancel.Token);
        var tree=await Call("Page.getFrameTree",new {});
        var frame=(Map)((Map)tree["frameTree"])["frame"];
        if (!MainPage(Text(frame,"url"))) throw new InvalidOperationException("Not the Codex main page");
        var world=await Call("Page.createIsolatedWorld",new {frameId=frame["id"],worldName="ObsidianPrism.Codex"});
        context=(int)world["executionContextId"];
        var script=await Task.Run(()=>Bundle(root,prefs));
        MountStarted=true;
        if (!Object.Equals(await Evaluate(script),true)) throw new InvalidOperationException("Prism mount failed");
        cancel.CancelAfter(Timeout.Infinite);
    }
    internal async void Listen(Action<string> receive) {
        try {
            while (Connected) {
                var msg=await Evaluate("window.prismNext()") as string;
                if (msg==null || msg.Length>4096) throw new InvalidDataException();
                if (Connected && msg!="idle") receive(msg);
            }
        } catch (Exception) { Dispose(); }
    }
    internal async void Post(string data) {
        if (!Connected) return;
        try { await Write("Runtime.evaluate",new {contextId=context,expression="window.prismReceive("+data+")"}); }
        catch (Exception) { Dispose(); }
    }
    public void Dispose() {
        if (cancel.IsCancellationRequested) {socket.Dispose();return;}
        if (Connected && context>0 && writes.Wait(0)) {
            try {
                var bytes=Encoding.UTF8.GetBytes(json.Serialize(new {id=++sequence,method="Runtime.evaluate",@params=new {contextId=context,expression="window.prismDispose?.()"}}));
                socket.SendAsync(new ArraySegment<byte>(bytes),WebSocketMessageType.Text,true,CancellationToken.None).Wait(350);
            } catch (Exception) {} finally { writes.Release(); }
        }
        cancel.Cancel();socket.Dispose();
    }
    internal static string Bundle(string root,string preferences) {
        Func<string,string> read=name=>File.ReadAllText(Path.Combine(root,name));
        var json=new JavaScriptSerializer {MaxJsonLength=8000000};
        Map initial=null;
        try { initial=json.Deserialize<Map>(preferences); } catch (ArgumentException) {}
        var assets=json.Serialize(new {
            initial=initial ?? new Map(),leaseMs=LeaseMs,html=read("ui/index.html"),
            surface=read("ui/surface.css")+"\n"+read("ui/studio.css"),
            dock=String.Join("\n",new[]{"tokens","layout","components","swiss"}.Select(k=>read("upstream/vendor/prism-dock/dock-"+k+".css")))+"\n"+read("ui/dock.css"),
            logo="data:image/svg+xml;base64,"+Convert.ToBase64String(File.ReadAllBytes(Path.Combine(root,"assets/logo.svg")))
        });
        var code=new StringBuilder("(async()=>{\n'use strict';\n");
        code.AppendLine("if(!document.body && document.readyState==='loading') await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));");
        code.AppendLine(read("ui/embedded.js"));
        code.Append("const prismMode=mountPrism(").Append(assets).AppendLine(");if(!prismMode)return false;try{");
        code.AppendLine("window.__agCodexEffortSliderDisableAutoBoot=true;");
        foreach (var script in new[]{"vendor/prism-dock/dock-host-trigger","src/runtime/mascot-bond-core","src/runtime/mascot-bond-i18n",
            "src/runtime/mascot-codex-ui","src/runtime/mascot-hop-transition","src/runtime/mascot-winter-decor","src/runtime/holiday-snow-enhancer",
            "dual-mascot-rig","ripple-core","vial-core","vendor/effort-slider/upstream-client"})
            code.AppendLine(read("upstream/"+script+".js")).AppendLine(";");
        code.AppendLine("{const addEventListener=prismMode.listen;");
        foreach (var script in new[]{"surface","codex","studio","modules","dock"})
            code.AppendLine(read("ui/"+script+".js")).AppendLine(";");
        return code.AppendLine("}return true;}catch(error){window.prismDispose();throw error;}})()").ToString();
    }
}
