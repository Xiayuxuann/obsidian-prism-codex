// Isolated installer transaction tests modified 2026-12-22 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal static class SetupTests {
    static void Check(bool value) { if (!value) throw new Exception("Incorrect setup transaction"); }
    static string ShortcutIcon(string path,string set=null) {
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link=shell.CreateShortcut(path);
        try {
            Check((string)link.Arguments=="--launch");
            if (set!=null) {link.IconLocation=set;link.Save();}
            return (string)link.IconLocation;
        } finally {
            Marshal.FinalReleaseComObject(link);
            Marshal.FinalReleaseComObject(shell);
        }
    }
    static void Preflight() {
        const string package="OpenAI.Codex_26.1212.5555.0_x64__2p2nqsd0c76g0";
        Check(Setup.CodexPackage(package));
        Check(!Setup.CodexPackage(package.Replace("x64","arm64")));
        Check(!Setup.CodexPackage(package.Replace("Codex_","Codex_other_")));
        Check(!Setup.CodexPackage(package+".backup"));
        Check(!Setup.CodexPackage(package.Replace(".5555.",".wrong.")));
        Check(Setup.InstallArgs(new[]{"--install"}) && Setup.InstallArgs(new[]{"--install","--start"}));
        foreach (var flag in new[]{"--startup","--no-startup","--overlay","--verify","--launch"})
            Check(!Setup.InstallArgs(new[]{"--install",flag}));
        var command="\""+Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            ".gemini","config","plugins","obsidian-prism","Prism.Windows","Prism.Windows.exe")+"\"";
        Check(Setup.OwnLogin(command) && !Setup.OwnLogin(command+" --other") && !Setup.OwnLogin(null) && !Setup.OwnLogin(123));
    }
    static void FirstLaunch() {
        string folder=Path.GetFullPath("isolated/Prism.Windows"),link=Path.GetFullPath("isolated/ChatGPT(Prism).lnk");
        string legacy=Path.GetFullPath("isolated/Codex (Prism).lnk");
        string app=Path.Combine(folder,"Prism.Windows.exe"),old=Path.Combine(folder,"WebView2Loader.dll");
        string data=Directory.CreateDirectory("isolated/Prism.Data").FullName;
        var prefs=Path.Combine(data,"overlay-preferences.json");
        File.WriteAllText(prefs,"unchanged");
        using (var buffer=new MemoryStream()) {
            using (var zip=new ZipArchive(buffer,ZipArchiveMode.Create,true)) {
                using (var file=zip.CreateEntry("Prism.Windows.exe").Open())
                using (var input=File.OpenRead(Application.ExecutablePath)) input.CopyTo(file);
                using (var file=zip.CreateEntry("ui/index.html").Open()) file.WriteByte(42);
            }
            buffer.Position=0;
            using (var zip=new ZipArchive(buffer,ZipArchiveMode.Read)) {
                int stops=0;
                Action<bool,bool> deploy=(remove,fail)=>Setup.DeployPayload(zip,folder,link,null,remove,()=>stops++,()=>{
                    if (fail) throw new IOException("Simulated migration failure");
                });
                Setup.ShortcutAt(link,app+".other",ShortcutAction.Add);
                try {deploy(false,false);Check(false);} catch (IOException) {}
                Check(stops==0 && !File.Exists(app) && !Setup.Inspect(folder,link,true).Ready);
                Setup.ShortcutAt(link,app+".other",ShortcutAction.Remove);
                try {deploy(false,true);Check(false);} catch (IOException) {}
                Check(!File.Exists(link) && !File.Exists(app));
                deploy(false,false);
                Check(Setup.Inspect(folder,link,true).HasShortcut && File.Exists(app));
                File.Move(link,legacy);
                string custom=Path.GetFullPath("custom.ico")+",0";
                ShortcutIcon(legacy,custom);
                File.WriteAllText(old,"old runtime");
                File.WriteAllText(app,"previous");
                try {deploy(false,true);Check(false);} catch (IOException) {}
                Check(!File.Exists(link) && File.ReadAllText(old)=="old runtime" && File.ReadAllText(app)=="previous");
                Check(ShortcutIcon(legacy)==custom);
                deploy(false,false);
                Check(Setup.Inspect(folder,link,true).HasShortcut && !File.Exists(old));
                Check(!File.Exists(legacy) && ShortcutIcon(link)==custom);
                Setup.ShortcutAt(legacy,app+".other",ShortcutAction.Add);
                File.Delete(app);
                Check(Setup.Inspect(folder,link,false).CanRemove);
                deploy(false,false);
                Check(File.Exists(app) && Setup.Inspect(folder,link,true).HasShortcut);
                deploy(true,false);
                Check(Setup.ShortcutAt(legacy,app+".other",ShortcutAction.Inspect));
                Setup.ShortcutAt(legacy,app+".other",ShortcutAction.Remove);
                Setup.ShortcutAt(legacy,app,ShortcutAction.Add);
                deploy(true,false);
                Check(!File.Exists(legacy));
                Check(!File.Exists(link) && !File.Exists(app) && File.ReadAllText(prefs)=="unchanged");
                Check(!File.Exists(Path.Combine(data,"embedded-consent-v1")));
            }
        }
    }
    static void InstallerControls() {
        foreach (bool codex in new[]{false,true}) using (var ui=Setup.CreateInstaller(new Setup.SetupState {Codex=codex})) {
            Check(ui.Controls["install"].Enabled==codex && ui.Controls["launch"]==null && !ui.Controls["remove"].Enabled);
            foreach (Control control in ui.Controls) Check(!(control is CheckBox) && control.Name!="webview");
            var lang=(ComboBox)ui.Controls["language"];
            lang.SelectedIndex=1;Check(ui.Controls["install"].Text=="Install Prism");
            lang.SelectedIndex=0;Check(ui.Controls["install"].Text=="安装 Prism");
        }
        using (var ui=Setup.CreateInstaller(new Setup.SetupState {Codex=true,NameTaken=true,CanRemove=true}))
            Check(!ui.Controls["install"].Enabled && ui.Controls["remove"].Enabled);
    }
    [STAThread] static void Main() {
        Application.EnableVisualStyles();
        Preflight();
        FirstLaunch();
        InstallerControls();
        string link=Path.GetFullPath("ChatGPT(Prism).lnk"),app=Path.GetFullPath("Prism.Windows.exe");
        Setup.ShortcutAt(link,app,ShortcutAction.Refresh);
        Check(!File.Exists(link));
        Setup.ShortcutAt(link,app,ShortcutAction.Add);
        Check(File.Exists(link));
        Check(Setup.ShortcutAt(link,app,ShortcutAction.Inspect));
        Check(!Setup.ShortcutAt(link,app+".other",ShortcutAction.Inspect));
        Check(String.Equals(ShortcutIcon(link),app+",0",StringComparison.OrdinalIgnoreCase));
        ShortcutIcon(link,",0");
        Setup.ShortcutAt(link,app+".another",ShortcutAction.Refresh);
        Check(ShortcutIcon(link)==",0");
        Setup.ShortcutAt(link,app,ShortcutAction.Refresh);
        Check(String.Equals(ShortcutIcon(link),app+",0",StringComparison.OrdinalIgnoreCase));
        string hostIcon=Path.GetFullPath("assets/chatgpt.ico");
        Directory.CreateDirectory(Path.GetDirectoryName(hostIcon));
        File.Copy(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","..","assets","logo.ico"),hostIcon);
        Setup.ShortcutAt(link,app,ShortcutAction.Refresh);
        Check(String.Equals(ShortcutIcon(link),hostIcon+",0",StringComparison.OrdinalIgnoreCase));
        Setup.ShortcutAt(link,app,ShortcutAction.Remove);
        Setup.ShortcutAt(link,app,ShortcutAction.Add);
        Check(String.Equals(ShortcutIcon(link),hostIcon+",0",StringComparison.OrdinalIgnoreCase));
        File.Delete(hostIcon);
        Setup.ShortcutAt(link,app,ShortcutAction.Refresh);
        Check(String.Equals(ShortcutIcon(link),app+",0",StringComparison.OrdinalIgnoreCase));
        string custom=Path.GetFullPath("custom.ico")+",0";
        ShortcutIcon(link,custom);
        Setup.ShortcutAt(link,app,ShortcutAction.Refresh);
        Check(String.Equals(ShortcutIcon(link),custom,StringComparison.OrdinalIgnoreCase));
        Setup.ShortcutAt(link,app,ShortcutAction.Add);
        Check(String.Equals(ShortcutIcon(link),custom,StringComparison.OrdinalIgnoreCase));
        Setup.ShortcutAt(link,app+".another",ShortcutAction.Remove);
        Check(File.Exists(link));
        bool refused=false;
        try { Setup.ShortcutAt(link,app+".another",ShortcutAction.Add); } catch (IOException) {refused=true;}
        Check(refused);
        Setup.ShortcutAt(link,app,ShortcutAction.Remove);
        Check(!File.Exists(link));
        var files=new List<string> {Path.GetFullPath("old.dat"),Path.GetFullPath("new.dat")};
        string temp=Directory.CreateDirectory("staged").FullName;
        File.WriteAllText(files[0],"previous");
        File.WriteAllText("prefs.dat","unchanged");
        using (var buffer=new MemoryStream()) {
            using (var zip=new ZipArchive(buffer,ZipArchiveMode.Create,true))
                using (var writer=new StreamWriter(zip.CreateEntry("old.dat").Open())) writer.Write("previous");
            buffer.Position=0;
            using (var zip=new ZipArchive(buffer,ZipArchiveMode.Read)) {
                Check(!Setup.MissingPayload(zip,Path.GetFullPath));
                File.Delete(files[0]);
                Check(Setup.MissingPayload(zip,Path.GetFullPath));
                File.WriteAllText(files[0],"bad");
                Check(Setup.MissingPayload(zip,Path.GetFullPath));
                File.WriteAllText(files[0],"previous");
            }
        }
        foreach (var fail in new[]{true,false}) {
            bool keep=false;
            File.WriteAllText(Path.Combine(temp,"0.new"),"upgrade");
            File.WriteAllText(Path.Combine(temp,"1.new"),"extra");
            try {
                Setup.ApplyFiles(files,temp,files.Count,()=>{
                    Check(File.ReadAllText(files[0])=="upgrade" && File.ReadAllText(files[1])=="extra");
                    Check(File.ReadAllText(Path.Combine(temp,"0.old"))=="previous");
                    if (fail) throw new IOException("Simulated activation failure");
                },ref keep);
                Check(!fail);
            } catch (IOException) { Check(fail); }
            Check(!keep && File.ReadAllText(files[0])==(fail ? "previous":"upgrade"));
            Check(File.Exists(files[1])!=fail && File.ReadAllText("prefs.dat")=="unchanged");
        }
    }
}
