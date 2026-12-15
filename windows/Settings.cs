// Native Codex appearance and settings controls, 2026-12-15. GPL-3.0-only.
using System;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Automation;
using System.Windows.Forms;

internal sealed partial class Prism {
    bool applying;
    static AutomationElement Find(AutomationElement root,ControlType type,params string[] names) {
        var labels = Array.ConvertAll(names,n=>(Condition)new PropertyCondition(AutomationElement.NameProperty,n));
        return root.FindFirst(TreeScope.Descendants,new AndCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty,type),
            new PropertyCondition(AutomationElement.IsOffscreenProperty,false),new OrCondition(labels)));
    }
    static AutomationElement WaitFor(IntPtr hwnd,AutomationElement root,ControlType type,params string[] names) {
        for (int n=0;n<18 && Native.GetForegroundWindow()==hwnd;n++) {
            var value=Find(root,type,names);
            if (value!=null) return value;
            Thread.Sleep(75);
        }
        return null;
    }
    static bool InSettings(AutomationElement root) {
        return Find(root,ControlType.Edit,"搜索设置","Search settings")!=null;
    }
    static string[] Section(string id) {
        switch(id) {
            case "appearance": return new [] {"外观","Appearance"};
            case "general": return new [] {"常规","General"};
            case "notifications": return new [] {"通知","Notifications"};
            case "personalization": return new [] {"个性化","Personalization"};
            case "keys": return new [] {"键盘快捷键","Keyboard shortcuts"};
            default: return null;
        }
    }
    static string[] Palette(string theme) {
        switch(theme) {
            case "auto": return new [] {"系统","System"};
            case "obsidian": return new [] {"深色","Dark","#0E0E11","#E6E6EB"};
            case "charcoal": return new [] {"深色","Dark","#141413","#E8E5DE"};
            case "crystal": return new [] {"浅色","Light","#F4F7FB","#202735"};
            case "alabaster": return new [] {"浅色","Light","#F6F4EE","#302C26"};
            default: return null;
        }
    }
    static string ApplyPalette(IntPtr hwnd,AutomationElement root,string[] colors) {
        var radio=WaitFor(hwnd,root,ControlType.RadioButton,colors[0],colors[1]);
        if (radio==null || Native.GetForegroundWindow()!=hwnd) return "error";
        var choice=(SelectionItemPattern)radio.GetCurrentPattern(SelectionItemPattern.Pattern);
        if (!choice.Current.IsSelected) choice.Select();
        Thread.Sleep(160);
        if (!choice.Current.IsSelected) return "error";
        if (colors.Length==2) return "ok";
        var background=WaitFor(hwnd,root,ControlType.Edit,colors[0]+" 背景颜色",colors[1]+" background color",colors[1]+" Background color");
        var ink=Find(root,ControlType.Edit,colors[0]+" 墨迹颜色",colors[1]+" ink color",colors[1]+" Ink color");
        if (background==null || ink==null || Native.GetForegroundWindow()!=hwnd) return "mode";
        var bg=(ValuePattern)background.GetCurrentPattern(ValuePattern.Pattern);
        var fg=(ValuePattern)ink.GetCurrentPattern(ValuePattern.Pattern);
        if (bg.Current.IsReadOnly || fg.Current.IsReadOnly) return "mode";
        background.SetFocus(); bg.SetValue(colors[2]);
        if (Native.GetForegroundWindow()!=hwnd) return "mode";
        ink.SetFocus(); fg.SetValue(colors[3]); radio.SetFocus();
        Thread.Sleep(170);
        return String.Equals(bg.Current.Value,colors[2],StringComparison.OrdinalIgnoreCase) &&
            String.Equals(fg.Current.Value,colors[3],StringComparison.OrdinalIgnoreCase) ? "ok" : "mode";
    }
    async void OpenSettings(string id,string theme) {
        string[] section=Section(id), colors=Palette(theme);
        if (applying || !active || section==null || (theme!=null && colors==null)) return;
        var hwnd=host;
        var view=web;
        string status="error";
        applying=true;
        try {
            if (Native.GetForegroundWindow()==child.Handle) Native.SetForegroundWindow(hwnd);
            await Task.Delay(100);
            if (Native.GetForegroundWindow()!=hwnd) return;
            var root=await Task.Run(()=>AutomationElement.FromHandle(hwnd));
            bool already=await Task.Run(()=>InSettings(root));
            if (Native.GetForegroundWindow()!=hwnd) return;
            if (!already) SendKeys.SendWait("^,");
            status=await Task.Run(()=>{
                if (WaitFor(hwnd,root,ControlType.Edit,"搜索设置","Search settings")==null) return "error";
                var tab=Find(root,ControlType.Button,section);
                if (tab==null || Native.GetForegroundWindow()!=hwnd) return "error";
                ((InvokePattern)tab.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                return colors==null ? "ok" : ApplyPalette(hwnd,root,colors);
            });
            if (theme!=null && status=="ok" && !already && await Task.Run(()=>InSettings(root)) && Native.GetForegroundWindow()==hwnd)
                SendKeys.SendWait("{ESC}");
        } catch (Exception) { status="error"; }
        finally {
            applying=false;
            if (view==web) Send(new {type="settings",theme,status});
        }
    }
}
