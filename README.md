<div align="center">

<img src="assets/logo.svg" alt="Obsidian Prism" width="88" height="88">

# Obsidian Prism for Codex

**An optical UI suite for Codex Desktop on Windows**

**English** · [简体中文](docs/README.zh-CN.md)

Prism Dock · Pixel companions · Chat ripples · Live wallpapers · Model quotas · Context and cache meter

**[Download for Windows x64 (stable installer)](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe)** · [SHA-256](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/SHA256SUMS.txt)

<sub>Unsigned community build · No Git or Node.js required · [Experimental launcher](#embedded-mode-experimental-v018)</sub>

[Quick Start](#quick-start) · [Watch the film](assets/demo/prism-codex.mp4) · [Releases](https://github.com/Xiayuxuann/obsidian-prism-codex/releases) · [Issues](https://github.com/Xiayuxuann/obsidian-prism-codex/issues) · [GPL-3.0-only](LICENSE)

[![Winter outfits, drag and drop, typing snow, the composer meter and Home Studio](assets/demo/preview.webp)](assets/demo/prism-codex.mp4)

<sub>36 seconds · 1080p · Mandarin AI narration · [Download MP4](https://github.com/Xiayuxuann/obsidian-prism-codex/raw/refs/heads/main/assets/demo/prism-codex.mp4) · [English subtitles](assets/demo/prism.en.srt) · [中文字幕](assets/demo/prism.zh-CN.srt)</sub>

<sub>The film and screenshots show Prism in a simulated workspace with sample data. Close-ups, transitions and the winter landscape are part of the film.</sub>

</div>

Open Codex from your usual shortcut. Click the prism in the top-right corner or press **Alt+Shift+P**. To switch just Prism to English, open **系统 → 仅 Prism 界面 → English**. To change both interfaces, use **系统 → Codex 与 Prism 语言 → English**.

This independent community port is based on [Obsidian Prism by RMvdesi and contributors](https://github.com/RMvdesi/obsidian-prism). Xiayuxuann adapted it for Codex Desktop on December 15, 2026. Neither OpenAI nor the upstream project endorses this port.

## Highlights

- **Home Studio** shows daily token use for 7, 30 or 90 days or 26 weeks. Select a square for that day's model breakdown. The Models tab lists all recorded models and the available reasoning levels.
- **Composer meter** fits between the native buttons. Check remaining quotas, cache reuse and context size while typing. Open the meter for a water vial and a comparison of the latest and average cache hit rates.
- **Pixel companions** live above the composer. Drag them, change the lineup, add minis or enable winter outfits and typing snow.
- **Light and motion** stay within the chat pane. New chats open with a tide of glyphs. In conversations, choose a ripple level and a dark glow style under **Appearance**. A visible wallpaper replaces the glyph layer. In embedded mode the bottom glow follows generation while the glyphs pause.
- **Prism Dock** includes three reversible scene presets and a reasoning slider. In embedded mode the sidebar, conversation, panels and Dock change color together without opening Settings. In compatibility mode, use **Open Appearance and sync now** if Codex still shows the previous colors. Model changes require an explicit save.

## Preview

### Winter wardrobe

![Clawd in a red hat, Cat in pink earmuffs, Dragon wearing an ice crown and Deepy in a knit beanie](assets/demo/winter.png)

Open **Mascots → Winter outfit** to dress the whole lineup. Each companion has its own outfit. The three minis wear matching scarves in different colors. Turn the switch off to restore the original sprites and stop the snow.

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

Use the **Windows x64 [Store build of Codex Desktop](https://apps.microsoft.com/detail/9plm9xgg6vks)** and [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/#download). Prism installs under `~/.gemini/config/plugins/obsidian-prism`. You keep your original app, files and shortcut.

### Windows installer

1. Download [obsidian-prism-codex-installer.exe](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe) and [SHA256SUMS.txt](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/SHA256SUMS.txt). The community build is unsigned. Compare the published checksum with `Get-FileHash .\obsidian-prism-codex-installer.exe -Algorithm SHA256`.
2. Double-click the installer and choose English or 简体中文 at the top right. Optionally select **Start Prism at sign-in**. Choose **Install and start** or **Update / repair**. The installer includes Prism and needs neither Git nor Node.js.
3. Open Codex normally. The installer checks whether Prism connected or is waiting for Codex. If you skipped automatic startup, use **Start Prism** after signing in again. An update preserves your startup choice, preferences and wallpaper.

For unattended installation, run `./obsidian-prism-codex-installer.exe --install --start` in PowerShell. Add `--startup` to enable sign-in startup. Setup checks WebView2 before replacing files and rolls back failed replacements.

### Embedded mode (experimental, v0.1.8)

The download above tracks **stable releases**, not preview builds. With the **v0.1.8 preview ZIP**, extract it, verify the checksum and run the installer inside. No compilation is required.

1. Setup checks Codex and WebView2 locally. If either is missing, copy its download link, open it in a browser, install the component and select **Check again**.
2. Choose **Install and start**. On a fresh install, **Add Codex (Prism) to Start** is preselected. Clear it for compatibility mode only. Updating does not add a missing shortcut. You can add it later from setup.
3. To use the embedded mode, fully quit Codex and open **Codex (Prism)** from Start. Only approve local debugging on a trusted PC. See **System → Maintenance** for the active mode. Installing alone never enables debugging.

For a source build, use `git clone --branch feature/embedded-prism https://github.com/Xiayuxuann/obsidian-prism-codex.git` in the source instructions below. After installation, `./dist/obsidian-prism-codex-installer.exe --shortcut` adds the optional launcher.

Setup uses the locally installed ChatGPT icon for this shortcut when available. It chooses a light or dark variant for the Windows Start menu at install time. Updates preserve custom shortcut icons.

If that launch falls back to the overlay, open **Codex (Prism)** again to retry without closing your window. This only works for an authorized window started with the embedded launch options.

Embedded mode runs the UI in the Codex renderer, follows the composer using DOM layout events and applies the palette to the desktop window immediately. It skips the separate WebView2 renderer; actual memory savings depend on the workload. The first run imports available overlay preferences. Subsequent settings and local wallpaper storage are separate in each mode.

**Trusted PCs only:** this optional launcher enables an ephemeral loopback debugging port for the lifetime of Codex. Other local software could read or control the window. Prism checks the Store process, port owner and main page, then uses an isolated scripting context. An unsuccessful connection falls back to the overlay. Quitting Prism alone does not close the port. Fully quit Codex and open the original shortcut to return to compatibility mode without debugging. Login startup never requests a debug port.

**Missing heatmap or vial?** In **AI → Usage display**, enable the dashboard and vial, then check the individual switches and local statistics. Local token counts do not require account quotas. If Codex requests ChatGPT sign-in, the quota panel explains why no percentage is available.

### Language

**System → Prism only** changes the Dock, dashboard and usage meter immediately. **System → Codex and Prism language** also selects the language in Codex General settings. Keep the window in the foreground while Prism checks the selected language and the visible settings labels. The installer language is independent.

Opening **System** checks visible navigation or settings labels. In embedded mode, **New chat**, **Search** and **Plugins** follow the language Codex actually loads, even when the sidebar retains old labels. This does not translate conversations or change project names. If Codex has not applied the selected language, use **Check again** or **Open Codex General**. Prism does not modify installation files or restart Codex.

### Performance

Compatibility mode slows input polling when idle and requests a lower WebView2 memory target after 12 seconds without interaction. Embedded mode uses the existing renderer and a Windows helper. Compare the combined private working sets of Codex, Prism and Prism's WebView2 processes on the same chat with the same effects. The absence of a separate renderer alone does not quantify memory savings.

Leaving a chat for another page or minimizing Codex pauses the scene and schedules effect buffer release after three seconds. In compatibility mode, Prism also releases the WebView2 surface after 45 seconds minimized and reconnects when the window returns. Turning off the wallpaper releases its media resources without deleting the saved file. If quotas require sign-in, automatic checks slow to once every ten minutes. Manual refresh remains available.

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

**Uninstall without a terminal:** reopen the installer, select **Uninstall** and confirm. It removes Prism, its own shortcut and sign-in entry, keeping your preferences and wallpaper. Fully quit Codex, then open it from its original shortcut. In v0.1.8 you can still uninstall if a prerequisite or the main Prism executable is missing.

If an update fails, choose **Retry** or, in v0.1.8, **Open releases** to visit the stable release page. Verify the checksum before running a manual download.

From **v0.1.6**, open the Prism Dock and go to **System → Maintenance → Check for updates**. Select the new version number to read the release notes, then choose **Install update**. Only Prism restarts. Your Codex window, preferences, wallpaper and sign-in setting stay in place. The small star opens the project on GitHub.

**On v0.1.5 or earlier?** Run the [latest installer](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe) once and choose **Update / repair** to get the button.

Checks are manual. Prism requests the latest stable release from GitHub and downloads the installer only after confirmation. It checks the size, GitHub-provided SHA-256 and embedded installer version before launch. This verifies integrity, not publisher identity. Windows may prompt because the installer is unsigned.

In **v0.1.7**, a dot on **System** marks an available update after a check. Choose **Later** to dismiss it or cancel a download before installation starts. Setup keeps backups until it confirms startup and attempts to restore the previous files on failure. **Start Prism** in a matching installer also repairs missing or size-mismatched runtime files. If the main executable is missing, use **Install and start**.

To update a source checkout instead:

```powershell
git pull --ff-only
npm run install:plugin
```

To remove Prism, its startup entry and its own shortcut, run `npm run uninstall:plugin`. Compatibility mode keeps preferences and wallpaper data in `Prism.Data`. Embedded mode keeps its own copy in Codex's local browser storage. Neither is erased by uninstalling. Fully quit Codex to end an existing debugging session.

## Data and compatibility

**Where does usage come from?** The installed Codex app-server supplies model options, defaults, account activity and quotas where available. The local heatmap covers the 100 most recently modified indexed session logs in `CODEX_HOME` or `~/.codex`. It groups changes in `token_count` by local date and `turn_context` model. Repeated totals are counted once. Only dates, model names and counters reach the view. Summaries stay in memory. The embedded meter uses the local thread ID when available. Without an ID, both modes require a unique conversation title. Disable local reading under **AI → Read local session statistics**. When local history is unavailable, the chart can use up to 30 days of labeled account activity, without model splits.

**How does compatibility mode work?** A Windows helper draws a transparent WebView2 surface over the existing window. Windows UI Automation measures the chat, composer and free space between buttons. The meter shrinks or moves beside the composer when that space is unavailable. The original shortcut needs no DOM changes or debugging port. Fast resizing may still show a delay. Client updates can affect positioning and theme controls.

**Where is the icon?** Open the installer and choose **Start Prism**. If it reports a connection, press **Alt+Shift+P** and adjust **Workspace → Icon right inset**. Source installs can also run `npm run status`. The sign-in option starts Prism when you sign in to Windows. If its WPF render thread fails (`0x88980406`), Prism tries to restart itself once. If the failure repeats within a minute, it stops. You can restart it manually without closing Codex.

## License and credits

Updated by Xiayuxuann on December 18, 2026 for v0.1.8. This community port adds an optional embedded launcher, discoverable usage controls and a lightweight vial renderer.

Copyright (C) 2026 RMvdesi and upstream contributors. Modified for Codex Desktop by Xiayuxuann on December 15, 2026. Distributed under [GPL-3.0-only](LICENSE). See [NOTICE](NOTICE), [third-party notices](THIRD_PARTY_NOTICES.md) and the [port record](PORT.md) for the upstream revision, source and attribution requirements.
