// Windows installer for the independent Codex port, 2026-12-15. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Obsidian Prism for Codex Setup")]
[assembly: AssemblyProduct("Prism for Codex - Community Port")]
[assembly: AssemblyVersion("0.1.0.0")]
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
    static readonly bool Chinese = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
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
        var ui = new Form { Text=Name, AutoScaleDimensions=new SizeF(96,96), AutoScaleMode=AutoScaleMode.Dpi, ClientSize=new Size(540,290), FormBorderStyle=FormBorderStyle.FixedDialog, MaximizeBox=false, StartPosition=FormStartPosition.CenterScreen, Font=new Font("Segoe UI",10) };
        var title = new Label { Left=22,Top=15,Width=500,Height=35,Text=Name,Font=new Font("Segoe UI",16,FontStyle.Bold) };
        var info = new Label { Left=23,Top=59,Width=492,Height=74,Text=L("Windows 独立社区移植版  ·  GPL-3.0-only\n原作 Obsidian Prism  ·  RMvdesi 与上游贡献者\n","Windows community port  ·  GPL-3.0-only\nBased on Obsidian Prism by RMvdesi and contributors\n")+"https://github.com/RMvdesi/obsidian-prism" };
        var path = new TextBox { Left=24,Top=135,Width=490,ReadOnly=true,Text=Path.GetDirectoryName(Folder) };
        var source = new Label { Left=24,Top=165,Width=492,Height=25,Text="https://github.com/"+Signature };
        var login = new CheckBox { Left=24,Top=190,Width=492,Height=27,Checked=StartsAtLogin(),Text=L("登录 Windows 时启动 Prism，自动跟随 Codex", "Start Prism at sign-in and follow Codex automatically") };
        var install = new Button { Left=349, Top=224, Width=165, Height=38, Text=File.Exists(Program)?L("更新 / 修复","Update / repair"):L("安装","Install") };
        var remove = new Button { Left=24, Top=224, Width=125, Height=38, Text=L("卸载","Uninstall"), Enabled=File.Exists(Program) };
        var launch = new Button { Left=165,Top=224,Width=165,Height=38,Text=L("启动 Prism","Start Prism"),Enabled=File.Exists(Program) };
        launch.Click+=(s,e)=>{ Process.Start(Program);ui.Close(); };
        EventHandler action=(sender,evt)=>{
            install.Enabled=remove.Enabled=launch.Enabled=false;
            try {
                Deploy(sender==remove,login.Checked);
                if (sender!=remove) Process.Start(Program);
                login.Checked=StartsAtLogin();
                source.Text=sender==remove?L("已卸载。保留个人偏好。","Uninstalled. Preferences preserved."):L("安装完成。正常打开 Codex 即可。","Installed. Open Codex as usual.");
            } catch(Exception ex) { MessageBox.Show(ui,ex.Message,Name); }
            install.Enabled=true; remove.Enabled=launch.Enabled=File.Exists(Program);
        };
        install.Click+=action;remove.Click+=action;
        ui.Controls.AddRange(new Control[]{title,info,path,source,login,install,remove,launch});
        Application.Run(ui);
    }
}
