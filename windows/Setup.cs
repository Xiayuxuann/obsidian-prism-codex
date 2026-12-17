// Codex Windows installer modified 2026-12-17 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Obsidian Prism for Codex Setup")]
[assembly: AssemblyProduct("Prism for Codex - Community Port")]
[assembly: AssemblyVersion("0.1.1.0")]
[assembly: AssemblyCopyright("2026 Xiayuxuann. Based on Obsidian Prism by RMvdesi and contributors. GPL-3.0-only.")]

internal static class Setup {
    const string Name = "Obsidian Prism for Codex";
    const string Instance = @"Local\ObsidianPrism.Codex";
    const string Signature = "Xiayuxuann/obsidian-prism-codex";
    static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".gemini", "config", "plugins", "obsidian-prism", "Prism.Windows");
    static readonly string Program = Path.Combine(Folder, "Prism.Windows.exe");
    static readonly string Marker = Path.Combine(Folder, ".prism-codex-managed");
    const string LoginKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    static readonly string LoginCommand = "\"" + Program + "\"";
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr window);
    static bool StartsAtLogin() {
        using (var key = Registry.CurrentUser.OpenSubKey(LoginKey))
            return key != null && String.Equals(key.GetValue(Name) as string, LoginCommand, StringComparison.OrdinalIgnoreCase);
    }
    static void SetLogin(bool enabled) {
        using (var key = Registry.CurrentUser.CreateSubKey(LoginKey)) {
            object existing = key.GetValue(Name);
            if (existing != null && !String.Equals(existing as string,LoginCommand,StringComparison.OrdinalIgnoreCase)) {
                if (enabled) throw new IOException("Startup entry already belongs to another application.");
                return;
            }
            if (enabled) key.SetValue(Name,LoginCommand);
            else key.DeleteValue(Name,false);
        }
    }
    static bool Chinese = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
    static string L(string zh, string en) { return Chinese ? zh : en; }
    static void Stop() {
        // The named mutex goes away before Windows finishes unloading the DLLs.
        EventWaitHandle e;
        if (EventWaitHandle.TryOpenExisting(Instance + ".Stop", out e)) using(e) e.Set();
        foreach (var process in Process.GetProcessesByName("Prism.Windows")) using (process) {
            try {
                if (String.Equals(process.MainModule.FileName,Program,StringComparison.OrdinalIgnoreCase) && !process.WaitForExit(10000))
                    throw new IOException("Prism is still running");
            } catch (InvalidOperationException) { /* already exited */ }
              catch (System.ComponentModel.Win32Exception) { /* other user or already exited */ }
        }
    }
    static string Destination(ZipArchiveEntry entry) {
        var file = Path.GetFullPath(Path.Combine(Folder,entry.FullName));
        if (!file.StartsWith(Folder + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new IOException("Invalid path");
        for (var dir=Path.GetDirectoryName(file); dir!=Path.GetDirectoryName(Folder); dir=Path.GetDirectoryName(dir)) {
            if (Directory.Exists(dir) && (File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0) throw new IOException("Unexpected link");
        }
        if (File.Exists(file) && (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) throw new IOException("Unexpected link");
        return file;
    }
    static void Deploy(bool remove, bool startup) {
        if (Directory.Exists(Folder) && (!File.Exists(Marker) || File.ReadAllText(Marker) != Signature)) throw new IOException("Unmanaged folder: " + Folder);
        if (remove && !Directory.Exists(Folder)) { SetLogin(false); return; }
        using(var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("prism.zip"))
        using(var zip = new ZipArchive(stream, ZipArchiveMode.Read)) {
            foreach(var entry in zip.Entries) Destination(entry);
            Stop();
            if (!remove) {
                Directory.CreateDirectory(Folder);
                File.WriteAllText(Marker,Signature);
            }
            foreach(var entry in zip.Entries) {
                if (entry.Name.Length == 0) continue;
                var file = Destination(entry);
                if (remove) File.Delete(file);
                else {
                    Directory.CreateDirectory(Path.GetDirectoryName(file));
                    entry.ExtractToFile(file,true);
                }
            }
            SetLogin(!remove && startup);
        }
    }
    [STAThread] static int Main(string[] args) {
        bool cli = args.Length > 0;
        try {
            bool first;
            using(var mutex = new Mutex(true,Instance+".Setup",out first)) {
                if (!first) return 2;
                if (cli) {
                    if (args[0] != "--install" && args[0] != "--uninstall") return 3;
                    var login = Array.IndexOf(args,"--startup")>=0 || (Array.IndexOf(args,"--no-startup")<0 && StartsAtLogin());
                    Deploy(args[0]=="--uninstall", login);
                    return 0;
                }
                ShowInstaller();
                return 0;
            }
        } catch(Exception ex) { if (!cli) MessageBox.Show(ex.Message,Name); else Console.Error.WriteLine(ex.Message);return 1; }
    }
    static void ShowInstaller() {
        Application.EnableVisualStyles();
        var version=Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
        var ui = new Form { Text=Name+"  v"+version, Font=new Font("Segoe UI",10), AutoScaleDimensions=new SizeF(96,96), AutoScaleMode=AutoScaleMode.Dpi, ClientSize=new Size(554,354), FormBorderStyle=FormBorderStyle.FixedDialog, MaximizeBox=false, StartPosition=FormStartPosition.CenterScreen };
        var title = new Label { Left=20,Top=16,Width=378,Height=36,Text=Name,Font=new Font("Segoe UI",16,FontStyle.Bold) };
        var language = new ComboBox { Left=404,Top=20,Width=126,DropDownStyle=ComboBoxStyle.DropDownList };
        language.Items.AddRange(new object[]{"简体中文","English"});
        language.SelectedIndex=Chinese?0:1;
        var info = new Label { Left=22,Top=58,Width=510,Height=64 };
        var source = new Label { Left=22,Top=122,Width=510,Height=23,Text="https://github.com/"+Signature };
        var path = new TextBox { Left=24,Top=152,Width=506,ReadOnly=true,Text=Path.GetDirectoryName(Folder) };
        var login = new CheckBox { Left=24,Top=186,Width=506,Height=28,Checked=StartsAtLogin() };
        var status = new Label { Left=22,Top=227,Width=510,Height=56 };
        var install = new Button { Left=348,Top=292,Width=182,Height=39 };
        var remove = new Button { Left=24,Top=292,Width=125,Height=39 };
        var launch = new Button { Left=161,Top=292,Width=175,Height=39 };
        bool busy=false;
        string result=null;
        Action render=()=>{
            bool installed=File.Exists(Program);
            language.AccessibleName=L("安装器语言","Installer language");
            info.Text=L("Windows 独立社区移植版  ·  GPL-3.0-only\n原作 Obsidian Prism  ·  RMvdesi 与上游贡献者\n","Windows community port  ·  GPL-3.0-only\nBased on Obsidian Prism by RMvdesi and contributors\n")+"https://github.com/RMvdesi/obsidian-prism";
            path.AccessibleName=L("安装位置","Installation folder");
            login.Text=L("登录 Windows 时启动 Prism，自动跟随 Codex","Start Prism at sign-in and follow Codex automatically");
            install.Text=installed?L("更新 / 修复","Update / repair"):L("安装并启动","Install and start");
            remove.Text=L("卸载","Uninstall"); launch.Text=L("启动 Prism","Start Prism");
            install.Enabled=login.Enabled=language.Enabled=!busy;
            remove.Enabled=launch.Enabled=!busy && installed;
            switch(result) {
                case "busy":status.Text=L("正在处理，请稍候…","Working, please wait…");break;
                case "removed":status.Text=L("已卸载，个人偏好已保留。","Uninstalled. Your preferences were kept.");break;
                case "attached":status.Text=L("Prism 已启动并连接到 Codex。","Prism is running and connected to Codex.");break;
                case "waiting":status.Text=L("Prism 已启动，正在等待 Codex。请照常打开 Codex。","Prism is waiting for Codex. Open Codex as usual.");break;
                case "failed":status.Text=L("未确认 Prism 已连接。请检查 Codex 和 WebView2 运行时，再尝试修复。","Connection unconfirmed. Check Codex and WebView2 Runtime, then try repair.");break;
                default:
                    status.Text=L("安装包 ","Installer ")+"v"+version;
                    if (installed) status.Text+=L("    已安装 ","    Installed ")+"v"+FileVersionInfo.GetVersionInfo(Program).FileVersion+"\n"+L("更新将保留个人偏好和壁纸。","Updates keep your preferences and wallpaper.");
                    break;
            }
        };
        language.SelectedIndexChanged+=(s,e)=>{ Chinese=language.SelectedIndex==0;render(); };
        var refresh=new System.Windows.Forms.Timer { Interval=900 };
        refresh.Tick+=(s,e)=>{
            if (busy) return;
            var next=RuntimeStatus();
            if (next!=null && next!=result) { result=next;render(); }
        };
        ui.FormClosed+=(s,e)=>refresh.Dispose();
        ui.FormClosing+=(s,e)=>{ if (busy && e.CloseReason==CloseReason.UserClosing) e.Cancel=true; };
        EventHandler action=async (sender,evt)=>{
            bool uninstall=sender==remove, startup=login.Checked;
            if (uninstall && MessageBox.Show(ui,L("卸载 Prism 并保留个人偏好？","Uninstall Prism and keep your preferences?"),Name,MessageBoxButtons.OKCancel)!=DialogResult.OK) return;
            refresh.Stop(); busy=true; result="busy"; render();
            try {
                if (sender!=launch) await Task.Run(()=>Deploy(uninstall,startup));
                if (uninstall) result="removed";
                else {
                    using (Process.Start(Program)) {}
                    result=await Task.Run((Func<string>)StartupStatus);
                    refresh.Start();
                }
                login.Checked=StartsAtLogin();
            } catch(Exception ex) { result=null; MessageBox.Show(ui,ex.Message,Name); }
            finally { busy=false;render(); }
        };
        install.Click+=action; remove.Click+=action; launch.Click+=action;
        ui.Controls.AddRange(new Control[]{title,language,info,path,source,login,status,install,remove,launch});
        ui.AcceptButton=install;
        render();
        Application.Run(ui);
    }
    static string StartupStatus() {
        for (int i=0;i<40;i++) {
            Thread.Sleep(150);
            var current=RuntimeStatus();
            if (current=="attached" || (current=="waiting" && i>=20)) return current;
        }
        return "failed";
    }
    static string RuntimeStatus() {
        EventWaitHandle handle;
        if (!EventWaitHandle.TryOpenExisting(Instance+".Stop",out handle)) return "failed";
        handle.Dispose();
        try {
            string line=File.ReadAllText(Path.Combine(Path.GetDirectoryName(Folder),"Prism.Data","status.txt"));
            var match=System.Text.RegularExpressions.Regex.Match(line,@" Ready child=(\d+) parent=(\d+)");
            if (match.Success && GetParent(new IntPtr(Int64.Parse(match.Groups[1].Value))).ToInt64()==Int64.Parse(match.Groups[2].Value)) return "attached";
            if (line.EndsWith(" Waiting for Codex")) return "waiting";
        } catch (IOException) { /* The runtime is updating its status. */ }
        return null;
    }
}
