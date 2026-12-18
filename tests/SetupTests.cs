// Isolated installer transaction tests added 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;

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
    static void Main() {
        string link=Path.GetFullPath("Codex (Prism).lnk"),app=Path.GetFullPath("Prism.Windows.exe");
        Setup.ShortcutAt(link,app,ShortcutAction.Refresh);
        Check(!File.Exists(link));
        Setup.ShortcutAt(link,app,ShortcutAction.Add);
        Check(File.Exists(link));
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
