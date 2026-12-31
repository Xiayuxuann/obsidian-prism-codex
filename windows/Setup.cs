// Embedded-only Codex installer modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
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
[assembly: AssemblyVersion("0.1.11.0")]
[assembly: AssemblyCopyright("2026 Xiayuxuann. Based on Obsidian Prism by RMvdesi and contributors. GPL-3.0-only.")]

internal enum ShortcutAction { Add, Refresh, Remove, Inspect }

internal static class Setup {
    const string Name = "Obsidian Prism for Codex";
    const string Instance = @"Local\ObsidianPrism.Codex";
    const string Signature = "Xiayuxuann/obsidian-prism-codex";
    static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".gemini", "config", "plugins", "obsidian-prism", "Prism.Windows");
    static readonly string Program = Path.Combine(Folder, "Prism.Windows.exe");
    static readonly string Marker = Path.Combine(Folder, ".prism-codex-managed");
    static readonly string Shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"ChatGPT(Prism).lnk");
    const string IconFile = @"assets\chatgpt.ico";
    static readonly Version LauncherVersion=new Version(0,1,9,0);
    static readonly string[] Retired={"Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.Wpf.dll","WebView2Loader.dll","WebView2-LICENSE.txt"};
    internal sealed class SetupState {
        internal bool Codex, Installed, CanRemove, HasShortcut, NameTaken;
        internal Version LocalVersion;
        internal bool Ready { get { return Codex && (!NameTaken || HasShortcut); } }
        internal bool CanLaunch { get { return Ready && HasShortcut && Installed && LocalVersion>=LauncherVersion; } }
    }
    internal static SetupState Inspect(string folder,string shortcut,bool codex) {
        string program=Path.Combine(folder,"Prism.Windows.exe"),marker=Path.Combine(folder,".prism-codex-managed");
        var state=new SetupState { Codex=codex,NameTaken=File.Exists(shortcut) };
        try {
            if (File.Exists(marker) && File.ReadAllText(marker)==Signature) {
                state.Installed=File.Exists(program);
                state.CanRemove=state.Installed || File.Exists(Path.Combine(folder,"ui","index.html")) || Array.Exists(Retired,name=>File.Exists(Path.Combine(folder,name)));
                if (state.Installed) Version.TryParse(FileVersionInfo.GetVersionInfo(program).FileVersion,out state.LocalVersion);
            }
            if (state.NameTaken) state.HasShortcut=ShortcutAt(shortcut,program,ShortcutAction.Inspect);
        } catch (IOException) {} catch (UnauthorizedAccessException) {} catch (COMException) {}
        return state;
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
    static void UpdateShortcut(string shortcut,string program,bool remove,Action finish) {
        string legacy=Path.Combine(Path.GetDirectoryName(shortcut),"Codex (Prism).lnk");
        bool migrate=File.Exists(legacy) && (File.GetAttributes(legacy)&FileAttributes.ReparsePoint)==0 &&
            ShortcutAt(legacy,program,ShortcutAction.Inspect);
        bool existing=File.Exists(shortcut);
        try {
            if (!remove) {
                // Preserve the old link and its custom icon until migration succeeds.
                if (migrate && !existing) File.Copy(legacy,shortcut);
                ShortcutAt(shortcut,program,ShortcutAction.Add);
                if (!ShortcutAt(shortcut,program,ShortcutAction.Inspect)) throw new IOException("Could not create ChatGPT(Prism)");
            }
            if (finish!=null) finish();
            if (remove) ShortcutAt(shortcut,program,ShortcutAction.Remove);
            if (migrate) ShortcutAt(legacy,program,ShortcutAction.Remove);
        } catch {
            if (!remove && !existing) ShortcutAt(shortcut,program,ShortcutAction.Remove);
            throw;
        }
    }
    static void AddShortcut() {
        if (!File.Exists(Program) || !File.Exists(Marker) || File.ReadAllText(Marker)!=Signature ||
            new Version(FileVersionInfo.GetVersionInfo(Program).FileVersion)<LauncherVersion) throw new IOException(L("请先安装或更新 Prism。","Install or update Prism first."));
        UpdateShortcut(Shortcut,Program,false,null);
    }
    const string LoginKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    static readonly string LoginCommand = "\"" + Program + "\"";
    internal static bool OwnLogin(object command) {
        return String.Equals(command as string,LoginCommand,StringComparison.OrdinalIgnoreCase);
    }
    static void ClearLegacyLogin() {
        using (var key=Registry.CurrentUser.OpenSubKey(LoginKey,true)) {
            if (key!=null && OwnLogin(key.GetValue(Name,null,RegistryValueOptions.DoNotExpandEnvironmentNames)))
                key.DeleteValue(Name,false);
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
    static string Destination(string folder,string name) {
        var file = Path.GetFullPath(Path.Combine(folder,name));
        if (!file.StartsWith(folder + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new IOException("Invalid path");
        for (var dir=Path.GetDirectoryName(file); dir!=Path.GetDirectoryName(folder); dir=Path.GetDirectoryName(dir)) {
            if (Directory.Exists(dir) && (File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0) throw new IOException("Unexpected link");
        }
        if (File.Exists(file) && (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) throw new IOException("Unexpected link");
        return file;
    }
    internal static bool MissingPayload(ZipArchive zip,Func<string,string> destination) {
        foreach (var entry in zip.Entries) {
            if (entry.Name.Length==0) continue;
            var file=new FileInfo(destination(entry.FullName));
            if (!file.Exists || file.Length!=entry.Length) return true;
        }
        return false;
    }
    // Files after installCount are retired: back them up but do not replace them.
    internal static void ApplyFiles(List<string> files,string temp,int installCount,Action activate,ref bool keepBackup) {
        int applied=0;
        try {
            for (int i=0;i<files.Count;i++) {
                string file=files[i], backup=Path.Combine(temp,i+".old");
                if (i<installCount) Directory.CreateDirectory(Path.GetDirectoryName(file));
                if (File.Exists(file)) File.Move(file,backup);
                applied=i+1;
                if (i<installCount) File.Move(Path.Combine(temp,i+".new"),file);
            }
            activate();
        } catch {
            keepBackup=true;
            for (int i=applied-1;i>=0;i--) {
                var backup=Path.Combine(temp,i+".old");
                if (i<installCount && !File.Exists(Path.Combine(temp,i+".new"))) File.Delete(files[i]);
                if (File.Exists(backup)) File.Move(backup,files[i]);
            }
            keepBackup=false;
            throw;
        }
    }
    static void Deploy(bool remove) {
        if (!remove && CodexRoot()==null) throw new IOException(L("请先安装商店版 Codex。","Install Codex Desktop from the Microsoft Store first."));
        using (var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("prism.zip"))
        using (var zip=new ZipArchive(stream, ZipArchiveMode.Read))
            DeployPayload(zip,Folder,Shortcut,remove ? null : LocalAppIcon(),remove,Stop,ClearLegacyLogin);
    }
    internal static void DeployPayload(ZipArchive zip,string folder,string shortcut,string source,bool remove,Action stop,Action clearLogin) {
        string marker=Destination(folder,Path.GetFileName(Marker)),program=Destination(folder,"Prism.Windows.exe");
        if (Directory.Exists(folder) && (!File.Exists(marker) || File.ReadAllText(marker)!=Signature)) throw new IOException("Unmanaged folder: "+folder);
        if (remove && !Directory.Exists(folder)) {UpdateShortcut(shortcut,program,true,clearLogin);return;}
        if (!remove && File.Exists(shortcut) && !ShortcutAt(shortcut,program,ShortcutAction.Inspect))
            throw new IOException(L("同名快捷方式已存在。","Another shortcut already uses this name."));
        var files=new List<string>();
        var temp=Path.Combine(Path.GetDirectoryName(folder),".prism-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        bool keepBackup=false;
        try {
            // Stage beside the installation so every replacement stays on the same volume.
            foreach(var entry in zip.Entries) {
                if (entry.Name.Length==0) continue;
                var file=Destination(folder,entry.FullName);
                var staged=Path.Combine(temp,files.Count+".new");
                files.Add(file);
                if (remove) continue;
                entry.ExtractToFile(staged);
                if (new FileInfo(staged).Length!=entry.Length) throw new InvalidDataException(entry.FullName);
            }
            var iconPath=Destination(folder,IconFile);
            if (remove) files.Add(iconPath);
            else if (source!=null) {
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
            int installCount=remove ? 0 : files.Count;
            foreach (string name in Retired) {
                string retired=Destination(folder,name);
                if (File.Exists(retired)) files.Add(retired);
            }
            stop();
            if (!remove && !File.Exists(marker)) {
                Directory.CreateDirectory(folder);
                File.WriteAllText(marker,Signature);
            }
            ApplyFiles(files,temp,installCount,()=>{
                if (!remove && MissingPayload(zip,name=>Destination(folder,name))) throw new InvalidDataException("Incomplete Prism installation");
                UpdateShortcut(shortcut,program,remove,clearLogin);
            },ref keepBackup);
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
    internal static bool InstallArgs(string[] args) {
        // Older in-app updaters pass --start. Never launch or grant consent during an update.
        return (args.Length==1 || (args.Length==2 && args[1]=="--start")) && args[0]=="--install";
    }
    [STAThread] static int Main(string[] args) {
        try {
            bool first;
            using (var mutex=new Mutex(true,Instance+".Setup",out first)) {
                if (!first) return 2;
                if (args.Length>0) {
                    if (args.Length==1 && args[0]=="--shortcut") AddShortcut();
                    else if (InstallArgs(args)) Deploy(false);
                    else if (args.Length==1 && args[0]=="--uninstall") Deploy(true);
                    else return 3;
                    return 0;
                }
                Application.EnableVisualStyles();
                using (var form=CreateInstaller(Detect())) Application.Run(form);
                return 0;
            }
        } catch (Exception ex) {
            if (args.Length==0) MessageBox.Show(ex.Message,Name); else Console.Error.WriteLine(ex.Message);
            return 1;
        }
    }
    static SetupState Detect() { return Inspect(Folder,Shortcut,CodexRoot()!=null); }
    internal static Form CreateInstaller(SetupState state) {
        var ui=new Form { Text=Name+"  v"+Assembly.GetExecutingAssembly().GetName().Version.ToString(3),
            Font=new Font("Segoe UI",10),AutoScaleDimensions=new SizeF(96,96),AutoScaleMode=AutoScaleMode.Dpi,
            ClientSize=new Size(572,350),BackColor=SystemColors.Window,FormBorderStyle=FormBorderStyle.FixedDialog,
            MaximizeBox=false,StartPosition=FormStartPosition.CenterScreen,Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath) };
        var title=new Label {Left=20,Top=16,Width=380,Height=36,Text=Name,Font=new Font("Segoe UI",16,FontStyle.Bold)};
        var language=new ComboBox {Name="language",Left=420,Top=20,Width=128,DropDownStyle=ComboBoxStyle.DropDownList};
        language.Items.AddRange(new object[]{"简体中文","English"});
        language.SelectedIndex=Chinese?0:1;
        var info=new Label {Left=22,Top=56,Width=528,Height=86};
        var codex=new Label {Name="codex",Left=22,Top=150,Width=350,Height=26};
        var recheck=new LinkLabel {Name="recheck",Left=394,Top=150,Width=154,Height=26,TextAlign=ContentAlignment.TopRight};
        var path=new TextBox {Left=24,Top=180,Width=524,ReadOnly=true,Text=Path.GetDirectoryName(Folder)};
        var status=new Label {Name="status",Left=22,Top=218,Width=528,Height=66};
        var remove=new Button {Name="remove",Left=24,Top=290,Width=118,Height=38,UseVisualStyleBackColor=true};
        var install=new Button {Name="install",Left=376,Top=290,Width=172,Height=38,UseVisualStyleBackColor=true};
        bool busy=false,removed=false;
        Action render=()=>{
            language.AccessibleName=L("安装器语言","Installer language");
            language.Enabled=!busy;
            info.Text=L("Windows 内嵌版 · 独立社区移植 · GPL-3.0-only\n原作 Obsidian Prism · RMvdesi 与上游贡献者\n",
                "Embedded for Windows · Community port · GPL-3.0-only\nBased on Obsidian Prism by RMvdesi and contributors\n")+
                "https://github.com/RMvdesi/obsidian-prism\nhttps://github.com/"+Signature;
            path.AccessibleName=L("安装位置","Installation folder");
            codex.Text=state.Codex?L("Codex 桌面版已就绪","Codex Desktop ready"):L("未检测到 Codex 桌面版","Codex Desktop not found");
            recheck.Text=L("重新检测","Check again");
            recheck.Enabled=!busy;
            install.Text=state.CanRemove?L("更新 / 修复","Update / repair"):L("安装 Prism","Install Prism");
            install.Enabled=!busy && state.Ready;
            remove.Text=L("卸载","Uninstall");remove.Enabled=!busy && state.CanRemove;
            status.Text=busy?L("正在处理，请稍候…","Working…"):
                removed?L("已卸载 Prism，偏好和壁纸已保留。","Prism removed. Preferences and wallpapers were kept."):
                !state.Codex?L("请先安装商店版 Codex，再点重新检测。","Install Codex from the Microsoft Store, then check again."):
                !state.Ready?L("已存在其他程序的同名快捷方式。请先将其重命名，再点重新检测。","A different shortcut uses this name. Rename it, then check again."):
                state.CanLaunch?L("已安装。请完全退出 Codex，再从开始菜单打开 ChatGPT(Prism)。","Installed. Fully quit Codex, then open ChatGPT(Prism) from Start."):
                L("安装后从开始菜单打开 ChatGPT(Prism)。首次启动需确认本机调试权限。原版 Codex 入口保持不变。",
                  "Setup adds ChatGPT(Prism) to Start. First launch asks for local debugging permission. The original shortcut stays unchanged.");
        };
        language.SelectedIndexChanged+=(s,e)=>{Chinese=language.SelectedIndex==0;render();};
        recheck.LinkClicked+=(s,e)=>{removed=false;state=Detect();render();};
        EventHandler change=async (sender,e)=>{
            if (busy) return;
            bool uninstall=sender==remove;
            if (uninstall && MessageBox.Show(ui,L("卸载 Prism 并保留偏好和壁纸？","Uninstall Prism and keep preferences and wallpapers?"),
                Name,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
            busy=true;removed=false;render();
            try {await Task.Run(()=>Deploy(uninstall));removed=uninstall;}
            catch (Exception ex) {MessageBox.Show(ui,ex.Message,Name,MessageBoxButtons.OK,MessageBoxIcon.Error);}
            finally {busy=false;state=Detect();render();}
        };
        install.Click+=change;remove.Click+=change;
        ui.FormClosing+=(s,e)=>{if (busy) e.Cancel=true;};
        ui.Controls.AddRange(new Control[]{title,language,info,codex,recheck,path,status,remove,install});
        render();
        return ui;
    }
}
