// Codex host adapter modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Automation;
using Rect = System.Windows.Rect;

internal static class Native {
    [StructLayout(LayoutKind.Sequential)] internal struct Point { public int X,Y; }
    [StructLayout(LayoutKind.Sequential)] internal struct Rect { public int Left,Top,Right,Bottom; }
    [DllImport("user32")] internal static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] internal static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32")] internal static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    internal delegate void LocationHandler(IntPtr hook, uint kind, IntPtr hwnd, int id, int child, uint thread, uint time);
    [DllImport("user32")] internal static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module, LocationHandler callback, uint pid, uint thread, uint flags);
    [DllImport("user32")] internal static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32")] internal static extern IntPtr GetParent(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
    [DllImport("user32")] internal static extern bool GetCursorPos(out Point point);
    [DllImport("user32")] internal static extern short GetAsyncKeyState(int key);
    [DllImport("user32")] internal static extern bool ShowWindow(IntPtr hwnd, int command);
    [DllImport("user32")] internal static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32")] internal static extern bool GetClientRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32")] internal static extern bool ScreenToClient(IntPtr hwnd, ref Point point);
    [DllImport("user32")] internal static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32")] internal static extern int GetWindowLong(IntPtr hwnd, int key);
    [DllImport("user32")] internal static extern int SetWindowLong(IntPtr hwnd, int key, int value);
    [DllImport("user32")] internal static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, int flags);
    [DllImport("user32")] internal static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint vk);
    [DllImport("user32")] internal static extern bool UnregisterHotKey(IntPtr hwnd, int id);

    public static IntPtr FindCodex() {
        foreach (var name in new [] { "ChatGPT", "Codex" }) {
            var processes=Process.GetProcessesByName(name);
            try {
                foreach (var p in processes) try {
                    var hwnd = p.MainWindowHandle;
                    if (hwnd == IntPtr.Zero) continue;
                    var file = p.MainModule.FileName;
                    var dir = Path.GetDirectoryName(file);
                    if (dir.IndexOf(@"\WindowsApps\OpenAI.Codex_", StringComparison.OrdinalIgnoreCase) >= 0 &&
                        dir.EndsWith(@"\app", StringComparison.OrdinalIgnoreCase) &&
                        File.Exists(Path.Combine(dir, "resources", "codex.exe"))) return hwnd;
                } catch (InvalidOperationException) {} catch (System.ComponentModel.Win32Exception) {}
            } finally { foreach (var p in processes) p.Dispose(); }
        }
        return IntPtr.Zero;
    }
}

// Location events still move the window immediately, independently of the fallback timer.
internal sealed class HostPace {
    DateTime lastInput,nextScan;
    IntPtr lastForeground;
    public void ResetScan() { nextScan=DateTime.MinValue; }
    public bool ScanWhenIdle(DateTime now,IntPtr foreground) {
        // Full process enumeration is expensive. Check again on a focus change or a slow fallback tick.
        if (foreground==lastForeground && now<nextScan) return false;
        lastForeground=foreground;
        nextScan=now.AddSeconds(5);
        return true;
    }
    public void Touch(DateTime now) { lastInput=now; }
    public int Tick(DateTime now,bool active) {
        return !active ? 150 : (now-lastInput).TotalMilliseconds<1400 ? 16 : 32;
    }
    public bool LowMemory(DateTime now) { return (now-lastInput).TotalSeconds>=12; }
}

