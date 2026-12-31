// Codex message adapter modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Threading.Tasks;

internal sealed partial class Prism {
    bool ready, active, home;
    PrismRelease available;
    string updateStatus="idle";
    int updatePercent;
    bool updateBusy;
    CancellationTokenSource download;
    void ReportUpdate(string status,int percent=0) {
        updateStatus=status;
        updatePercent=percent;
        Send(new { type="update", status, percent, tag=available==null ? null : available.Tag });
    }
    async void RunUpdate(bool install) {
        if (updateBusy || (install && available==null)) return;
        updateBusy=true;
        var release=available;
        available=null;
        try {
            if (!install) {
                ReportUpdate("checking");
                var version=typeof(Prism).Assembly.GetName().Version;
                available=await Task.Run(()=>PrismRelease.Check(version));
                ReportUpdate(available==null ? "current" : "available");
            } else {
                var operation=download=new CancellationTokenSource();
                ReportUpdate("downloading");
                IProgress<int> progress=new Progress<int>(p=>{
                    if (download==operation && updateStatus=="downloading") ReportUpdate("downloading",p);
                });
                // Serialize the last cancellation check with the Dock command handler.
                await Task.Run(()=>release.Install(Downloads,progress.Report,operation.Token,()=>{
                    watch.Dispatcher.Invoke((Action)(()=>{
                        operation.Token.ThrowIfCancellationRequested();
                        ReportUpdate("installing",100);
                    }));
                }));
                ReportUpdate("idle");
            }
        } catch (Exception ex) {
            var network=ex as WebException;
            using (var response=network==null ? null : network.Response as HttpWebResponse) {
                int code=response==null ? 0 : (int)response.StatusCode;
                if (download!=null && download.IsCancellationRequested) {
                    available=release;
                    ReportUpdate("available");
                } else if (ex is InvalidDataException) ReportUpdate("invalid");
                else if (code==403 || code==429) ReportUpdate("limited");
                else ReportUpdate(!install || network!=null || ex is OperationCanceledException ? "network" : "failed");
            }
        } finally {
            if (download!=null) download.Dispose();
            download=null;
            updateBusy=false;
        }
    }
    void OpenProject(string command) {
        string url=PrismRelease.Project;
        if (command=="update:notes") {
            if (available==null) return;
            url=available.Notes;
        } else if (command=="update:releases") url+="/releases/latest";
        try {
            using (Process.Start(new ProcessStartInfo(url) { UseShellExecute=true })) {}
        } catch (Exception) { Send(new {type="linkFailed"}); }
    }
    sealed class EmbeddedView {
        public int revision { get; set; }
        public string id { get; set; }
        public string title { get; set; }
        public bool home { get; set; }
        public bool visible { get; set; }
        public bool running { get; set; }
    }
    void EmbeddedMessage(string msg) {
        active=Native.GetForegroundWindow()==host && !Native.IsIconic(host);
        if (msg.StartsWith("view:")) {
            var view=json.Deserialize<EmbeddedView>(msg.Substring(5));
            if (view==null || view.revision<=embeddedRevision) return;
            embeddedRevision=view.revision;embeddedVisible=view.visible;home=view.home;
            conversationTitle=view.title;conversationId=view.id;
            ResetStats(view.running);ReadStats();
        } else if (msg=="run:on" || msg=="run:off") {
            if (home || !meterEnabled || !embeddedVisible) return;
            WakeStats(msg=="run:on");
            ReadStats();
        } else if (msg=="activity:on" || msg=="activity:off") {
            // Treat renderer focus as a wake-up hint; only native foreground state decides.
            if (msg=="activity:on" && !home) nextStats=DateTime.MinValue;
            ReadStats();
        } else if (msg=="ready") {
            if (updateStatus!="idle") ReportUpdate(updateStatus,updatePercent);
        } else ReceiveCommand(msg);
    }
    void ReceiveCommand(string msg) {
        if (msg=="usage") { nextStats=DateTime.MinValue; ReadAccount(null); }
        else if (msg=="stats:on" || msg=="stats:off" || msg=="stats:home" || msg=="stats:thread") {
            overviewEnabled=msg=="stats:on" || msg=="stats:home";
            meterEnabled=msg=="stats:on" || msg=="stats:thread";
            // Drop accumulated history when only the single-thread meter remains enabled.
            if (!overviewEnabled) local=null;
            ResetStats();
        }
        else if (msg.StartsWith("model:") && msg.Length<512) ReadAccount(msg.Substring(6));
        else if (msg.StartsWith("settings:")) OpenSettings(msg.Substring(9));
        else if (msg.StartsWith("theme:")) SaveTheme(msg.Substring(6));
        else if (msg=="checkLanguage" || msg=="refreshLanguage") CheckLanguage(msg=="refreshLanguage");
        else if (msg=="language:zh-CN" || msg=="language:en") OpenSettings("general",msg.Substring(9));
        else if (msg=="update:check" || msg=="update:install") {
            if (active) RunUpdate(msg=="update:install");
            else ReportUpdate(updateStatus,updatePercent);
        }
        else if (msg=="update:dismiss" && !updateBusy) { available=null; updateStatus="idle"; }
        else if (msg=="update:cancel" && updateStatus=="downloading" && download!=null) {
            ReportUpdate("cancelling",updatePercent);
            download.Cancel();
        }
        else if (active && (msg=="github" || msg=="update:notes" || msg=="update:releases")) OpenProject(msg);
        else if (msg == "stop") stop.Set();
        else if (msg.StartsWith("error:")) Status(msg.Substring(0,Math.Min(360,msg.Length)));
    }
    void Send(object data) {
        if (ready && embedded!=null) embedded.Post(json.Serialize(data));
    }
}
