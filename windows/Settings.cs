// Native Codex settings adapter modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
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
            new PropertyCondition(AutomationElement.IsOffscreenProperty,false),labels.Length==1 ? labels[0] : new OrCondition(labels)));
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
        return Find(root,ControlType.Edit,"搜索设置","Search settings")!=null &&
            Find(root,ControlType.Button,Section("general"))!=null;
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
            case "obsidian": return new [] {"深色","Dark","#0E0E11","#F4F4F7"};
            case "charcoal": return new [] {"深色","Dark","#141413","#F5F1EB"};
            case "crystal": return new [] {"浅色","Light","#F4F7FB","#202735"};
            case "alabaster": return new [] {"浅色","Light","#F6F4EE","#302C26"};
            default: return null;
        }
    }
    internal static object[] ThemeEdits(string theme) {
        var colors=Palette(theme);
        if (colors==null) return null;
        var mode=new {keyPath="desktop.appearanceTheme",value=colors[1].ToLowerInvariant(),mergeStrategy="replace"};
        if (colors.Length==2) return new object[]{mode};
        var slot="desktop.appearance"+colors[1]+"ChromeTheme.";
        // Target individual keys. Preserve fonts, semantic colors, contrast and user accents.
        return new object[]{mode,
            new {keyPath=slot+"surface",value=colors[2].ToLowerInvariant(),mergeStrategy="replace"},
            new {keyPath=slot+"ink",value=colors[3].ToLowerInvariant(),mergeStrategy="replace"}};
    }
    async void SaveTheme(string theme) {
        var edits=ThemeEdits(theme);
        var view=Renderer;
        string status="error";
        if (edits!=null && active && !applying) {
            var hwnd=host;
            try {
                status=await Task.Run(()=>new Account(hwnd).Run(appearance:edits));
            } catch (Exception) { status="error"; }
        }
        if (view==Renderer) Send(new {type="themeSaved",theme,status});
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
    bool checkingLanguage;
    DateTime languageChangedAt;
    static string VisibleLanguage(AutomationElement root) {
        // Check a pair of fixed controls, never the chat text, window title or user content.
        var first=Find(root,ControlType.Button,"New chat","新聊天");
        if (first!=null) {
            bool chinese=first.Current.Name=="新聊天";
            if (Find(root,ControlType.Button,chinese ? "搜索":"Search",chinese ? "插件":"Plugins")!=null)
                return chinese ? "zh-CN":"en";
        }
        var search=Find(root,ControlType.Edit,"搜索设置","Search settings");
        if (search==null) return null;
        bool zh=search.Current.Name=="搜索设置";
        return Find(root,ControlType.Button,zh ? "常规":"General")!=null ? (zh ? "zh-CN":"en") : null;
    }
    async void CheckLanguage(bool force) {
        if (checkingLanguage || applying || !active) return;
        var hwnd=host;
        var view=Renderer;
        var changed=languageChangedAt;
        var cached=account;
        bool fresh=!force && cached!=null && cached.ConfigReadAt>changed && DateTime.UtcNow<cached.ConfigReadAt.AddSeconds(30);
        checkingLanguage=true;
        string saved=null, visible=null;
        try {
            await Task.Run(()=>{
                visible=VisibleLanguage(AutomationElement.FromHandle(hwnd));
                // Reading visible labels does not need a separate app-server process.
                if (!fresh && !force && visible!=null) return;
                if (!fresh) {
                    cached=new Account(hwnd);
                    cached.Run(configOnly:true);
                }
                if (cached.Locale=="zh-CN") saved="zh-CN";
                else if (cached.Locale=="en" || cached.Locale=="en-US") saved="en";
            });
        } catch (Exception) { /* Unknown is distinct from a confirmed mismatch. */ }
        finally {
            checkingLanguage=false;
            if (view==Renderer && !applying && changed==languageChangedAt) Send(new {type="languageState",saved,visible});
        }
    }
    static AutomationElement LanguageButton(AutomationElement label) {
        // Other preferences have similar menus. Only use the button in the App language row.
        var row=TreeWalker.ControlViewWalker.GetParent(label);
        if (row==null) return null;
        var buttons=row.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Button));
        return buttons.Count==1 ? buttons[0] : null;
    }
    static string ApplyLanguage(IntPtr hwnd,AutomationElement root,string language) {
        string target=language=="zh-CN" ? "简体中文" : "English";
        string heading=language=="zh-CN" ? "应用语言" : "App language";
        string search=language=="zh-CN" ? "搜索设置" : "Search settings";
        // General can open with this row below the fold on small windows.
        var title=new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Text),
            new OrCondition(new PropertyCondition(AutomationElement.NameProperty,"应用语言"),
                new PropertyCondition(AutomationElement.NameProperty,"App language")));
        AutomationElement label=null;
        for (int i=0;i<16 && Native.GetForegroundWindow()==hwnd;i++) {
            label=root.FindFirst(TreeScope.Descendants,title);
            if (label!=null) break;
            Thread.Sleep(85);
        }
        var button=label==null ? null : LanguageButton(label);
        if (button==null || Native.GetForegroundWindow()!=hwnd) return "error";
        if (button.Current.Name!=target) {
            if (button.Current.IsOffscreen) {
                ((ScrollItemPattern)button.GetCurrentPattern(ScrollItemPattern.Pattern)).ScrollIntoView();
                for (int i=0;i<12 && button.Current.IsOffscreen;i++) Thread.Sleep(75);
                if (button.Current.IsOffscreen || Native.GetForegroundWindow()!=hwnd) return "error";
            }
            var menu=(ExpandCollapsePattern)button.GetCurrentPattern(ExpandCollapsePattern.Pattern);
            menu.Expand();
            var option=new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.ListItem),
                new PropertyCondition(AutomationElement.NameProperty,target));
            bool selected=false;
            for (int i=0;i<16 && Native.GetForegroundWindow()==hwnd;i++) {
                Thread.Sleep(85);
                var choices=root.FindAll(TreeScope.Descendants,option);
                if (choices.Count!=1) continue;
                var item=choices[0];
                if (item.Current.IsOffscreen) {
                    ((ScrollItemPattern)item.GetCurrentPattern(ScrollItemPattern.Pattern)).ScrollIntoView();
                    continue;
                }
                if (Native.GetForegroundWindow()!=hwnd) return "error";
                ((InvokePattern)item.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                selected=true;
                break;
            }
            if (!selected) {
                if (Native.GetForegroundWindow()==hwnd) menu.Collapse();
                return "error";
            }
        }
        // The selected language can change before (or without) the translated UI loading.
        string status="error";
        for (int i=0;i<15 && Native.GetForegroundWindow()==hwnd;i++) {
            Thread.Sleep(125);
            try {
                label=root.FindFirst(TreeScope.Descendants,title);
                if (label==null) continue;
                button=LanguageButton(label);
                if (button==null || button.Current.Name!=target) { status="error"; continue; }
                if (label.Current.Name==heading && Find(root,ControlType.Edit,search)!=null) return "ok";
                status="selected";
            } catch (ElementNotAvailableException) { /* React replaced the settings row. */ }
        }
        return status;
    }
    async void OpenSettings(string id,string theme,string language=null) {
        string[] section=Section(id), colors=Palette(theme);
        if (applying || !active || section==null || (theme!=null && colors==null) ||
            (language!=null && language!="zh-CN" && language!="en")) {
            Send(new {type="settings",theme,language,status="error"});
            return;
        }
        var hwnd=host;
        var view=Renderer;
        string status="error";
        applying=true;
        try {
            if (child!=null && Native.GetForegroundWindow()==child.Handle) Native.SetForegroundWindow(hwnd);
            await Task.Delay(100);
            if (Native.GetForegroundWindow()!=hwnd) return;
            var root=await Task.Run(()=>AutomationElement.FromHandle(hwnd));
            bool already=await Task.Run(()=>InSettings(root));
            if (Native.GetForegroundWindow()!=hwnd) return;
            if (!already) SendKeys.SendWait("^,");
            status=await Task.Run(()=>{
                if (WaitFor(hwnd,root,ControlType.Edit,"搜索设置","Search settings")==null) return "error";
                var tab=WaitFor(hwnd,root,ControlType.Button,section);
                if (tab==null || Native.GetForegroundWindow()!=hwnd) return "error";
                ((InvokePattern)tab.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                if (language!=null) return ApplyLanguage(hwnd,root,language);
                return colors==null ? "ok" : ApplyPalette(hwnd,root,colors);
            });
            if ((theme!=null || language!=null) && (status=="ok" || status=="selected") && !already && Native.GetForegroundWindow()==hwnd) {
                await Task.Run(()=>{
                    var back=Find(root,ControlType.Hyperlink,"Back to app","返回应用","返回应用程序");
                    if (back!=null && Native.GetForegroundWindow()==hwnd)
                        ((InvokePattern)back.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                });
            }
        } catch (Exception) { status="error"; }
        finally {
            if (language!=null) languageChangedAt=DateTime.UtcNow;
            applying=false;
            if (view==Renderer) Send(new {type="settings",theme,language,status});
        }
    }
}
