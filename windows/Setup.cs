// Codex Windows installer modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Collections.Generic;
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
[assembly: AssemblyVersion("0.1.8.0")]
[assembly: AssemblyCopyright("2026 Xiayuxuann. Based on Obsidian Prism by RMvdesi and contributors. GPL-3.0-only.")]

internal enum ShortcutAction { Add, Refresh, Remove }

internal static class Setup {
    const string Name = "Obsidian Prism for Codex";
    const string Instance = @"Local\ObsidianPrism.Codex";
    const string Signature = "Xiayuxuann/obsidian-prism-codex";
    static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".gemini", "config", "plugins", "obsidian-prism", "Prism.Windows");
    static readonly string Program = Path.Combine(Folder, "Prism.Windows.exe");
    static readonly string Marker = Path.Combine(Folder, ".prism-codex-managed");
    static readonly string Shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Codex (Prism).lnk");
    const string IconFile = @"assets\chatgpt.ico";
    // Keep the shortcut independent of versioned WindowsApps paths. Never ship host artwork.
    static string LocalAppIcon() {
        const string repository=@"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";
        const string personalize=@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
        try {
            using (var packages=Registry.CurrentUser.OpenSubKey(repository)) {
                if (packages==null) return null;
                bool light=Object.Equals(Registry.GetValue(personalize,"SystemUsesLightTheme",1),1);
                foreach (string name in packages.GetSubKeyNames()) {
                    if (!name.StartsWith("OpenAI.Codex_",StringComparison.OrdinalIgnoreCase) || !name.EndsWith("__2p2nqsd0c76g0",StringComparison.OrdinalIgnoreCase)) continue;
                    using (var key=packages.OpenSubKey(name)) {
                        string root=key==null ? null : key.GetValue("PackageRootFolder") as string;
                        if (root==null || !root.EndsWith(@"\WindowsApps\"+name,StringComparison.OrdinalIgnoreCase)) continue;
                        foreach (string icon in new[]{light?"chatgpt-app-light.ico":"chatgpt-app-dark.ico","icon-chatgpt.ico"}) {
                            var path=Path.Combine(root,"app","resources",icon);
                            if (File.Exists(path)) return path;
                        }
                    }
                }
            }
        } catch (UnauthorizedAccessException) {} catch (IOException) {} catch (System.Security.SecurityException) {}
        return null;
    }
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern void SHChangeNotify(int change,uint flags,string path,IntPtr other);
    internal static void ShortcutAt(string path,string program,ShortcutAction action) {
        bool exists=File.Exists(path);
        if (!exists && action!=ShortcutAction.Add) return;
        if (exists && (File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0) throw new IOException("Unexpected link");
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link=null;
        try {
            link=shell.CreateShortcut(path);
            if (exists && (!String.Equals((string)link.TargetPath,program,StringComparison.OrdinalIgnoreCase) ||
                link.Arguments!="--launch" || link.Description!=Signature)) {
                if (action!=ShortcutAction.Add) return;
                throw new IOException(L("同名快捷方式已存在。","Another shortcut already uses this name."));
            }
            if (action==ShortcutAction.Remove) {File.Delete(path);return;}
            string local=Path.Combine(Path.GetDirectoryName(program),IconFile);
            if (action==ShortcutAction.Refresh) {
                string icon=link.IconLocation;
                if (!String.IsNullOrEmpty(icon) && icon!=",0" && !String.Equals(icon,program+",0",StringComparison.OrdinalIgnoreCase) &&
                    !String.Equals(icon,local+",0",StringComparison.OrdinalIgnoreCase)) return;
            } else {
                link.TargetPath=program;link.Arguments="--launch";link.Description=Signature;
                link.WorkingDirectory=Path.GetDirectoryName(program);
            }
            link.IconLocation=(File.Exists(local)?local:program)+",0";
            link.Save();
            SHChangeNotify(0x2000,0x0005,path,IntPtr.Zero); // SHCNE_UPDATEITEM, SHCNF_PATHW
        } finally {
            if (link!=null) Marshal.FinalReleaseComObject(link);
            Marshal.FinalReleaseComObject(shell);
        }
    }
    static void AddShortcut() {
        if (!File.Exists(Program) || !File.Exists(Marker) || File.ReadAllText(Marker)!=Signature ||
            new Version(FileVersionInfo.GetVersionInfo(Program).FileVersion)<new Version(0,1,8,0)) throw new IOException(L("请先安装或更新 Prism。","Install or update Prism first."));
        ShortcutAt(Shortcut,Program,ShortcutAction.Add);
    }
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
    static string Destination(string name) {
        var file = Path.GetFullPath(Path.Combine(Folder,name));
        if (!file.StartsWith(Folder + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new IOException("Invalid path");
        for (var dir=Path.GetDirectoryName(file); dir!=Path.GetDirectoryName(Folder); dir=Path.GetDirectoryName(dir)) {
            if (Directory.Exists(dir) && (File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0) throw new IOException("Unexpected link");
        }
        if (File.Exists(file) && (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) throw new IOException("Unexpected link");
        return file;
    }
    [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr LoadLibraryEx(string file,IntPtr reserved,uint flags);
    [DllImport("kernel32",ExactSpelling=true)] static extern IntPtr GetProcAddress(IntPtr lib,string name);
    [DllImport("kernel32")] static extern bool FreeLibrary(IntPtr lib);
    delegate int BrowserVersion(IntPtr folder,out IntPtr version);
    static void CheckRuntime(string loader) {
        var lib=LoadLibraryEx(loader,IntPtr.Zero,0x800); // System32 dependencies only.
        if (lib==IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
        IntPtr version=IntPtr.Zero;
        try {
            var address=GetProcAddress(lib,"GetAvailableCoreWebView2BrowserVersionString");
            var query=(BrowserVersion)Marshal.GetDelegateForFunctionPointer(address,typeof(BrowserVersion));
            if (query(IntPtr.Zero,out version)<0 || version==IntPtr.Zero)
                throw new InvalidOperationException(L("请先安装 Microsoft Edge WebView2 运行时，再重新运行安装器。","Install Microsoft Edge WebView2 Runtime, then run setup again."));
        } finally {
            if (version!=IntPtr.Zero) Marshal.FreeCoTaskMem(version);
            FreeLibrary(lib);
        }
    }
    internal static bool MissingPayload(ZipArchive zip,Func<string,string> destination) {
        foreach (var entry in zip.Entries) {
            if (entry.Name.Length==0) continue;
            var file=new FileInfo(destination(entry.FullName));
            if (!file.Exists || file.Length!=entry.Length) return true;
        }
        return false;
    }
    static string StartOrRepair() {
        // Never repair a newer installation from a stale installer.
        if (FileVersionInfo.GetVersionInfo(Program).FileVersion==Assembly.GetExecutingAssembly().GetName().Version.ToString()) {
            using (var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("prism.zip"))
            using (var zip=new ZipArchive(stream,ZipArchiveMode.Read))
                if (MissingPayload(zip,Destination)) return Deploy(false,StartsAtLogin(),true);
        }
        using (Process.Start(Program)) {}
        return StartupStatus();
    }
    internal static void ApplyFiles(List<string> files,string temp,bool remove,Action activate,Action beforeRollback,ref bool keepBackup) {
        int applied=0;
        try {
            for (int i=0;i<files.Count;i++) {
                string file=files[i], backup=Path.Combine(temp,i+".old");
                if (!remove) Directory.CreateDirectory(Path.GetDirectoryName(file));
                if (File.Exists(file)) File.Move(file,backup);
                applied=i+1;
                if (!remove) File.Move(Path.Combine(temp,i+".new"),file);
            }
            // Startup is part of the transaction, not a separate post-install step.
            activate();
        } catch {
            keepBackup=true;
            beforeRollback();
            for (int i=applied-1;i>=0;i--) {
                var backup=Path.Combine(temp,i+".old");
                if (!remove && !File.Exists(Path.Combine(temp,i+".new"))) File.Delete(files[i]);
                if (File.Exists(backup)) File.Move(backup,files[i]);
            }
            keepBackup=false;
            throw;
        }
    }
    static string Deploy(bool remove, bool startup, bool launch) {
        Destination(Path.GetFileName(Marker));
        if (Directory.Exists(Folder) && (!File.Exists(Marker) || File.ReadAllText(Marker) != Signature)) throw new IOException("Unmanaged folder: " + Folder);
        if (remove && !Directory.Exists(Folder)) { SetLogin(false);ShortcutAt(Shortcut,Program,ShortcutAction.Remove);return "removed"; }
        string result=remove ? "removed" : null;
        using(var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("prism.zip"))
        using(var zip = new ZipArchive(stream, ZipArchiveMode.Read)) {
            var files=new List<string>();
            var temp=Path.Combine(Path.GetDirectoryName(Folder),".prism-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(temp);
            bool keepBackup=false;
            try {
                // Stage beside the installation so every replacement stays on the same volume.
                foreach(var entry in zip.Entries) {
                    if (entry.Name.Length==0) continue;
                    var file=Destination(entry.FullName);
                    var staged=Path.Combine(temp,files.Count+".new");
                    files.Add(file);
                    if (remove) continue;
                    entry.ExtractToFile(staged);
                    if (new FileInfo(staged).Length!=entry.Length) throw new InvalidDataException(entry.FullName);
                    if (entry.Name=="WebView2Loader.dll") CheckRuntime(staged);
                }
                var iconPath=Destination(IconFile);
                if (remove) files.Add(iconPath);
                else {
                    var source=LocalAppIcon();
                    if (source!=null) {
                        var staged=Path.Combine(temp,files.Count+".new");
                        try {
                            // Copy only icon data, not WindowsApps file encryption attributes.
                            using (var input=File.OpenRead(source)) {
                                if (input.Length>1048576) throw new IOException("Unexpected icon size");
                                using (var output=File.Create(staged)) input.CopyTo(output);
                            }
                            files.Add(iconPath);
                        } catch (IOException) {File.Delete(staged);} catch (UnauthorizedAccessException) {File.Delete(staged);}
                    }
                }
                var restart=RuntimeStatus()!="failed";
                Stop();
                bool launched=false;
                try {
                    if (!remove && !File.Exists(Marker)) {
                        Directory.CreateDirectory(Folder);
                        File.WriteAllText(Marker,Signature);
                    }
                    ApplyFiles(files,temp,remove,()=>{
                        if (launch && !remove) {
                            using (Process.Start(Program)) {}
                            launched=true;
                            result=StartupStatus();
                            if (result=="failed") throw new IOException(L("新版 Prism 未能启动。","The new Prism runtime did not start."));
                        }
                        if (remove) ShortcutAt(Shortcut,Program,ShortcutAction.Remove);
                        SetLogin(!remove && startup);
                    },()=>{if (launched) Stop();},ref keepBackup);
                } catch {
                    if (!keepBackup && restart && File.Exists(Program)) using (Process.Start(Program,"--restored")) {}
                    throw;
                }
            } finally {
                try {
                    for (int i=0;i<files.Count;i++) {
                        File.Delete(Path.Combine(temp,i+".new"));
                        if (!keepBackup) File.Delete(Path.Combine(temp,i+".old"));
                    }
                    if (!keepBackup) Directory.Delete(temp);
                } catch (IOException) {} catch (UnauthorizedAccessException) {}
            }
        }
        // A locked or damaged optional shortcut must not undo a successful update.
        if (!remove) {
            try { ShortcutAt(Shortcut,Program,ShortcutAction.Refresh); }
            catch (IOException) {} catch (UnauthorizedAccessException) {} catch (COMException) {}
        }
        return result;
    }
    [STAThread] static int Main(string[] args) {
        bool cli = args.Length > 0;
        try {
            bool first;
            using(var mutex = new Mutex(true,Instance+".Setup",out first)) {
                if (!first) return 2;
                if (cli) {
                    if (args.Length==1 && args[0]=="--shortcut") {AddShortcut();return 0;}
                    if (args[0] != "--install" && args[0] != "--uninstall") return 3;
                    for (int i=1;i<args.Length;i++)
                        if (args[0]!="--install" || (args[i]!="--startup" && args[i]!="--no-startup" && args[i]!="--start")) return 3;
                    if (Array.IndexOf(args,"--startup")>=0 && Array.IndexOf(args,"--no-startup")>=0) return 3;
                    var login = Array.IndexOf(args,"--startup")>=0 || (Array.IndexOf(args,"--no-startup")<0 && StartsAtLogin());
                    Deploy(args[0]=="--uninstall",login,Array.IndexOf(args,"--start")>=0);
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
        var ui = new Form { Text=Name+"  v"+version, Font=new Font("Segoe UI",10), AutoScaleDimensions=new SizeF(96,96), AutoScaleMode=AutoScaleMode.Dpi, ClientSize=new Size(554,390), FormBorderStyle=FormBorderStyle.FixedDialog, MaximizeBox=false, StartPosition=FormStartPosition.CenterScreen };
        ui.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var title = new Label { Left=20,Top=16,Width=378,Height=36,Text=Name,Font=new Font("Segoe UI",16,FontStyle.Bold) };
        var language = new ComboBox { Left=404,Top=20,Width=126,DropDownStyle=ComboBoxStyle.DropDownList };
        language.Items.AddRange(new object[]{"简体中文","English"});
        language.SelectedIndex=Chinese?0:1;
        var info = new Label { Left=22,Top=58,Width=510,Height=64 };
        var source = new Label { Left=22,Top=122,Width=510,Height=23,Text="https://github.com/"+Signature };
        var path = new TextBox { Left=24,Top=152,Width=506,ReadOnly=true,Text=Path.GetDirectoryName(Folder) };
        var login = new CheckBox { Left=24,Top=186,Width=506,Height=28,Checked=StartsAtLogin() };
        var shortcut = new Button { Left=24,Top=218,Width=506,Height=32 };
        var status = new Label { Left=22,Top=262,Width=510,Height=60 };
        var install = new Button { Left=348,Top=328,Width=182,Height=39 };
        var remove = new Button { Left=24,Top=328,Width=125,Height=39 };
        var launch = new Button { Left=161,Top=328,Width=175,Height=39 };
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
            shortcut.Enabled=!busy && installed;
            shortcut.Text=L("在开始菜单添加 Codex (Prism) 内嵌入口 · 实验性","Add Codex (Prism) to Start · Experimental embedded mode");
            switch(result) {
                case "busy":status.Text=L("正在处理，请稍候…","Working, please wait…");break;
                case "removed":status.Text=L("已卸载，个人偏好已保留。","Uninstalled. Your preferences were kept.");break;
                case "attached":status.Text=L("Prism 已启动并连接到 Codex。","Prism is running and connected to Codex.");break;
                case "sleeping":status.Text=L("Prism 已休眠，恢复 Codex 窗口后会自动连接。","Prism is asleep. It will reconnect when you restore Codex.");break;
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
                if (sender==launch) result=await Task.Run((Func<string>)StartOrRepair);
                else result=await Task.Run(()=>Deploy(uninstall,startup,!uninstall));
                if (!uninstall) refresh.Start();
                login.Checked=StartsAtLogin();
            } catch(Exception ex) { result=null; MessageBox.Show(ui,ex.Message,Name); }
            finally { busy=false;render(); }
        };
        install.Click+=action; remove.Click+=action; launch.Click+=action;
        shortcut.Click+=(s,e)=>{
            try {
                AddShortcut();
                MessageBox.Show(ui,L("请完全退出 Codex，再从开始菜单打开 Codex (Prism)。首次使用将提示本机调试权限。","Quit Codex, then open Codex (Prism) from Start. The first launch asks about local debugging."),Name);
            } catch (Exception ex) {MessageBox.Show(ui,ex.Message,Name);}
        };
        ui.Controls.AddRange(new Control[]{title,language,info,path,source,login,shortcut,status,install,remove,launch});
        ui.AcceptButton=install;
        render();
        Application.Run(ui);
    }
    static string StartupStatus() {
        for (int i=0;i<80;i++) {
            Thread.Sleep(150);
            var current=RuntimeStatus();
            if (current=="attached" || current=="sleeping" || (current=="waiting" && i>=4)) return current;
        }
        return "failed";
    }
    static string RuntimeStatus() {
        EventWaitHandle handle;
        if (!EventWaitHandle.TryOpenExisting(Instance+".Stop",out handle)) return "failed";
        handle.Dispose();
        try {
            string line=File.ReadAllText(Path.Combine(Path.GetDirectoryName(Folder),"Prism.Data","status.txt"));
            if (System.Text.RegularExpressions.Regex.IsMatch(line,@" Embedded parent=\d+$")) return "attached";
            var match=System.Text.RegularExpressions.Regex.Match(line,@" Ready child=(\d+) parent=(\d+)");
            if (match.Success && GetParent(new IntPtr(Int64.Parse(match.Groups[1].Value))).ToInt64()==Int64.Parse(match.Groups[2].Value)) return "attached";
            if (line.EndsWith(" Waiting for Codex")) return "waiting";
            if (line.EndsWith(" Sleeping while Codex is hidden")) return "sleeping";
        } catch (IOException) { /* The runtime is updating its status. */ }
        return null;
    }
}
