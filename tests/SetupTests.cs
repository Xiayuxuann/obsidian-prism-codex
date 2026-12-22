// Isolated installer transaction tests added 2026-12-18 by Xiayuxuann. GPL-3.0-only.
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
        foreach (string value in new[]{null,"","0.0.0.0","broken"}) Check(!Setup.ValidRuntime(value));
        Check(Setup.ValidRuntime("159.0.4402.70"));

        string folder=Path.GetFullPath("mock-install"),link=Path.GetFullPath("existing.lnk");
        var fresh=Setup.Inspect(folder,link,true,true);
        Check(fresh.Ready && fresh.SuggestShortcut && !fresh.CanRemove && !fresh.Installed);
        Check(fresh.InitialMode(true)==true && fresh.InitialMode(false)==false);
        File.WriteAllText(link,"foreign");
        Check(!Setup.Inspect(folder,link,true,true).SuggestShortcut);
        File.Delete(link);
        Directory.CreateDirectory(folder);
        var program=Path.Combine(folder,"Prism.Windows.exe");
        File.WriteAllText(program,"fixture");
        Check(!Setup.Inspect(folder,link,true,true).CanRemove);
        var policy=new LaunchPolicy(Path.Combine(Path.GetDirectoryName(folder),"Prism.Data"));
        Check(policy.ShouldStart(false) && policy.ShouldStart(true));
        policy.SetShortcutOnly(true);
        Check(!policy.ShouldStart(false) && policy.ShouldStart(true));
        var repair=Setup.Inspect(folder,link,true,true);
        Check(repair.ShortcutOnly);
        Check(!File.Exists(Path.Combine("Prism.Data","embedded-consent-v1")));
        policy.SetShortcutOnly(false);
        Check(!Setup.Inspect(folder,link,true,true).ShortcutOnly && policy.ShouldStart(false));
        File.WriteAllText(Path.Combine(folder,".prism-codex-managed"),"Xiayuxuann/obsidian-prism-codex");
        var upgrade=Setup.Inspect(folder,link,true,true);
        Check(upgrade.Installed && upgrade.CanRemove && !upgrade.SuggestShortcut);
        Check(upgrade.InitialMode(true)==null && upgrade.InitialMode(false)==null);
        foreach (var state in new[]{Setup.Inspect(folder,link,false,true),Setup.Inspect(folder,link,true,false)})
            Check(!state.Ready && state.CanRemove);
        File.Delete(program);
        File.WriteAllText(Path.Combine(folder,"WebView2Loader.dll"),"fixture");
        var damaged=Setup.Inspect(folder,link,false,false);
        Check(!damaged.Installed && damaged.CanRemove && !damaged.SuggestShortcut);
        Check(damaged.InitialMode(true)==null);
        File.Delete(Path.Combine(folder,"WebView2Loader.dll"));
        Check(!Setup.Inspect(folder,link,true,true).CanRemove);
    }
    static void FirstLaunch() {
        string folder=Directory.CreateDirectory("first-run").FullName;
        string link=Path.Combine(folder,"Prism.lnk"), program=Path.Combine(folder,"Prism.Windows.exe");
        var policy=new LaunchPolicy(folder);
        bool activated=false;
        try {
            Setup.WithInitialMode(true,policy,link,program,()=>{
                Check(policy.ShortcutOnly && Setup.ShortcutAt(link,program,ShortcutAction.Inspect));
                throw new IOException("Simulated sign-in preference failure");
            });
            Check(false);
        } catch (IOException) {}
        Check(!File.Exists(link) && !policy.ShortcutOnly);
        Setup.ShortcutAt(link,program+".foreign",ShortcutAction.Add);
        try {
            Setup.WithInitialMode(true,policy,link,program,()=>activated=true);
            Check(false);
        } catch (IOException) {}
        Check(!activated && !policy.ShortcutOnly && Setup.ShortcutAt(link,program+".foreign",ShortcutAction.Inspect));
        Setup.ShortcutAt(link,program+".foreign",ShortcutAction.Remove);
        Setup.WithInitialMode(true,policy,link,program,()=>activated=true);
        Check(activated && policy.ShortcutOnly && !policy.ShouldStart(false) && policy.ShouldStart(true));
        Check(Setup.ShortcutAt(link,program,ShortcutAction.Inspect));
        Check(!File.Exists(Path.Combine(folder,"embedded-consent-v1")));
        Setup.WithInitialMode(null,policy,link,program,()=>Check(policy.ShortcutOnly));
        Setup.ShortcutAt(link,program,ShortcutAction.Remove);
        Setup.WithInitialMode(false,policy,link,program,()=>Check(!policy.ShortcutOnly));
        Setup.WithInitialMode(null,policy,link,program,()=>Check(!policy.ShortcutOnly));
        Check(!File.Exists(link));
    }
    static void InstallerControls() {
        foreach (var state in new[]{new Setup.SetupState {Codex=true,WebView=true},
            new Setup.SetupState {Codex=true,WebView=true,Installed=true,CanRemove=true,LocalVersion=new Version(0,1,7,0)},
            new Setup.SetupState {Codex=true,WebView=true,Installed=true,CanRemove=true,LocalVersion=new Version(0,1,8,0)},
            new Setup.SetupState {Codex=true,WebView=true,Installed=true,CanRemove=true,HasShortcut=true,NameTaken=true,ShortcutOnly=true,LocalVersion=new Version(0,1,8,0)},
            new Setup.SetupState {Codex=true,WebView=true,NameTaken=true},
            new Setup.SetupState {Codex=false,WebView=true,CanRemove=true},
            new Setup.SetupState {Codex=true,WebView=false}}) {
            using (var form=Setup.CreateInstaller(state)) {
                form.ShowInTaskbar=false;
                form.Opacity=0;
                form.Show();
                foreach (int index in new[]{0,1}) {
                    ((ComboBox)form.Controls["language"]).SelectedIndex=index;
                    Check(form.Controls["install"].Enabled==state.Ready);
                    if (state.ShortcutOnly) {
                        var restore=form.Controls["launch"];
                        Check(restore.Visible && restore.Enabled && !form.Controls["login"].Enabled);
                        Check(restore.Text.Contains(index==0?"兼容":"overlay"));
                    }
                    Check(form.Controls["remove"].Visible==state.CanRemove);
                    Check(form.Controls["recheck"].Visible!=state.Ready);
                    Check(form.Controls["codex"].Enabled!=state.Codex);
                    Check(form.Controls["webview"].Enabled!=state.WebView);
                    Check(((CheckBox)form.Controls["create"]).Checked==state.SuggestShortcut);
                    bool supported=state.LocalVersion!=null && state.LocalVersion>=new Version(0,1,8,0);
                    Check(form.Controls["create"].Visible==(!supported && !state.NameTaken));
                    Check(form.Controls["shortcut"].Visible==(supported && !state.NameTaken));
                    string action=state.Installed ? (index==0?"更新 / 修复":"Update / repair") : state.SuggestShortcut ? (index==0?"安装 Prism":"Install Prism") : (index==0?"安装并启动":"Install and start");
                    Check(form.Controls["install"].Text==action);
                    if (state.SuggestShortcut) {
                        var create=(CheckBox)form.Controls["create"];
                        Check(!form.Controls["login"].Enabled && create.Text.Contains(index==0?"内嵌":"Embedded"));
                        create.Checked=false;
                        Check(form.Controls["login"].Enabled==state.Ready);
                        Check(form.Controls["install"].Text==(index==0?"安装并启动":"Install and start"));
                        create.Checked=true;
                        Check(!form.Controls["login"].Enabled);
                    }
                    foreach (Control control in form.Controls) if (control.Visible) Check(form.ClientRectangle.Contains(control.Bounds));
                }
            }
        }
    }
    [STAThread] static void Main() {
        Application.EnableVisualStyles();
        Preflight();
        FirstLaunch();
        InstallerControls();
        string link=Path.GetFullPath("Codex (Prism).lnk"),app=Path.GetFullPath("Prism.Windows.exe");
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
            bool keep=false, stopped=false;
            File.WriteAllText(Path.Combine(temp,"0.new"),"upgrade");
            File.WriteAllText(Path.Combine(temp,"1.new"),"extra");
            try {
                Setup.ApplyFiles(files,temp,false,()=>{
                    Check(File.ReadAllText(files[0])=="upgrade" && File.ReadAllText(files[1])=="extra");
                    Check(File.ReadAllText(Path.Combine(temp,"0.old"))=="previous");
                    if (fail) throw new IOException("Simulated startup failure");
                },()=>stopped=true,ref keep);
                Check(!fail);
            } catch (IOException) { Check(fail && stopped); }
            Check(!keep && File.ReadAllText(files[0])==(fail ? "previous":"upgrade"));
            Check(File.Exists(files[1])!=fail && File.ReadAllText("prefs.dat")=="unchanged");
        }
    }
}
