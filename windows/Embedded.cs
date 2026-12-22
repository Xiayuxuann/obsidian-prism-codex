// Codex renderer modified 2026-12-22 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management;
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
    const string Arguments="--remote-debugging-port=0 --remote-debugging-address=127.0.0.1";
    internal const int LeaseMs=12000;
    [ComImport,Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IActivationManager {
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string id,
            [MarshalAs(UnmanagedType.LPWStr)] string args,uint options,out uint pid);
    }
    internal static uint Launch() {
        var manager=Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")));
        try {
            uint pid;
            Marshal.ThrowExceptionForHR(((IActivationManager)manager).ActivateApplication(Family+"!App",Arguments,0,out pid));
            return pid;
        } finally { Marshal.FinalReleaseComObject(manager); }
    }
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern int GetPackageFamilyName(IntPtr process,ref uint length,StringBuilder name);
    internal static bool IsStoreApp(uint pid) {
        var name=new StringBuilder(256);
        uint length=(uint)name.Capacity;
        using (var app=Process.GetProcessById((int)pid))
            return GetPackageFamilyName(app.Handle,ref length,name)==0 && name.ToString()==Family;
    }
    internal static bool PrismLaunch(string exe,string command) {
        return !String.IsNullOrEmpty(exe) && String.Equals((command??"").Trim(),"\""+exe+"\" "+Arguments,StringComparison.OrdinalIgnoreCase);
    }
    // Called only for an explicit shortcut retry, never during sign-in startup.
    internal static bool CanRetry(uint pid) {
        try {
            if (!IsStoreApp(pid)) return false;
            using (var p=new ManagementObject("Win32_Process.Handle='"+pid+"'"))
                return PrismLaunch(p["ExecutablePath"] as string,p["CommandLine"] as string) && LoopbackPort(pid)!=0;
        } catch (Exception) {return false;}
    }
    [DllImport("iphlpapi.dll")]
    static extern uint GetExtendedTcpTable(IntPtr table,ref int size,bool order,int family,int kind,uint reserved);
    internal static int LoopbackPort(uint pid) {
        // Store builds may omit DevToolsActivePort. Never guess between multiple listeners.
        int size=0,port=0;
        if (pid==0 || GetExtendedTcpTable(IntPtr.Zero,ref size,false,2,3,0)!=122 || size<4 || size>16777216) return 0;
        var table=Marshal.AllocHGlobal(size);
        try {
            if (GetExtendedTcpTable(table,ref size,false,2,3,0)!=0) return 0;
            int count=Marshal.ReadInt32(table);
            if (count<0 || count>(size-4)/24) return 0;
            for (int i=0;i<count;i++) {
                int pos=4+i*24;
                if (Marshal.ReadInt32(table,pos+20)!=pid) continue;
                if (port!=0 || Marshal.ReadInt32(table,pos+4)!=0x0100007f) return 0;
                port=Marshal.ReadByte(table,pos+8)*256+Marshal.ReadByte(table,pos+9);
                if (port<1024) return 0;
            }
            return port;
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
    static string Target(uint pid) {
        int port=LoopbackPort(pid);
        if (port==0 || !IsStoreApp(pid)) return null;
        var req=(HttpWebRequest)WebRequest.Create("http://127.0.0.1:"+port+"/json/list");
        req.Proxy=null;req.AllowAutoRedirect=false;req.Timeout=800;req.ReadWriteTimeout=800;
        using (var res=(HttpWebResponse)req.GetResponse())
        using (var reader=new StreamReader(res.GetResponseStream())) {
            if (res.StatusCode!=HttpStatusCode.OK || res.ContentLength>1048576) return null;
            var targets=new JavaScriptSerializer().Deserialize<Map[]>(reader.ReadToEnd());
            var matches=targets.Where(t=>Allowed(Text(t,"type"),Text(t,"url"),Text(t,"webSocketDebuggerUrl"),port)).Take(2).ToList();
            if (matches.Count==1 && LoopbackPort(pid)==port) return Text(matches[0],"webSocketDebuggerUrl");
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
        while (Connected) {
            // Most replies fit in one frame. Only allocate a stream for fragmented messages.
            var segment=new ArraySegment<byte>(buffer);
            var item=await socket.ReceiveAsync(segment,cancel.Token);
            if (item.MessageType!=WebSocketMessageType.Text) throw new IOException();
            string payload;
            if (item.EndOfMessage) payload=Encoding.UTF8.GetString(buffer,0,item.Count);
            else using (var bytes=new MemoryStream()) {
                bytes.Write(buffer,0,item.Count);
                do {
                    item=await socket.ReceiveAsync(segment,cancel.Token);
                    if (item.MessageType!=WebSocketMessageType.Text || bytes.Length+item.Count>1048576) throw new IOException();
                    bytes.Write(buffer,0,item.Count);
                } while (!item.EndOfMessage);
                payload=Encoding.UTF8.GetString(bytes.GetBuffer(),0,(int)bytes.Length);
            }
            var reply=json.Deserialize<Map>(payload);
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
    internal async Task Connect(uint pid,string root,string prefs) {
        string target=null;
        for (int i=0;i<30 && target==null;i++) {
            try {target=await Task.Run(()=>Target(pid));}
            catch (IOException) {} catch (WebException) {}
            if (target==null) await Task.Delay(180,cancel.Token);
        }
        if (target==null) throw new InvalidOperationException("Codex page unavailable");
        socket.Options.Proxy=null;
        cancel.CancelAfter(12000);
        var endpoint=new Uri(target);
        await socket.ConnectAsync(endpoint,cancel.Token);
        if (LoopbackPort(pid)!=endpoint.Port || !IsStoreApp(pid)) throw new InvalidOperationException("Codex process changed");
        var tree=await Call("Page.getFrameTree",new {});
        var frame=(Map)((Map)tree["frameTree"])["frame"];
        if (!MainPage(Text(frame,"url"))) throw new InvalidOperationException("Not the Codex main page");
        var world=await Call("Page.createIsolatedWorld",new {frameId=frame["id"],worldName="ObsidianPrism.Codex"});
        context=(int)world["executionContextId"];
        var script=await Task.Run(()=>Bundle(root,prefs));
        // Only an overlapping upgrade needs the previous renderer's cleanup lease.
        cancel.CancelAfter(LeaseMs+12000);
        if (!Object.Equals(await Evaluate(script),true)) throw new InvalidOperationException("Prism mount failed");
        script=null;
        cancel.CancelAfter(Timeout.Infinite);
        // Bundle, escaped JSON and UTF-8 buffers are startup-only. An idle helper may
        // otherwise keep their large-object segments until the next full collection.
        if (GC.GetTotalMemory(false)>8*1024*1024)
            GC.Collect(GC.MaxGeneration,GCCollectionMode.Forced,false);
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
        code.Append("const prismMode=await mountPrism(").Append(assets).AppendLine(");if(!prismMode)return false;try{");
        foreach (var script in new[]{"vendor/prism-dock/dock-host-trigger","src/runtime/mascot-bond-core","src/runtime/mascot-bond-i18n",
            "src/runtime/mascot-codex-ui","src/runtime/mascot-hop-transition","src/runtime/mascot-winter-decor","src/runtime/holiday-snow-enhancer",
            "dual-mascot-rig","ripple-core","conv-aura"})
            code.AppendLine(read("upstream/"+script+".js")).AppendLine(";");
        code.AppendLine("prismMode.loadVial=()=>{").AppendLine(read("upstream/vial-core.js"))
            .AppendLine(";return window.__agVialCore;};");
        code.AppendLine("prismMode.loadEffort=()=>{").AppendLine(read("upstream/vendor/effort-slider/upstream-client.js"))
            .AppendLine(";return window.AntigravityCodexEffortSlider;};");
        code.AppendLine("{const addEventListener=prismMode.listen;");
        foreach (var script in new[]{"surface","codex","studio","modules","dock"})
            code.AppendLine(read("ui/"+script+".js")).AppendLine(";");
        return code.AppendLine("}return true;}catch(error){window.prismDispose();throw error;}})()").ToString();
    }
}
