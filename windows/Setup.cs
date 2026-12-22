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

internal enum ShortcutAction { Add, Refresh, Remove, Inspect }

internal static class Setup {
    const string Name = "Obsidian Prism for Codex";
    const string Instance = @"Local\ObsidianPrism.Codex";
    const string Signature = "Xiayuxuann/obsidian-prism-codex";
    static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".gemini", "config", "plugins", "obsidian-prism", "Prism.Windows");
    static readonly string Program = Path.Combine(Folder, "Prism.Windows.exe");
    static readonly LaunchPolicy Policy=PolicyFor(Folder);
    static LaunchPolicy PolicyFor(string folder) { return new LaunchPolicy(Path.Combine(Path.GetDirectoryName(folder),"Prism.Data")); }
    static readonly string Marker = Path.Combine(Folder, ".prism-codex-managed");
    static readonly string Shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Codex (Prism).lnk");
    const string IconFile = @"assets\chatgpt.ico";
    static readonly Version LauncherVersion=new Version(0,1,8,0);
    internal sealed class SetupState {
        internal bool Codex, WebView, Installed, CanRemove, HasShortcut, NameTaken, ShortcutOnly;
        internal Version LocalVersion;
        internal bool Ready { get { return Codex && WebView; } }
        internal bool Fresh { get { return !Installed && !CanRemove; } }
        internal bool SuggestShortcut { get { return Fresh && (!NameTaken || HasShortcut); } }
        // A missing executable in an otherwise managed installation is a repair, not a first run.
        internal bool? InitialMode(bool useEmbedded) { return Fresh ? (bool?)useEmbedded : null; }
    }
    internal static SetupState Inspect(string folder,string shortcut,bool codex,bool webView) {
        string program=Path.Combine(folder,"Prism.Windows.exe"),marker=Path.Combine(folder,".prism-codex-managed");
        var state=new SetupState { Codex=codex,WebView=webView,NameTaken=File.Exists(shortcut),ShortcutOnly=PolicyFor(folder).ShortcutOnly };
        try {
            if (File.Exists(marker) && File.ReadAllText(marker)==Signature) {
                state.Installed=File.Exists(program);
                state.CanRemove=state.Installed || File.Exists(Path.Combine(folder,"WebView2Loader.dll")) || File.Exists(Path.Combine(folder,"ui","index.html"));
                if (state.Installed) Version.TryParse(FileVersionInfo.GetVersionInfo(program).FileVersion,out state.LocalVersion);
            }
            if (state.NameTaken) state.HasShortcut=ShortcutAt(shortcut,program,ShortcutAction.Inspect);
        } catch (IOException) {} catch (UnauthorizedAccessException) {} catch (COMException) {}
        return state;
    }
    internal static bool ValidRuntime(string value) {
        Version version;
        return Version.TryParse(value,out version) && version.Major>0 && version.Revision>=0;
    }
    static bool HasWebView() {
        const string key=@"\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        foreach (var hive in new[]{@"HKEY_CURRENT_USER\Software",@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node"}) {
            try { if (ValidRuntime(Registry.GetValue(hive+key,"pv",null) as string)) return true; }
            catch (UnauthorizedAccessException) {} catch (IOException) {} catch (System.Security.SecurityException) {}
        }
        return false;
    }
    internal static bool CodexPackage(string name) {
        var parts=name.Split('_');
        Version version;
        return parts.Length==5 && parts[0]=="OpenAI.Codex" && Version.TryParse(parts[1],out version) && version.Revision>=0 &&
            parts[2]=="x64" && parts[3]=="" && parts[4]=="2p2nqsd0c76g0";
    }
    static string CodexRoot() {
        const string repository=@"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";
        try {
            using (var packages=Registry.CurrentUser.OpenSubKey(repository)) {
                if (packages==null) return null;
                foreach (string name in packages.GetSubKeyNames()) {
                    if (!CodexPackage(name)) continue;
                    using (var key=packages.OpenSubKey(name)) {
                        string root=key==null ? null : key.GetValue("PackageRootFolder") as string;
                        if (root==null || !root.EndsWith(@"\WindowsApps\"+name,StringComparison.OrdinalIgnoreCase)) continue;
                        if (File.Exists(Path.Combine(root,"app","ChatGPT.exe")) || File.Exists(Path.Combine(root,"app","Codex.exe"))) return root;
                    }
                }
            }
        } catch (UnauthorizedAccessException) {} catch (IOException) {} catch (System.Security.SecurityException) {}
        return null;
    }
    // Keep the shortcut independent of versioned WindowsApps paths. Never ship host artwork.
    static string LocalAppIcon() {
        const string personalize=@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
        string root=CodexRoot();
        if (root==null) return null;
        try {
            bool light=Object.Equals(Registry.GetValue(personalize,"SystemUsesLightTheme",1),1);
            foreach (string icon in new[]{light?"chatgpt-app-light.ico":"chatgpt-app-dark.ico","icon-chatgpt.ico"}) {
                var path=Path.Combine(root,"app","resources",icon);
                if (File.Exists(path)) return path;
            }
        } catch (UnauthorizedAccessException) {} catch (IOException) {} catch (System.Security.SecurityException) {}
        return null;
    }
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern void SHChangeNotify(int change,uint flags,string path,IntPtr other);
    internal static bool ShortcutAt(string path,string program,ShortcutAction action) {
        bool exists=File.Exists(path);
        if (!exists && action!=ShortcutAction.Add) return false;
        if (exists && (File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0) throw new IOException("Unexpected link");
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link=null;
        try {
            link=shell.CreateShortcut(path);
            if (exists && (!String.Equals((string)link.TargetPath,program,StringComparison.OrdinalIgnoreCase) ||
                link.Arguments!="--launch" || link.Description!=Signature)) {
                if (action!=ShortcutAction.Add) return false;
                throw new IOException(L("同名快捷方式已存在。","Another shortcut already uses this name."));
            }
            if (action==ShortcutAction.Inspect) return true;
            if (action==ShortcutAction.Remove) {File.Delete(path);return true;}
            string local=Path.Combine(Path.GetDirectoryName(program),IconFile);
            if (exists) {
                string icon=link.IconLocation;
                if (!String.IsNullOrEmpty(icon) && icon!=",0" && !String.Equals(icon,program+",0",StringComparison.OrdinalIgnoreCase) &&
                    !String.Equals(icon,local+",0",StringComparison.OrdinalIgnoreCase)) return true;
            } else {
                link.TargetPath=program;link.Arguments="--launch";link.Description=Signature;
                link.WorkingDirectory=Path.GetDirectoryName(program);
            }
            link.IconLocation=(File.Exists(local)?local:program)+",0";
            link.Save();
            SHChangeNotify(0x2000,0x0005,path,IntPtr.Zero); // SHCNE_UPDATEITEM, SHCNF_PATHW
            return true;
        } finally {
            if (link!=null) Marshal.FinalReleaseComObject(link);
            Marshal.FinalReleaseComObject(shell);
        }
    }
    static void AddShortcut() {
        if (!File.Exists(Program) || !File.Exists(Marker) || File.ReadAllText(Marker)!=Signature ||
            new Version(FileVersionInfo.GetVersionInfo(Program).FileVersion)<LauncherVersion) throw new IOException(L("请先安装或更新 Prism。","Install or update Prism first."));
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
    internal static void WithInitialMode(bool? embedded,LaunchPolicy policy,string shortcut,string program,Action activate) {
        if (!embedded.HasValue) { activate(); return; }
        bool previous=policy.ShortcutOnly, added=false;
        try {
            // Only disable the overlay once the user has a working way to start Prism.
            if (embedded.Value) {
                if (!File.Exists(shortcut)) added=ShortcutAt(shortcut,program,ShortcutAction.Add);
                if (!ShortcutAt(shortcut,program,ShortcutAction.Inspect))
                    throw new IOException(L("无法创建 Codex (Prism)，请检查同名快捷方式或改用兼容模式。","Cannot create Codex (Prism). Check the shortcut name or choose compatibility mode."));
            }
            policy.SetShortcutOnly(embedded.Value);
            activate();
        } catch {
            policy.SetShortcutOnly(previous);
            if (added) ShortcutAt(shortcut,program,ShortcutAction.Remove);
            throw;
        }
    }
    static string Deploy(bool remove, bool startup, bool launch, bool? initialMode=null) {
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
                var previous=RuntimeStatus();
                var restart=previous!="failed" && previous!="shortcut";
                Stop();
                bool launched=false;
                try {
                    if (!remove && !File.Exists(Marker)) {
                        Directory.CreateDirectory(Folder);
                        File.WriteAllText(Marker,Signature);
                    }
                    ApplyFiles(files,temp,remove,()=>WithInitialMode(initialMode,Policy,Shortcut,Program,()=>{
                        if (!remove && Policy.ShortcutOnly) result="shortcut";
                        else if (launch && !remove) {
                            using (Process.Start(Program)) {}
                            launched=true;
                            result=StartupStatus();
                            if (result=="failed") throw new IOException(L("新版 Prism 未能启动。","The new Prism runtime did not start."));
                        }
                        if (remove) ShortcutAt(Shortcut,Program,ShortcutAction.Remove);
                        SetLogin(!remove && initialMode!=true && startup);
                    }),()=>{if (launched) Stop();},ref keepBackup);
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
                        if (args[0]!="--install" || (args[i]!="--startup" && args[i]!="--no-startup" && args[i]!="--start" && args[i]!="--overlay")) return 3;
                    if (Array.IndexOf(args,"--startup")>=0 && Array.IndexOf(args,"--no-startup")>=0) return 3;
                    var login = Array.IndexOf(args,"--startup")>=0 || (Array.IndexOf(args,"--no-startup")<0 && StartsAtLogin());
                    bool remove=args[0]=="--uninstall";
                    bool? initialMode=remove ? null : Inspect(Folder,Shortcut,true,true).InitialMode(
                        Array.IndexOf(args,"--overlay")<0 && Array.IndexOf(args,"--startup")<0);
                    Deploy(remove,login,Array.IndexOf(args,"--start")>=0,initialMode);
                    return 0;
                }
                Application.EnableVisualStyles();
                using (var form=CreateInstaller(Detect())) Application.Run(form);
                return 0;
            }
        } catch(Exception ex) { if (!cli) MessageBox.Show(ex.Message,Name); else Console.Error.WriteLine(ex.Message);return 1; }
    }
    static SetupState Detect() { return Inspect(Folder,Shortcut,CodexRoot()!=null,HasWebView()); }
    internal static Form CreateInstaller(SetupState state) {
        var version=Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
        var ui = new Form { Text=Name+"  v"+version, Font=new Font("Segoe UI",10), AutoScaleDimensions=new SizeF(96,96), AutoScaleMode=AutoScaleMode.Dpi, ClientSize=new Size(554,438), BackColor=SystemColors.Window, FormBorderStyle=FormBorderStyle.FixedDialog, MaximizeBox=false, StartPosition=FormStartPosition.CenterScreen };
        ui.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var title = new Label { Left=20,Top=16,Width=378,Height=36,Text=Name,Font=new Font("Segoe UI",16,FontStyle.Bold) };
        var language = new ComboBox { Name="language",Left=404,Top=20,Width=126,DropDownStyle=ComboBoxStyle.DropDownList };
        language.Items.AddRange(new object[]{"简体中文","English"});
        language.SelectedIndex=Chinese?0:1;
        var info = new Label { Left=22,Top=54,Width=510,Height=60,ForeColor=SystemColors.GrayText };
        var source = new Label { Left=22,Top=115,Width=510,Height=24,Text="https://github.com/"+Signature };
        var codex = new LinkLabel { Name="codex",Left=22,Top=151,Width=196,Height=25,DisabledLinkColor=SystemColors.WindowText };
        var webview = new LinkLabel { Name="webview",Left=219,Top=151,Width=188,Height=25,DisabledLinkColor=SystemColors.WindowText };
        var recheck = new LinkLabel { Name="recheck",Left=409,Top=151,Width=122,Height=25,TextAlign=ContentAlignment.TopRight };
        var path = new TextBox { Left=24,Top=181,Width=506,ReadOnly=true,Text=Path.GetDirectoryName(Folder) };
        var login = new CheckBox { Name="login",Left=24,Top=248,Width=506,Height=28,Checked=StartsAtLogin() };
        var create = new CheckBox { Name="create",Left=24,Top=215,Width=506,Height=29,Checked=state.SuggestShortcut };
        var shortcut = new Button { Name="shortcut",Left=24,Top=213,Width=506,Height=32,UseVisualStyleBackColor=true };
        var existing = new Label { Left=22,Top=216,Width=510,Height=27,TextAlign=ContentAlignment.MiddleLeft };
        var hint = new Label { Left=22,Top=282,Width=510,Height=44,ForeColor=SystemColors.GrayText };
        var status = new Label { Left=22,Top=330,Width=510,Height=45 };
        var install = new Button { Name="install",Left=348,Top=379,Width=182,Height=39,UseVisualStyleBackColor=true };
        var remove = new Button { Name="remove",Left=24,Top=379,Width=125,Height=39,UseVisualStyleBackColor=true };
        var launch = new Button { Name="launch",Left=161,Top=379,Width=175,Height=39,UseVisualStyleBackColor=true };
        bool busy=false;
        string result=null;
        Action render=()=>{
            bool installed=state.Installed;
            language.AccessibleName=L("安装器语言","Installer language");
            info.Text=L("Windows 独立社区移植版  ·  GPL-3.0-only\n原作 Obsidian Prism  ·  RMvdesi 与上游贡献者\n","Windows community port  ·  GPL-3.0-only\nBased on Obsidian Prism by RMvdesi and contributors\n")+"https://github.com/RMvdesi/obsidian-prism";
            path.AccessibleName=L("安装位置","Installation folder");
            codex.Text=state.Codex?L("Codex 桌面版 · 已就绪","Codex Desktop ready"):L("复制 Codex 下载链接","Copy Codex link");
            webview.Text=state.WebView?L("WebView2 · 已就绪","WebView2 ready"):L("复制 WebView2 下载链接","Copy WebView2 link");
            codex.Enabled=!busy && !state.Codex;
            webview.Enabled=!busy && !state.WebView;
            recheck.Text=L("重新检测","Check again");
            recheck.Visible=!state.Ready;
            recheck.Enabled=!busy;
            bool embedded=state.InitialMode(state.SuggestShortcut && create.Checked) ?? state.ShortcutOnly;
            login.Text=embedded ? L("仅通过 Codex (Prism) 启动，已暂停登录自启动","Only start with Codex (Prism). Sign-in startup paused.") :
                L("登录 Windows 时启动 Prism，自动跟随 Codex","Start Prism at sign-in and follow Codex automatically");
            install.Text=installed?L("更新 / 修复","Update / repair"):embedded?L("安装 Prism","Install Prism"):L("安装并启动","Install and start");
            remove.Text=L("卸载","Uninstall"); launch.Text=state.ShortcutOnly ? L("恢复兼容模式","Enable overlay") : L("启动 Prism","Start Prism");
            language.Enabled=!busy;
            install.Enabled=launch.Enabled=shortcut.Enabled=create.Enabled=!busy && state.Ready;
            login.Enabled=install.Enabled && !embedded;
            remove.Visible=state.CanRemove;
            remove.Enabled=!busy;
            launch.Visible=installed;
            bool supportsLauncher=state.LocalVersion!=null && state.LocalVersion>=LauncherVersion;
            create.Visible=state.SuggestShortcut || (!supportsLauncher && !state.NameTaken);
            shortcut.Visible=supportsLauncher && !state.NameTaken;
            existing.Visible=state.NameTaken && !state.SuggestShortcut;
            existing.Text=state.HasShortcut?L("开始菜单已有 Codex (Prism) · 内嵌入口","Codex (Prism) is in Start · Embedded launcher"):
                L("开始菜单已有其他同名快捷方式，不会覆盖。","A different shortcut uses this name. It will not be replaced.");
            shortcut.Text=L("在开始菜单添加 Codex (Prism) · 内嵌入口","Add Codex (Prism) to Start · Embedded launcher");
            create.Text=state.Fresh?L("内嵌模式（推荐）· 在开始菜单添加 Codex (Prism)","Embedded mode (recommended) · Add Codex (Prism) to Start"):shortcut.Text;
            if (state.Fresh && !embedded)
                hint.Text=L("兼容模式：用原快捷方式打开 Codex，Prism 通过 WebView2 跟随窗口。","Compatibility mode: open Codex as usual. Prism follows the window using WebView2.");
            else if (state.HasShortcut)
                hint.Text=L("完全退出 Codex 后，直接打开 Codex (Prism)。仅在可信电脑上授权本机调试。","Quit Codex fully, then open Codex (Prism) from Start. Allow local debugging only on a trusted PC.");
            else hint.Text=L("直接打开 Codex (Prism) 即可。授权后才会开启本机调试端口，仅限可信电脑。","Open Codex (Prism) directly. Only allow the local debugging port on a trusted PC.");
            switch(result) {
                case "busy":status.Text=L("正在处理，请稍候…","Working, please wait…");break;
                case "removed":status.Text=L("已卸载，个人偏好已保留。完全退出 Codex 后再用原快捷方式打开。","Uninstalled. Preferences kept. Fully quit Codex, then use its original shortcut.");break;
                case "attached":status.Text=L("Prism 已启动并连接到 Codex。","Prism is running and connected to Codex.");break;
                case "shortcut":status.Text=L("已就绪。请从开始菜单打开 Codex (Prism)。","Ready. Open Codex (Prism) from Start.");break;
                case "sleeping":status.Text=L("Prism 已休眠，恢复 Codex 窗口后会自动连接。","Prism is asleep. It will reconnect when you restore Codex.");break;
                case "waiting":status.Text=L("Prism 已就绪，正在等待 Codex。","Prism is ready and waiting for Codex.");break;
                case "failed":status.Text=L("未确认 Prism 已连接。请检查 Codex 和 WebView2 运行时，再尝试修复。","Connection unconfirmed. Check Codex and WebView2 Runtime, then try repair.");break;
                default:
                    if (!state.Ready) {
                        status.Text=L("复制缺少组件的下载链接，在浏览器中打开，装好后点「重新检测」。","Copy the missing component's link into your browser. After installing, select Check again.");
                        break;
                    }
                    status.Text=L("安装包 ","Installer ")+"v"+version;
                    if (state.LocalVersion!=null) status.Text+=L("    已安装 ","    Installed ")+"v"+state.LocalVersion.ToString(3);
                    if (installed) status.Text+="\n"+L("更新将保留个人偏好和壁纸。","Updates keep your preferences and wallpaper.");
                    break;
            }
        };
        create.CheckedChanged+=(s,e)=>render();
        recheck.LinkClicked+=(s,e)=>{ state=Detect();result=null;render(); };
        LinkLabelLinkClickedEventHandler copyLink=(sender,e)=>{
            string url=sender==codex ? "https://apps.microsoft.com/detail/9plm9xgg6vks" : "https://developer.microsoft.com/microsoft-edge/webview2/#download";
            try {
                Clipboard.SetText(url);
                status.Text=L("已复制到剪贴板：","Copied to clipboard: ")+"\n"+url;
            } catch (ExternalException) { MessageBox.Show(ui,url,Name); }
        };
        codex.LinkClicked+=copyLink;webview.LinkClicked+=copyLink;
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
            bool uninstall=sender==remove, startup=login.Checked, add=sender==install && create.Visible && create.Checked;
            bool? initialMode=uninstall ? null : state.InitialMode(add);
            if (uninstall && MessageBox.Show(ui,L("卸载 Prism 并移除其快捷方式和自启动项？偏好和壁纸将保留。","Remove Prism, its shortcut and sign-in entry? Preferences and wallpaper will be kept."),Name,MessageBoxButtons.OKCancel,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.OK) return;
            refresh.Stop(); busy=true; result="busy"; render();
            try {
                if (sender==launch) {
                    if (state.ShortcutOnly) Policy.SetShortcutOnly(false);
                    result=await Task.Run((Func<string>)StartOrRepair);
                }
                else result=await Task.Run(()=>Deploy(uninstall,startup,!uninstall,initialMode));
                if (!uninstall) refresh.Start();
                login.Checked=StartsAtLogin();
                if (add && !initialMode.HasValue) {
                    try { AddShortcut(); }
                    catch (Exception ex) { MessageBox.Show(ui,L("Prism 已安装，但未创建快捷方式。\n","Prism installed, but the shortcut was not created.\n")+ex.Message,Name); }
                }
            } catch(Exception ex) { result=null; MessageBox.Show(ui,ex.Message,Name); }
            finally { busy=false;state=Detect();if (result=="removed") create.Checked=state.SuggestShortcut;render(); }
        };
        install.Click+=action; remove.Click+=action; launch.Click+=action;
        shortcut.Click+=(s,e)=>{
            try {
                AddShortcut();
                state=Detect();render();
            } catch (Exception ex) {MessageBox.Show(ui,ex.Message,Name);}
        };
        ui.Controls.AddRange(new Control[]{title,language,info,source,codex,webview,recheck,path,login,create,shortcut,existing,hint,status,install,remove,launch});
        ui.AcceptButton=install;
        render();
        return ui;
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
        if (!EventWaitHandle.TryOpenExisting(Instance+".Stop",out handle)) return Policy.ShortcutOnly ? "shortcut" : "failed";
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
