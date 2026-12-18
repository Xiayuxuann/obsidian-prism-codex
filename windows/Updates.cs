// Codex port update client added 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;

internal sealed class PrismRelease {
    const string Repo = "Xiayuxuann/obsidian-prism-codex";
    internal const string Project = "https://github.com/" + Repo;
    const string Api = "https://api.github.com/repos/" + Repo + "/releases/";
    const string Installer = "obsidian-prism-codex-installer.exe";
    const int MaxInstaller = 32 * 1024 * 1024;
    internal readonly string Tag;
    readonly long assetId;
    readonly int size;
    readonly string digest;
    internal string Notes { get { return Project + "/releases/tag/" + Tag; } }

    sealed class Metadata {
        public string tag_name { get; set; }
        public bool? draft { get; set; }
        public bool? prerelease { get; set; }
        public Asset[] assets { get; set; }
    }
    sealed class Asset {
        public string name { get; set; }
        public string state { get; set; }
        public long id { get; set; }
        public int size { get; set; }
        public string digest { get; set; }
    }
    PrismRelease(string tag, Asset asset) {
        Tag=tag; assetId=asset.id; size=asset.size; digest=asset.digest.Substring(7);
    }
    internal static PrismRelease Parse(string json, Version installed) {
        Metadata release;
        try { release=new JavaScriptSerializer { RecursionLimit=24 }.Deserialize<Metadata>(json); }
        catch (Exception ex) { throw new InvalidDataException("Invalid release",ex); }
        Version version;
        if (release==null || release.draft!=false || release.prerelease!=false ||
            !Regex.IsMatch(release.tag_name ?? "",@"\Av[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}\z") ||
            !Version.TryParse(release.tag_name.Substring(1),out version) || "v"+version!=release.tag_name)
            throw new InvalidDataException("Invalid release");
        if (version<=installed) return null;
        Asset installer=null;
        foreach (var asset in release.assets ?? new Asset[0]) {
            if (asset==null || asset.name!=Installer) continue;
            if (installer!=null || asset.state!="uploaded" || asset.id<=0 || asset.size<=0 || asset.size>MaxInstaller ||
                !Regex.IsMatch(asset.digest ?? "",@"\Asha256:[0-9a-fA-F]{64}\z")) throw new InvalidDataException("Invalid asset");
            installer=asset;
        }
        if (installer==null) throw new InvalidDataException("Missing asset");
        return new PrismRelease(release.tag_name,installer);
    }
    internal static bool AllowedRedirect(Uri uri) {
        return uri!=null && uri.IsAbsoluteUri && uri.Scheme==Uri.UriSchemeHttps && uri.IsDefaultPort &&
            uri.UserInfo.Length==0 && (uri.Host=="release-assets.githubusercontent.com" || uri.Host=="objects.githubusercontent.com");
    }
    static void Fetch(string url, bool download, Action<Stream> receive, CancellationToken cancel) {
        cancel.ThrowIfCancellationRequested();
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        using (var limit=CancellationTokenSource.CreateLinkedTokenSource(cancel)) {
            limit.CancelAfter(download ? 60000 : 15000);
            for (int hop=0;hop<=2;hop++) {
                limit.Token.ThrowIfCancellationRequested();
                var request=(HttpWebRequest)WebRequest.Create(url);
                request.UserAgent="obsidian-prism-codex";
                request.AllowAutoRedirect=false;
                request.Accept=download ? "application/octet-stream" : "application/vnd.github+json";
                request.Timeout=request.ReadWriteTimeout=15000;
                using (limit.Token.Register(request.Abort))
                using (var response=(HttpWebResponse)request.GetResponse()) {
                    int code=(int)response.StatusCode;
                    if (download && (code==302 || code==307)) {
                        Uri next;
                        if (!Uri.TryCreate(response.Headers["Location"],UriKind.Absolute,out next) || !AllowedRedirect(next))
                            throw new InvalidDataException("Unexpected redirect");
                        url=next.AbsoluteUri;
                        continue;
                    }
                    if (code!=200) throw new InvalidDataException("Unexpected response");
                    using (var input=response.GetResponseStream()) receive(input);
                    return;
                }
            }
            throw new InvalidDataException("Too many redirects");
        }
    }
    internal static int Copy(Stream input, Stream output, int maximum, Action<int> progress, CancellationToken cancel=default(CancellationToken)) {
        var buffer=new byte[32768];
        int n, total=0, last=0;
        while (true) {
            cancel.ThrowIfCancellationRequested();
            n=input.Read(buffer,0,buffer.Length);
            if (n==0) break;
            total+=n;
            if (total>maximum) throw new InvalidDataException("Unexpected length");
            output.Write(buffer,0,n);
            int percent=(int)(total*100L/maximum);
            if (progress!=null && percent>=last+2 && percent<100) { last=percent; progress(percent); }
        }
        return total;
    }
    internal static PrismRelease Check(Version installed) {
        using (var body=new MemoryStream()) {
            Fetch(Api+"latest",false,input=>Copy(input,body,512*1024,null),CancellationToken.None);
            return Parse(Encoding.UTF8.GetString(body.GetBuffer(),0,(int)body.Length),installed);
        }
    }
    internal void Download(Stream output, Action<int> progress, CancellationToken cancel=default(CancellationToken)) {
        Fetch(Api+"assets/"+assetId,true,input=>{
            if (Copy(input,output,size,progress,cancel)!=size) throw new InvalidDataException("Incomplete download");
        },cancel);
    }
    internal void Verify(Stream file) {
        using (var sha=SHA256.Create()) {
            if (file.Length!=size || !String.Equals(digest,BitConverter.ToString(sha.ComputeHash(file)).Replace("-",""),StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Checksum mismatch");
        }
    }

    // Preserve Windows' Internet zone checks for downloads launched through the shell.
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern SafeFileHandle CreateFile(string path,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
    internal static void MarkDownload(string path) {
        using (var handle=CreateFile(path+":Zone.Identifier",0x40000000,0,IntPtr.Zero,2,0,IntPtr.Zero)) {
            if (handle.IsInvalid) throw new IOException("Could not mark download");
            using (var zone=new FileStream(handle,FileAccess.Write)) {
                var mark=Encoding.ASCII.GetBytes("[ZoneTransfer]\r\nZoneId=3\r\n");
                zone.Write(mark,0,mark.Length);
            }
        }
    }
    static void Delete(string file) {
        try { File.Delete(file); } catch (IOException) {} catch (UnauthorizedAccessException) {}
    }
    internal static void Clean(string folder, DateTime started) {
        try {
            if ((File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0) return;
            foreach (var file in Directory.GetFiles(folder,"Prism-*.exe"))
                if (Regex.IsMatch(Path.GetFileName(file),@"\APrism-[0-9a-f]{32}\.exe\z") && File.GetCreationTimeUtc(file)<started) Delete(file);
        } catch (IOException) {} catch (UnauthorizedAccessException) {}
    }
    internal void VerifyInstaller(string path) {
        var info=FileVersionInfo.GetVersionInfo(path);
        if (info.FileVersion!=Tag.Substring(1)+".0" || info.FileDescription!="Obsidian Prism for Codex Setup")
            throw new InvalidDataException("Wrong installer version");
    }
    internal void Install(string folder, Action<int> progress, CancellationToken cancel, Action beginInstall) {
        cancel.ThrowIfCancellationRequested();
        Directory.CreateDirectory(folder);
        if ((File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0) throw new IOException("Unexpected link");
        string path=Path.Combine(folder,"Prism-"+Guid.NewGuid().ToString("N")+".exe");
        try {
            using (var dest=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None)) Download(dest,progress,cancel);
            cancel.ThrowIfCancellationRequested();
            MarkDownload(path);
            Process installer;
            // Deny writes and replacement from the final hash check through process creation.
            using (var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)) {
                Verify(file);
                VerifyInstaller(path);
                cancel.ThrowIfCancellationRequested();
                beginInstall();
                installer=Process.Start(new ProcessStartInfo(path,"--install --start") { UseShellExecute=true, WorkingDirectory=folder });
            }
            // Setup normally stops this process. If it exits first, show a retry action.
            using (installer) {
                if (installer==null || !installer.WaitForExit(45000) || installer.ExitCode!=0) throw new IOException("Setup failed");
            }
        } finally { Delete(path); }
    }
}
