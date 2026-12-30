# ChatGPT(Prism) for macOS | Source preview

Independent port by Xiayuxuann, modified December 22, 2026. Based on [Obsidian Prism by RMvdesi and contributors](https://github.com/RMvdesi/obsidian-prism). GPL-3.0-only. No official endorsement. See [NOTICE](../NOTICE), [third-party notices](../THIRD_PARTY_NOTICES.md) and [changes](../PORT.md).

**Not a signed Mac release.** The renderer and installer logic have cross-platform tests. Real Codex startup, the Finder launcher, Retina scaling and performance on Apple silicon and Intel still need Mac validation. The Mac preview does not use the Windows installer or its updater.

## Install

Use Node.js 22+ with npm and an official Codex desktop app installed in `/Applications` or `~/Applications`. Open the official app normally at least once, then quit it with **Command+Q**. In Terminal, from the extracted `obsidian-prism-codex` folder or a checkout containing `macos/`, run:

```sh
npm run install:plugin
open "$HOME/Applications/ChatGPT(Prism).app"
```

No `sudo`, npm dependency install, or second copy of Codex is needed. After installation, keep **ChatGPT(Prism)** in the Dock to start in one click. The original icon remains available for plain Codex. Use the top-right prism or **Option+Shift+P**. Change Prism's language in **System → Prism only**. Choose the desktop language in Codex itself. The palette is applied to the current window and saved in Prism, not to the official app defaults.

## What runs

- The launcher checks the bundle ID and signing identity, then asks for permission before using a private Electron debugging pipe to the child it starts. This gives the helper control of that window. Only approve trusted code. No TCP debugging port, system startup service, file patch or automatic attachment to running apps. Only one recognized main window is supported. A reload or new window may require quitting and reopening.
- A small Node helper remains for the life of Codex. **Quit Prism** removes the UI and stops statistics. Do not force-quit the helper: closing the pipe can quit Codex. Quit Codex normally before reinstalling or uninstalling.
- The bundled Codex app-server supplies available quotas and models. Saving model defaults requires a click. If a method is unavailable, its data is omitted. For local statistics, Prism scans up to 100 recently modified indexed session logs in `CODEX_HOME` (default `~/.codex`), keeping token counts, dates and model names in memory. Local thread counts require an exact thread ID, never a title. If counts or capacity are missing, the meter can display the native Codex context percentage. Disable both sources under **AI → Read local session statistics**.
- If startup fails, check Node, fully quit Codex and retry. If the app blocks private pipes or changes its main page, use the ordinary icon. Do not disable macOS security checks or re-sign Codex. The source preview has no overlay fallback.

## Maintenance

`npm run status` checks installed files, not a live connection. Run `npm run install:plugin` from a newer source folder to update and renew consent. `npm run uninstall:plugin` removes only the managed `~/Applications/ChatGPT(Prism).app` and `~/.gemini/config/plugins/obsidian-prism/Prism.macOS`. Prism settings and wallpapers in the Codex browser profile remain. `npm run build` produces a source archive under `dist/` on macOS.

## 中文安装说明

这是 **macOS 源码预览版**，尚未在 Mac 真机上验证官方应用启动、Finder 入口、Retina 缩放和资源占用，不是已签名的正式安装包。准备好 Node.js 22+、npm，并将官方 Codex 安装到 `/Applications` 或 `~/Applications`。先正常打开一次原版，再用 **Command+Q** 完全退出。

在解压出的 `obsidian-prism-codex` 根目录打开终端，执行上面的两条安装命令。无需管理员权限、无需 `npm install`，也不用再安装一份 Codex。之后可将 **ChatGPT(Prism)** 固定到程序坞，直接点击启动。原图标仍然打开普通版。点击右上角棱镜或按 **Option+Shift+P** 打开面板。Prism 语言在「系统 → 仅 Prism 界面」切换，客户端语言仍在 Codex 中设置。主题跟随 Prism 保存，不改原版默认配色。

首次打开会请求允许通过私有调试管道控制本次启动的窗口。仅在信任源码时允许。不开网络调试端口，不连接已在运行的应用，不修改官方安装包。暂时只支持单主窗口，重载后可能需要重新启动。若不兼容，请使用原图标，不要关闭系统安全检查。**退出 Prism** 只撤销界面并停止统计，管道助手会留到 Codex 退出。不要强制结束助手，否则可能同时退出 Codex。

模型和配额由客户端自带的 app-server 提供，模型默认值需要主动保存。本地热图最多汇总 100 个最近修改的已索引会话，仅在内存保留日期、模型与用量计数。本地用量只按会话 ID 匹配，不读取标题。缺少计数或上下文容量时，试管可以显示 Codex 原生上下文百分比。在「AI → 读取本地会话统计」中可以同时关闭这两种读数。

`npm run status` 检查安装文件，不代表已连接。完全退出后在新版本目录重新执行安装命令即可更新，首次启动需要重新授权。`npm run uninstall:plugin` 移除专属目录和启动入口，保留浏览器中的 Prism 偏好与壁纸。Windows 更新器不适用于 Mac。
