<div align="center">

<img src="assets/logo.svg" alt="Obsidian Prism" width="88" height="88">

# Obsidian Prism for Codex

**An optical UI suite for Codex Desktop on Windows**

**English** · [简体中文](docs/README.zh-CN.md)

Prism Dock · Pixel companions · Chat ripples · Live wallpapers · Model quotas · Context and cache meter

[Quick Start](#quick-start) · [Watch the film](assets/demo/prism-codex.mp4) · [Releases](https://github.com/Xiayuxuann/obsidian-prism-codex/releases) · [Issues](https://github.com/Xiayuxuann/obsidian-prism-codex/issues) · [GPL-3.0-only](LICENSE)

[![Demo of Home Studio, draggable companions, context capsule and Prism Dock](assets/demo/preview.webp)](assets/demo/prism-codex.mp4)

<sub>34 seconds · Mandarin AI narration · [Download MP4](https://github.com/Xiayuxuann/obsidian-prism-codex/raw/refs/heads/main/assets/demo/prism-codex.mp4) · [English subtitles](assets/demo/prism.en.srt) · [中文字幕](assets/demo/prism.zh-CN.srt)</sub>

<sub>The demo uses a simulated desktop and sample usage data. Some effects are for illustration only.</sub>

</div>

Open Codex from your usual shortcut. Click the prism in the top-right corner or press **Alt+Shift+P**. To switch just Prism to English, open **系统 → 仅 Prism 界面 → English**. To change both interfaces, use **系统 → Codex 与 Prism 语言 → English**.

This independent community port is based on [Obsidian Prism by RMvdesi and contributors](https://github.com/RMvdesi/obsidian-prism). Xiayuxuann adapted it for Codex Desktop on December 15, 2026. Neither OpenAI nor the upstream project endorses this port.

## Highlights

- **Home Studio** brings Overview, Models and Quotas to New Chat. See local token totals, available models and the remaining time-window allowances reported by Codex.
- **Context capsule** shows the last reported context size relative to the model's window. Open it to compare the latest cache hit rate with the conversation average.
- **Pixel companions** live above the composer. Drag them, change the lineup, add minis or enable winter outfits and typing snow.
- **Light and motion** stay within the chat pane. Choose a local image or video, change the ripple intensity, cap the frame rate or pause effects when Codex loses focus.
- **Prism Dock** has six tabs, search and a resizable panel. Theme controls use Codex's own appearance settings. Model changes are written to Codex defaults only when you save them.

## Preview

### Home Studio and model quotas

![Local usage and daily activity above the New Chat composer](assets/demo/overview.png)

![Two example quota pools with five-hour and weekly windows](assets/demo/quotas.png)

Codex supplies the pool names, time windows and reset times. Several models may share one pool. If your connection requires ChatGPT sign-in, the Quotas tab shows that status. Missing data appears as `--` or an availability message.

### Context and cache

![Context capsule with latest cache hit rate, token counts and quota windows](assets/demo/usage.png)

**Latest** uses the most recent token sample. **Average** divides all cached input tokens by all input tokens in this conversation. The cache percentage measures reuse. Account credits, when available, appear separately.

### Companions and Dock

![Prism Dock with four pixel companions and interaction controls](assets/demo/companions.png)

## Quick Start

Use the **Windows x64 Store build of Codex Desktop** with Microsoft Edge WebView2 Runtime. Prism installs under `~/.gemini/config/plugins/obsidian-prism` and leaves your Codex shortcut and installation files in place.

### Windows installer

1. Download [obsidian-prism-codex-installer.exe](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe) and [SHA256SUMS.txt](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/SHA256SUMS.txt). The community build is unsigned. Compare the published checksum with `Get-FileHash .\obsidian-prism-codex-installer.exe -Algorithm SHA256`.
2. Double-click the installer and choose English or 简体中文 at the top right. Optionally select **Start Prism at sign-in**. Choose **Install and start** or **Update / repair**. The installer includes Prism and needs neither Git nor Node.js.
3. Open Codex normally. The installer checks whether Prism connected or is waiting for Codex. If you skipped automatic startup, use **Start Prism** after signing in again. An update preserves your startup choice, preferences and wallpaper.

### Language

**System → Prism only** changes the Dock, dashboard and usage meter immediately. **System → Codex and Prism language** also selects the language in Codex General settings. Keep the window in the foreground while Prism checks the selected language and the visible settings labels. The installer language is independent.

If the selection changes but Codex stays in English, finish your work, fully quit Codex and reopen it to check. We reproduced this on Windows build `26.1212.2500.0` with Simplified Chinese selected. Prism reports the mismatch. It leaves Codex application files untouched and never forces a restart.

### Install from source

With Git, Node.js 22+ and the Windows .NET Framework 4.x tools installed, run these commands in PowerShell.

```powershell
git clone https://github.com/Xiayuxuann/obsidian-prism-codex.git
cd obsidian-prism-codex
npm run install:plugin -- --startup
npm run status
```

The build downloads the pinned WebView2 SDK from NuGet and verifies its SHA-256. No `npm install` is needed for the plugin. Use `--no-startup` to disable sign-in startup. With neither flag, the installer preserves your existing choice.

### Update and uninstall

```powershell
git pull --ff-only
npm run install:plugin
```

To remove Prism and its startup entry, run `npm run uninstall:plugin`. The installer retains preferences and local wallpaper data in `Prism.Data`. It leaves your Codex settings and other plugins untouched.

## Data and compatibility

**Where does usage come from?** The installed Codex app-server supplies models, defaults, account activity and rate limits. Local statistics use the session index and recent `token_count` records under `CODEX_HOME` or `~/.codex`. The overview includes up to 100 recently modified indexed sessions with readable counters. Prism matches a conversation by its unique title. Missing or duplicate titles leave the meter unavailable. Turn this off in **AI → Read local session statistics**. Only numeric session counters reach the overlay.

**How does the window follow Codex?** A Windows helper draws a transparent WebView2 surface over the existing window. Windows UI Automation provides the chat and composer bounds. The helper does not modify the Codex DOM or create a separate Codex launcher. Fast resizing may still show a delay. A client update that changes accessible controls can affect positioning and theme controls.

**Where is the icon?** With Codex open, run `npm run status`. Check `installed`, `daemonAlive` and `attached`. Try **Alt+Shift+P** and adjust **Workspace → Icon right inset**. Home Studio and the context capsule have separate switches in **AI → Usage display**.

## License and credits

Updated by Xiayuxuann on December 17, 2026 for the v0.1.1 installer and language settings.

Copyright (C) 2026 RMvdesi and upstream contributors. Modified for Codex Desktop by Xiayuxuann on December 15, 2026. Distributed under [GPL-3.0-only](LICENSE). See [NOTICE](NOTICE), [third-party notices](THIRD_PARTY_NOTICES.md) and the [port record](PORT.md) for the upstream revision, source and attribution requirements.
