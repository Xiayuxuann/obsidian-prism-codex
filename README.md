<div align="center">

<img src="assets/logo.svg" alt="Obsidian Prism" width="88" height="88">

# Obsidian Prism for Codex

**An optical UI suite for Codex Desktop on Windows and macOS (preview)**

**English** · [简体中文](docs/README.zh-CN.md)

Prism Dock · Pixel companions · Chat ripples · Live wallpapers · Model quotas · Context and cache meter

**[Download for Windows x64](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe)** · [SHA-256](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/SHA256SUMS.txt) · **[macOS source preview](macos/README.md)**

**v0.1.12 runs inside Codex only.** Open **ChatGPT(Prism)** directly to use Prism, or the original Codex shortcut to work without it. The Mac preview still needs hardware verification.

[Quick Start](#quick-start) · [Watch the film](assets/demo/prism-codex.mp4) · [Releases](https://github.com/Xiayuxuann/obsidian-prism-codex/releases) · [Issues](https://github.com/Xiayuxuann/obsidian-prism-codex/issues) · [GPL-3.0-only](LICENSE)

[![Winter outfits, drag and drop, typing snow, the composer meter and Home Studio](assets/demo/preview.webp)](assets/demo/prism-codex.mp4)

<sub>36 seconds · 1080p · Mandarin AI narration · [Download MP4](https://github.com/Xiayuxuann/obsidian-prism-codex/raw/refs/heads/main/assets/demo/prism-codex.mp4) · [English subtitles](assets/demo/prism.en.srt) · [中文字幕](assets/demo/prism.zh-CN.srt)</sub>

<sub>The film and screenshots show Prism in a simulated workspace with sample data. Close-ups, transitions and the winter landscape are part of the film.</sub>

</div>

After [installation](#quick-start), open the top-right prism or press **Alt+Shift+P** (**Option+Shift+P** on Mac). To switch just Prism to English, use **系统 → 仅 Prism 界面 → English**. On Windows, change both interfaces with **系统 → Codex 与 Prism 语言 → English**.

This independent community port is based on [Obsidian Prism by RMvdesi and contributors](https://github.com/RMvdesi/obsidian-prism). Xiayuxuann adapted it for Codex Desktop on December 15, 2026. Neither OpenAI nor the upstream project endorses this port.

## Highlights

- **Home Studio** leaves room for the native New Chat greeting and adapts to shorter windows. Select a day in the 7-, 30-, 90-day or 26-week heatmap for a model breakdown. The Models tab lists recorded models and available reasoning levels.
- **Cursor-following composer marquee** is off by default. Enable it under **Appearance → Light & motion**. A short strip of the input border lights up in your accent color as you move the pointer. It stops when the pointer leaves or the window loses focus.
- **Composer meter** fits between the native buttons. Check remaining quotas, cache reuse and context size while typing. Open the meter for a water vial and a comparison of the latest and average cache hit rates.
- **Pixel companions** live above the composer. Drag them, change the lineup or add minis. Choose **Mascots → Task lead** to pick who writes while Codex works. With motion and pointer responses on, another companion takes over if your pick leaves the lineup. Your choice returns when they rejoin.
- **Light and motion** stay within the chat pane. New chats open with a tide of glyphs. In conversations, choose a ripple level and a dark glow style under **Appearance**. A visible wallpaper replaces the glyph layer. In embedded mode the bottom glow follows generation while the glyphs pause.
- **Prism Dock** includes three reversible scene presets and a reasoning slider. The sidebar, conversation, panels and Dock change color together without opening Settings. On Windows, Prism adjusts the background behind the native window controls when the host and Prism disagree on light or dark mode. Model changes require an explicit save.

## Preview

### Winter wardrobe

![Clawd in a red hat, Cat in pink earmuffs, Dragon wearing an ice crown and Deepy in a knit beanie](assets/demo/winter.png)

Under **Mascots → Winter outfit**, select outfits for Clawd, Cat, Dragon and Deepy individually. The three minis share one scarf switch. Turn off **Typing snow** to keep the outfits without the flakes. Snow requires typing responses and motion. Turning off winter mode restores the original sprites without forgetting your choices.

### Home Studio and model quotas

![Local usage and daily activity above the New Chat composer](assets/demo/overview.png)

The 26-week view shows month labels when space permits. Tab into the heatmap once, use the arrow keys to move between recorded days, and press Enter to select or clear a day. Home and End go to the first and last recorded days.

![Two example quota pools with five-hour and weekly windows](assets/demo/quotas.png)

Codex supplies the pool names, time windows and reset times. Several models may share one pool. If your connection requires ChatGPT sign-in, the Quotas tab shows that status. Missing data appears as `--` or an availability message.

### Context and cache

![Context capsule with latest cache hit rate, token counts and quota windows](assets/demo/usage.png)

Under **AI → Composer meter**, choose whether to show remaining quotas, cache hit rate and estimated speed. The meter adapts when native controls change size. Click it for details even when fields are hidden. Changing the cache scope here or in the popup saves it for the next launch.

If a matching local token count or context capacity is missing, Prism can show a clearly labeled percentage from the Codex context ring in English or Chinese. It does not estimate token counts from the ring. Turning off **Read local session statistics** disables this fallback too.

**Latest** uses the most recent token sample. **Average** divides all cached input tokens by all input tokens in this conversation. The cache percentage measures reuse. Account credits, when available, appear separately.

During generation, **≈ TPS** estimates output tokens per second from changes in local counters received during the same run. Open the meter to see the estimate on narrow screens. This includes time between updates, not just model decoding. Short replies may not have two samples. The estimate clears on task completion, focus loss, conversation changes or eight seconds without a fresh reading. No extra polling is required.

### Companions and Dock

![Prism Dock with four pixel companions and interaction controls](assets/demo/companions.png)

## Quick Start

### Windows x64 installer

1. Install the [Microsoft Store build of Codex Desktop](https://apps.microsoft.com/detail/9plm9xgg6vks). The Prism installer does not require Git or Node.js.
2. Download [obsidian-prism-codex-installer.exe](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe). The installer is unsigned. In the download folder, compare `Get-FileHash .\obsidian-prism-codex-installer.exe -Algorithm SHA256` with [SHA256SUMS.txt](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/SHA256SUMS.txt).
3. Run the installer and choose **Install Prism** or **Update / repair**. Fully quit Codex, then open **ChatGPT(Prism)** from Start. Read the [local debugging notice](#windows-launchers) before accepting the first-launch prompt.

**Pin to the taskbar (optional):** Search for **ChatGPT(Prism)** in Start, right-click the result and select **Pin to taskbar**. Pin the launcher, not the running Codex window. Replace any old Prism pin with this one.

**Already using Prism?** Choose **System → Maintenance → Check for updates**. The updater only offers higher versions. To switch from a source build of the same version, run the installer once and choose **Update / repair**.

### Install from source

For **Windows x64**, install the [Store build of Codex Desktop](https://apps.microsoft.com/detail/9plm9xgg6vks), Git, Node.js 22+ and the Windows .NET Framework 4.x tools. Run in PowerShell. No `npm install` is needed.

```powershell
git clone https://github.com/Xiayuxuann/obsidian-prism-codex.git
cd obsidian-prism-codex
npm run install:plugin
```

Fully quit Codex, then open **ChatGPT(Prism)** from Start. Read the [local debugging notice](#windows-launchers) before accepting the first-launch prompt. Run `npm run status` to check for `"attached": true` and `"mode": "embedded"`.

### macOS source preview

Install the official desktop app and Node.js 22+ with npm. Quit Codex with **Command+Q**. From the source root containing `macos/`, run:

```sh
npm run install:plugin
open "$HOME/Applications/ChatGPT(Prism).app"
```

Keep **ChatGPT(Prism)** in the Dock. The launcher uses the installed app and asks for permission to use a private debugging pipe. No TCP debugging port or changes to the app bundle. The preview supports one main window. Desktop language automation and the EXE updater are Windows-only. [Mac setup, limitations and removal](macos/README.md).

### Windows launchers

Setup installs Prism under `~/.gemini/config/plugins/obsidian-prism` and creates or repairs **ChatGPT(Prism)** in Start. Both shortcuts use your installed app, projects and conversations.

- **ChatGPT(Prism)** starts Codex with Prism. Do not start Codex first. There is no separate renderer, sign-in launcher or fallback mode. The helper exits when the embedded window closes.
- **Codex** opens the unmodified app without Prism. Fully quit Codex before changing shortcuts.
- **Upgrading from an older build?** Setup removes Prism's previous sign-in entry and retired runtime libraries. It preserves preferences, wallpaper data and custom shortcut icons. An unrelated shortcut with the same name must be renamed first.

**Trusted PCs only:** during this Codex session the Prism launcher opens a temporary loopback debugging port. Other local software could read or control the window. Prism checks the Store process, port owner and main page before using an isolated scripting context. Setup never grants permission. To close the port, fully quit Codex, not just Prism.

To build the unsigned graphical installer without installing, run `npm run build`, then open `dist/obsidian-prism-codex-installer.exe`. Choose **Install Prism** or **Update / repair**. Setup leaves Codex open. Launch **ChatGPT(Prism)** yourself when ready.

### First chat

1. Under **AI → Usage display**, turn on **Enable AI dashboard and vial**, **New chat dashboard**, **Context vial** and, for local history, **Read local session statistics**. Close the Dock to see the widgets.
2. In a new chat, select a populated day in the heatmap for a model breakdown, or open **Quotas**. Local token counts do not require account quotas.
3. In an existing conversation, click the meter in or beside the composer to compare the latest sample with the conversation average. If values are missing, wait for a token sample and check that the conversation title is unique.

### Language

**System → Prism only** changes the Dock, dashboard and usage meter immediately. **System → Codex and Prism language** also selects the language in Codex General settings. Keep the window in the foreground while Prism checks the selected language and the visible settings labels. The installer language is independent.

Opening **System** checks visible navigation or settings labels. In embedded mode, **New chat**, **Search** and **Plugins** follow the language Codex actually loads, even when the sidebar retains old labels. This does not translate conversations or change project names. If Codex has not applied the selected language, use **Check again** or **Open Codex General**. Prism does not modify installation files or restart Codex.

### Performance

Prism uses the Codex renderer and a Windows helper. Leaving the chat or minimizing the window pauses the scene and schedules effect buffer release after three seconds. Turning off wallpaper releases media resources without deleting the saved file.

The Dock previews slider changes immediately and saves once you pause or close it. Closing the Dock releases its controls and remembers your scroll position. Mouse movement is sampled once per frame; clicks remain immediate. Small window drags reuse the existing effects until the size settles.

Local usage checks slow to a 12-second interval in idle conversations. Starting a task or returning to the window requests a fresh reading. After a task ends, Prism makes three quick follow-up checks for late token counts. The Home dashboard keeps its 30-second interval. Disabling the dashboard releases its local history cache.

**System → Adaptive rendering** is on by default. It throttles effects after repeated slow frames, then gradually restores the selected frame rate. Scrolling the conversation or composing text with an IME holds the background still. Typing slows down effects and pauses video wallpaper. After five idle seconds, the lower glow updates about four times per second. **Effect FPS limit** defaults to 30 and can be set up to 240. This is a ceiling for effects, not a change to the Codex window's refresh rate.

### Updates and removal

To update your source installation, run these commands from the checkout, then reopen **ChatGPT(Prism)**:

```powershell
git pull --ff-only
npm run install:plugin
```

**System → Maintenance → Check for updates** checks published Windows releases, not changes on `main`. Review the notes and confirm before downloading. Prism checks the file size, GitHub-provided SHA-256 and installer version. These checks do not establish publisher identity. The installer is unsigned. The star opens the GitHub project.

To remove Prism, run `npm run uninstall:plugin` or choose **Uninstall** in the installer. Your preferences and wallpapers in local storage and `Prism.Data` are kept. Fully quit Codex and use the original shortcut.

## Data and compatibility

The following describes Windows. See [Mac data sources and privacy](macos/README.md#what-runs) for the preview.

**Where does usage come from?** The installed Codex app-server supplies model options, defaults, account activity and quotas where available. The local heatmap covers the 100 most recently modified indexed session logs in `CODEX_HOME` or `~/.codex`. It groups changes in `token_count` by local date and `turn_context` model. Repeated totals are counted once. Only dates, model names and counters reach the view. Summaries stay in memory. The meter uses the local thread ID or, when unavailable, a unique conversation title. Disable local reading under **AI → Read local session statistics**. Without local history the chart can use up to 30 days of labeled account activity, without model splits.

**No prism in the corner?** Open **ChatGPT(Prism)** again to retry an authorized session. If prompted, quit Codex completely and reopen that shortcut. If connected, press **Alt+Shift+P** and adjust **Workspace → Icon right inset**. Use **Update / repair** if the shortcut is missing.

## License and credits

Updated by Xiayuxuann on December 22, 2026. This source is embedded only on Windows and macOS (preview).

Copyright (C) 2026 RMvdesi and upstream contributors. Modified for Codex Desktop by Xiayuxuann on December 15, 2026. Distributed under [GPL-3.0-only](LICENSE). See [NOTICE](NOTICE), [third-party notices](THIRD_PARTY_NOTICES.md) and the [port record](PORT.md) for the upstream revision, source and attribution requirements.
