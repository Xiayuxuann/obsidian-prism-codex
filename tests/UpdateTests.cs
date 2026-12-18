// Codex port release tests added 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class UpdateTests {
    static void Check(bool value) { if (!value) throw new Exception("Update assertion failed"); }
    static void Reject(Action action) {
        try { action(); } catch (InvalidDataException) { return; }
        throw new Exception("Invalid release accepted");
    }
    static PrismRelease Release(string tag="v0.10.0",bool draft=false,bool prerelease=false,
        string name="obsidian-prism-codex-installer.exe",int size=3,long id=45,string state="uploaded",
        string digest="sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",bool duplicate=false) {
        var asset=new { name,size,id,state,digest };
        var json=new JavaScriptSerializer().Serialize(new {tag_name=tag,draft,prerelease,assets=duplicate ? new[]{asset,asset}:new[]{asset}});
        return PrismRelease.Parse(json,new Version(0,9,5,0));
    }
    static void Test() {
        Check(Release("v0.9.5")==null && Release("v0.8.99")==null);
        Check(Release("v1.0.0").Tag=="v1.0.0");
        var release=Release();
        Check(release.Notes=="https://github.com/Xiayuxuann/obsidian-prism-codex/releases/tag/v0.10.0");
        foreach (string tag in new[]{null,"v1.0","v1.0.0.0","v01.0.0","v1.0.0-rc","v1.0.0/path","v1.0.0\n"}) Reject(()=>Release(tag));
        Reject(()=>Release(draft:true)); Reject(()=>Release(prerelease:true));
        Reject(()=>Release(name:"other.exe")); Reject(()=>Release(duplicate:true));
        Reject(()=>Release(size:0)); Reject(()=>Release(size:33554433));
        Reject(()=>Release(id:-1)); Reject(()=>Release(state:"new"));
        Reject(()=>Release(digest:null)); Reject(()=>Release(digest:"sha256:bad"));
        Reject(()=>PrismRelease.Parse("{",new Version(1,0)));
        Check(PrismRelease.AllowedRedirect(new Uri("https://release-assets.githubusercontent.com/asset")));
        foreach (var target in new[]{"file:///bad","http://objects.githubusercontent.com/","https://objects.githubusercontent.com.evil.example/",
            "https://bad@objects.githubusercontent.com/","https://release-assets.githubusercontent.com:8888/"})
            Check(!PrismRelease.AllowedRedirect(new Uri(target)));
        release.Verify(new MemoryStream(Encoding.ASCII.GetBytes("abc")));
        Reject(()=>release.Verify(new MemoryStream(Encoding.ASCII.GetBytes("abd"))));
        Reject(()=>release.Verify(new MemoryStream(new byte[2])));
        Reject(()=>PrismRelease.Copy(new MemoryStream(new byte[5]),Stream.Null,4,null));
        using (var stop=new CancellationTokenSource())
        using (var output=new MemoryStream()) {
            try {
                PrismRelease.Copy(new MemoryStream(new byte[100000]),output,100000,p=>stop.Cancel(),stop.Token);
                throw new Exception("Cancelled download completed");
            } catch (OperationCanceledException) { Check(output.Length>0 && output.Length<100000); }
            try {
                release.Install(Environment.CurrentDirectory,null,stop.Token,()=>{throw new Exception("Started after cancel");});
                throw new Exception("Cancelled installer launched");
            } catch (OperationCanceledException) { Check(Directory.GetFiles(".","Prism-*.exe").Length==0); }
        }
        int last=0;
        Check(PrismRelease.Copy(new MemoryStream(new byte[200000]),Stream.Null,200000,p=>{
            Check(p>last && p<100);last=p;
        })==200000 && last>0);
        string file=Path.GetFullPath("Prism-"+Guid.NewGuid().ToString("N")+".exe");
        File.WriteAllText(file,"fixture");
        PrismRelease.MarkDownload(file);
        File.WriteAllText("Prism-other.exe","fixture");
        PrismRelease.Clean(Path.GetDirectoryName(file),DateTime.MinValue);
        Check(File.Exists(file));
        PrismRelease.Clean(Path.GetDirectoryName(file),DateTime.MaxValue);
        Check(!File.Exists(file) && File.Exists("Prism-other.exe"));
    }
    static void Main(string[] args) {
        if (args.Length!=1 || args[0]!="--live") { Test(); return; }
        // Optional integration smoke check. Never execute the downloaded file.
        var release=PrismRelease.Check(new Version(0,0,0));
        Console.WriteLine(release.Notes);
        var path=Path.GetTempFileName();
        try {
            using (var file=File.OpenWrite(path)) release.Download(file,null);
            PrismRelease.MarkDownload(path);
            using (var file=File.OpenRead(path)) {
                release.Verify(file);
                release.VerifyInstaller(path);
                file.Position=0;
                using (var sha=SHA256.Create()) Console.WriteLine(BitConverter.ToString(sha.ComputeHash(file)).Replace("-",""));
            }
        } finally { File.Delete(path); }
        Check(PrismRelease.Check(new Version(release.Tag.Substring(1)))==null);
    }
}