// Match the visible editor to its own transcript, never a sidebar or another pane.
// UI Automation runs off the input thread and never requests the editor's value.
internal sealed class Composer : IDisposable {
    readonly IntPtr host;
    AutomationElement editor, thread, body, title, container;
    bool home;
    volatile bool disposed;
    int busy, typed, dirty = 1, footerDirty=1;
    public Composer(IntPtr host) { this.host = host; }
    public bool TakeTyping() { return Interlocked.Exchange(ref typed, 0) != 0; }
    public bool Changed { get { return Volatile.Read(ref dirty) != 0; } }
    void ChangedBounds(object sender, AutomationPropertyChangedEventArgs args) { Interlocked.Exchange(ref dirty, 1); }
    void ChangedControls(object sender,StructureChangedEventArgs args) {
        Interlocked.Exchange(ref footerDirty,1);
        Interlocked.Exchange(ref dirty,1);
    }
    void Watch(AutomationElement element, bool add) {
        if (element == null) return;
        try {
            if (add) Automation.AddAutomationPropertyChangedEventHandler(element, TreeScope.Element, ChangedBounds,
                AutomationElement.BoundingRectangleProperty, AutomationElement.IsOffscreenProperty, AutomationElement.NameProperty);
            else Automation.RemoveAutomationPropertyChangedEventHandler(element, ChangedBounds);
        } catch (Exception) { /* Some Chromium builds expose only polling. */ }
    }
    void Edited(object sender, AutomationEventArgs args) { Interlocked.Exchange(ref typed, 1); }
    void Detach() {
        Watch(editor, false); Watch(thread, false); Watch(title, false);
        if (body!=null && !home) try { Automation.RemoveStructureChangedEventHandler(body,ChangedControls); }
        catch (Exception) { /* The composer may be gone. */ }
        footerDue=DateTime.MinValue;
        thread = body = title = null;
        home = false;
        if (editor == null) return;
        try { Automation.RemoveAutomationEventHandler(TextPattern.TextChangedEvent, editor, Edited); }
        catch (Exception) { /* The page may already be gone. */ }
        editor = null;
    }
    static bool HasClass(AutomationElement el, string token) {
        return (" " + el.Current.ClassName + " ").Contains(" " + token + " ");
    }
    static readonly Condition editField = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit);
    static readonly Condition toolbar = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ToolBar);
    static readonly Condition button = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button);
    static readonly Condition controls = new OrCondition(button,
        new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Image),
        new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Text),
        new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.ComboBox));
    DateTime footerDue;
    Rect footerGap=Rect.Empty, lastFooterSize=Rect.Empty;
    Rect Footer(Rect outer,Rect input) {
        if (home || body==null || input.IsEmpty || outer.IsEmpty || outer.Bottom-input.Bottom<16) return Rect.Empty;
        var size=new Rect(0,input.Bottom-outer.Top,outer.Width,outer.Height);
        if (Interlocked.Exchange(ref footerDirty,0)!=0 || DateTime.UtcNow>=footerDue || lastFooterSize!=size) {
            lastFooterSize=size;
            footerDue=DateTime.UtcNow.AddMilliseconds(760);
            footerGap=Rect.Empty;
            // Fetch only geometry and control types. Require native buttons on both sides.
            var cache=new CacheRequest { AutomationElementMode=AutomationElementMode.None };
            cache.Add(AutomationElement.BoundingRectangleProperty);
            cache.Add(AutomationElement.ControlTypeProperty);
            var occupied=new List<Rect>();
            double top=input.Bottom, bottom=outer.Bottom;
            int buttons=0;
            using (cache.Activate()) foreach (AutomationElement item in body.FindAll(TreeScope.Descendants,controls)) {
                var b=item.Cached.BoundingRectangle;
                if (b.IsEmpty || b.Bottom<=input.Bottom || !outer.IntersectsWith(b)) continue;
                occupied.Add(b);
                if (item.Cached.ControlType==ControlType.Button) {
                    buttons++; top=Math.Max(top,b.Top); bottom=Math.Min(bottom,b.Bottom);
                }
            }
            if (buttons<2 || bottom-top<16) return Rect.Empty;
            // At high zoom the model selector can extend past the composer's midpoint.
            occupied.Sort((a,b)=>a.Left.CompareTo(b.Left));
            double left=occupied[0].Right;
            foreach (var b in occupied) {
                var width=b.Left-left;
                if (width>=80 && (footerGap.IsEmpty || width>footerGap.Width))
                    footerGap=new Rect(left-outer.X,top-outer.Y,width,bottom-top);
                left=Math.Max(left,b.Right);
            }
        }
        return footerGap.IsEmpty ? Rect.Empty : Rect.Offset(footerGap,outer.X,outer.Y);
    }
    void FindThread(AutomationElement root) {
        var fields = root.FindAll(TreeScope.Descendants,editField);
        foreach (AutomationElement field in fields) {
            if (!HasClass(field, "ProseMirror") || field.Current.IsOffscreen) continue;
            var node = field;
            var box = TreeWalker.RawViewWalker.GetParent(field);
            for (int depth = 0; depth < 32; depth++) {
                node = TreeWalker.RawViewWalker.GetParent(node);
                if (node == null || node.Current.NativeWindowHandle == host.ToInt64()) break;
                var classes = " " + node.Current.ClassName + " ";
                bool isHome = classes.Contains(" group/home-composer-layout ");
                if (!isHome && !classes.Contains(" group/thread-scroll-layout ")) continue;
                editor = field;
                body = box;
                thread = node;
                home = isHome;
                if (!home && body!=null) try {
                    Automation.AddStructureChangedEventHandler(body,TreeScope.Children,ChangedControls);
                } catch (InvalidOperationException) { /* Fall back to periodic geometry checks. */ }
                if (home) {
                    var parent = TreeWalker.RawViewWalker.GetParent(node);
                    if (parent != null && HasClass(parent, "[container-name:home-main-content]")) thread = parent;
                }
                // Cache only the main content branch. Searching it skips the entire sidebar on navigation.
                var ancestor = thread;
                for (int n=0; n<14; n++) {
                    ancestor=TreeWalker.RawViewWalker.GetParent(ancestor);
                    if (ancestor==null || ancestor.Current.NativeWindowHandle!=0) break;
                    if (HasClass(ancestor,"@container/app-shell-main-content")) { container=ancestor; break; }
                }
                try { Automation.AddAutomationEventHandler(TextPattern.TextChangedEvent, editor, TreeScope.Element, Edited); }
                catch (InvalidOperationException) {}
                Watch(editor, true); Watch(thread, true);
                return;
            }
        }
    }
    DateTime titleRetry;
    string CurrentTitle() {
        if (home) return null;
        try {
            if (title==null && DateTime.UtcNow>=titleRetry) {
                titleRetry=DateTime.UtcNow.AddSeconds(1);
                var bar=AutomationElement.FromHandle(host).FindFirst(TreeScope.Descendants,toolbar);
                var label=bar==null ? null : bar.FindFirst(TreeScope.Descendants,button);
                if (label!=null && HasClass(label,"text-conversation-title")) { title=label; Watch(title,true); }
            }
            if (title!=null && !title.Current.IsOffscreen) return title.Current.Name;
        } catch (ElementNotAvailableException) { Watch(title,false); title=null; titleRetry=DateTime.MinValue; }
        return null;
    }
    public async void Measure(Action<Rect,Rect,Rect,Rect,bool,string> update) {
        if (disposed || Interlocked.Exchange(ref busy, 1) != 0) return;
        Interlocked.Exchange(ref dirty, 0);
        try {
            Rect input = Rect.Empty, pane = Rect.Empty, box = Rect.Empty, gap=Rect.Empty;
            string label=null;
            bool moved=false;
            await Task.Run(() => {
                // On navigation Chromium destroys the old editor. Resolve its replacement immediately.
                for (int attempt = 0; attempt < 2; attempt++) try {
                    if (editor == null) {
                        if (container!=null) {
                            var branch=container;
                            container=null;
                            try { FindThread(branch); } catch (ElementNotAvailableException) { Detach(); }
                        }
                        if (editor==null) FindThread(AutomationElement.FromHandle(host));
                        titleRetry=DateTime.MinValue;
                    }
                    if (editor == null) return;
                    var start = new Native.Point();
                    if (!Native.ClientToScreen(host,ref start)) return;
                    var b = editor.Current.BoundingRectangle;
                    var t = thread.Current.BoundingRectangle;
                    var outer = body==null ? b : body.Current.BoundingRectangle;
                    Rect slot=Rect.Empty;
                    try { slot=Footer(outer,b); } catch (InvalidOperationException) { footerDue=DateTime.MinValue; }
                    var origin = new Native.Point();
                    if (b.IsEmpty || b.Width < 100 || t.IsEmpty || t.Height < 80 || !t.IntersectsWith(b) ||
                        editor.Current.IsOffscreen || thread.Current.IsOffscreen || !Native.ClientToScreen(host, ref origin)) {
                        Detach();
                        continue;
                    }
                    // A cross-process read spanning two window positions is not a layout change.
                    if (origin.X!=start.X || origin.Y!=start.Y) { moved=true; return; }
                    input = Rect.Offset(b, -origin.X, -origin.Y);
                    pane = Rect.Offset(t, -origin.X, -origin.Y);
                    box = !outer.IsEmpty && outer.Contains(b) && outer.Height<=b.Height*4+8 ? Rect.Offset(outer,-origin.X,-origin.Y) : input;
                    gap=(!slot.IsEmpty && outer.Contains(slot)) ? Rect.Offset(slot,-origin.X,-origin.Y) : Rect.Empty;
                    label = CurrentTitle();
                    return;
                } catch (Exception) { input=pane=box=Rect.Empty; Detach(); }
            });
            if (disposed) { await Task.Run((Action)Detach); return; }
            if (moved) Interlocked.Exchange(ref dirty,1);
            else update(input,pane,box,gap,home,label);
        } finally { Interlocked.Exchange(ref busy, 0); }
    }
    public void Dispose() {
        disposed = true;
        if (Interlocked.Exchange(ref busy, 1) == 0) Task.Run((Action)Detach);
    }
}
