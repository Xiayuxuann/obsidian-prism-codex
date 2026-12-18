// Isolated installer transaction tests added 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;

internal static class SetupTests {
    static void Check(bool value) { if (!value) throw new Exception("Incorrect setup transaction"); }
    static void Main() {
        string link=Path.GetFullPath("Codex (Prism).lnk"),app=Path.GetFullPath("Prism.Windows.exe");
        Setup.ShortcutAt(link,app,false);
        Check(File.Exists(link));
        Setup.ShortcutAt(link,app,false);
        Setup.ShortcutAt(link,app+".another",true);
        Check(File.Exists(link));
        bool refused=false;
        try { Setup.ShortcutAt(link,app+".another",false); } catch (IOException) {refused=true;}
        Check(refused);
        Setup.ShortcutAt(link,app,true);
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
