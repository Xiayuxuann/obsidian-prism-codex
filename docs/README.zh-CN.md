<div align="center">

<img src="../assets/logo.svg" alt="Obsidian Prism" width="88" height="88">

# Obsidian Prism for Codex

**为 Codex Desktop 打造的光效与交互套件，支持 Windows 和 macOS（预览）**

[English](../README.md) · **简体中文**

右侧 Prism Dock · 像素伙伴 · 对话区涟漪 · 动态壁纸 · 模型配额 · 上下文与缓存胶囊

**[Windows x64：安装最新内嵌版](#source-install)** · **[macOS：内嵌预览版](../macos/README.md#中文安装说明)**

直接打开 **Codex (Prism)** 即可。Windows 从 `main` 首次安装默认使用内嵌模式，macOS 预览版仅提供内嵌模式，待 Mac 真机验证。

<sub>[Windows 稳定版安装器](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe) · [SHA-256 校验值](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/SHA256SUMS.txt) · 暂未签名 · v0.1.8 安装后先启动兼容模式</sub>

[快速安装指南](#快速安装指南) · [观看演示](../assets/demo/prism-codex.mp4) · [版本下载](https://github.com/Xiayuxuann/obsidian-prism-codex/releases) · [反馈问题](https://github.com/Xiayuxuann/obsidian-prism-codex/issues) · [GPL-3.0-only](../LICENSE)

[![冬日换装、桌宠拖放、打字落雪、输入框用量条与新聊天看板](../assets/demo/preview.webp)](../assets/demo/prism-codex.mp4)

<sub>36 秒横屏短片 · 1080p · 普通话 AI 配音 · [下载 MP4](https://github.com/Xiayuxuann/obsidian-prism-codex/raw/refs/heads/main/assets/demo/prism-codex.mp4) · [中文字幕](../assets/demo/prism.zh-CN.srt) · [英文字幕](../assets/demo/prism.en.srt)</sub>

<sub>短片和截图在模拟工作区内展示 Prism，使用示例数据。运镜、转场和冬日雪景仅用于演示。</sub>

</div>

[安装完成](#快速安装指南)后，点击右上角棱镜图标，或按 **Alt+Shift+P**（Mac 用 **Option+Shift+P**）展开控制坞。只想切换 Prism 时，选 **System → Prism only → 简体中文**。Windows 还可在 **System → Codex and Prism language → 简体中文** 同时切换两个界面。

本项目由 Xiayuxuann 于 2026 年 12 月 15 日基于 [RMvdesi 与贡献者开发的 Obsidian Prism](https://github.com/RMvdesi/obsidian-prism) 独立移植。项目由社区维护，未经 OpenAI 或原项目官方背书。

## 功能亮点

- **新聊天看板** 支持近 7 天、30 天、90 天或 26 周的用量热力图。点击日期方格查看当天各模型用量，切到「模型」查看完整排行和推理档位。
- **输入框用量条** 在原生按钮之间显示剩余额度、缓存命中率和上下文水位。点击可打开动态试管，比较最近一次与会话平均缓存命中率。
- **像素伙伴** 常驻输入框上方，支持拖动、切换阵容、加入迷你伙伴，还可以开启冬日装扮和打字落雪。
- **对话区光效** 只在聊天区域显示。新聊天以字符潮汐入场，在「外观」中可调整对话涟漪档位、暗色辉光和光谱。显示壁纸时隐藏字符层。内嵌模式下，生成期间字符暂停，底部辉光跟随任务状态变化。
- **右侧 Prism Dock** 包含三套可撤销的场景预设和推理强度滑杆。内嵌模式下，侧栏、对话区、面板与 Dock 同步换色，无需跳到设置页。兼容模式下若客户端仍显示旧颜色，可点「打开外观设置并立即同步」。模型和推理强度需点击保存后才写入默认配置。

## 界面预览

### 冬日装扮

![Clawd 的红帽、小紫猫的粉色耳罩、白龙的冰晶冠和 Deepy 的毛球针织帽](../assets/demo/winter.png)

打开 **桌宠 → 冬日装扮**，四只主宠会换上各自的冬装，三只迷你伙伴也会戴上不同颜色的围巾。关闭开关后恢复原来的造型，同时停止落雪。

### 新聊天看板与模型配额

![本地用量汇总与每日用量](../assets/demo/overview.png)

![五小时与每周配额示例](../assets/demo/quotas.png)

配额池、统计周期和重置时间以 Codex 实际返回为准。多个模型可能共用一个额度池。如果当前连接要求使用 ChatGPT 登录，配额页会直接提示。缺失的数据会显示 `--` 或不可用原因。

### 上下文与缓存

![缓存命中率、Token 明细和配额浮窗](../assets/demo/usage.png)

**最近一次** 使用最新一条用量记录。**会话平均** 用累计缓存输入 Token 除以累计输入 Token，反映输入内容的复用比例。如果 Codex 返回账户余额，浮窗会单独显示。

### 像素伙伴与控制坞

![四个伙伴和右侧互动设置](../assets/demo/companions.png)

## 快速安装指南

<a id="source-install"></a>

### Windows x64 最新内嵌版

准备好 [商店版 Codex Desktop](https://apps.microsoft.com/detail/9plm9xgg6vks)、[WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/#download)、Git、Node.js 22+ 和 Windows .NET Framework 4.x 工具，在 PowerShell 中运行：

```powershell
git clone https://github.com/Xiayuxuann/obsidian-prism-codex.git
cd obsidian-prism-codex
npm run install:plugin
```

完全退出 Codex，从开始菜单打开 **Codex (Prism)**。首次启动时阅读[本机调试授权说明](#embedded-preview)。运行 `npm run status`，看到 `"attached": true` 和 `"mode": "embedded"` 即表示已内嵌。升级会保留原模式，详见[源码安装选项与状态](#windows-source-options)。

### macOS 源码预览版

准备好官方桌面版、Node.js 22+ 和 npm。按 **Command+Q** 完全退出 Codex，在包含 `macos/` 的源码根目录运行：

```sh
npm run install:plugin
open "$HOME/Applications/Codex (Prism).app"
```

将 **Codex (Prism)** 固定到程序坞，之后直接点击启动。首次启动需确认是否允许使用私有调试管道。不开网络调试端口，不修改原应用。预览版只支持一个主窗口，不包含 Windows 兼容层、桌面语言自动切换和 EXE 更新器。详见 [Mac 安装、使用限制与卸载](../macos/README.md#中文安装说明)。以下安装和维护步骤适用于 Windows。

### Windows 启动入口

安装根目录为 `~/.gemini/config/plugins/obsidian-prism`，保留原快捷方式和安装文件，无需再装一份 Codex。

**日常只点一次「Codex (Prism)」**，不用先开原版 Codex。可在开始菜单搜索 `Codex (Prism)`，右键将这个入口固定到任务栏。两种入口使用同一份 Codex，不需要迁移项目或对话。

| 从哪里打开 | 运行方式 |
| --- | --- |
| 开始菜单 → **Codex (Prism)** | **内嵌模式（推荐）**。复用 Codex 的渲染进程，窗口缩放和换肤更直接。仅在可信电脑上授权本机调试。 |
| 原来的 **Codex** 快捷方式 | 开启[仅通过快捷方式启动](#shortcut-only)后，只打开普通 Codex。选择兼容模式时，运行中的 Prism 会以独立 WebView2 透明层跟随窗口，不开启调试端口。 |

**版本区别：** `main` 源码版首次安装默认使用内嵌入口，升级或修复保留原模式。**v0.1.8 稳定版**也有这个入口，但安装后先启动兼容模式，尚无「仅通过 Codex (Prism) 启动」开关。

### Windows 稳定版图形安装包

适用于 Windows x64 商店版 Codex，需要 WebView2，无需 Git 或 Node.js。

1. 下载 [obsidian-prism-codex-installer.exe](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe) 和 [SHA256SUMS.txt](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/SHA256SUMS.txt)。社区构建暂未签名，请用 `Get-FileHash .\obsidian-prism-codex-installer.exe -Algorithm SHA256` 核对校验值。
2. 双击安装器，右上角可切换中文或英文。安装器会自动检测 Codex 和 WebView2。若缺少组件，复制对应下载链接，在浏览器中打开并安装，再点「重新检测」。
3. 保留「在开始菜单添加 Codex (Prism)」的勾选，点击「安装并启动」（源码版为「安装 Prism」）。已有旧版时点「更新 / 修复」。
4. 如果 Codex 正在运行，请先保存工作并完全退出。直接从开始菜单打开 **Codex (Prism)**，首次启动时确认是否允许本机调试。点击右上角棱镜，在 **系统 → 维护** 查看实际运行模式。

**不希望开启本机调试？** 首次安装时取消勾选内嵌入口，点击「安装并启动」，以后用原快捷方式打开 Codex。兼容模式可勾选「登录 Windows 时启动 Prism」，否则下次登录后请在安装器中点「启动 Prism」。

无人值守安装：在 PowerShell 运行 `./obsidian-prism-codex-installer.exe --install --start`。v0.1.8 会启动兼容模式；源码版首次安装只创建内嵌入口，待你主动打开。安装器不会自动授权调试。

<a id="embedded-preview"></a>

### 内嵌模式与兼容模式

**找不到新入口？** 重新打开安装器，点击「在开始菜单添加 Codex (Prism)」，无需重装。若同名快捷方式属于其他程序，安装器不会覆盖它。

安装器会优先使用本机应用自带的 ChatGPT 图标，按安装时 Windows 开始菜单的深浅主题选择对应版本。更新会保留自定义快捷方式图标。

**能直接切换吗？** 用原入口启动的窗口需要完全退出后再切换。已授权且从 **Codex (Prism)** 启动的窗口可再次点击该入口尝试重连，无需先关闭当前窗口。

内嵌模式在 Codex 页面内渲染，根据页面布局事件跟随输入框，选中配色后立即更新桌面窗口。此模式不启动独立 WebView2，实际内存节省量取决于工作负载。首次使用会导入可用的兼容模式偏好，此后两种模式各自保存设置和本地壁纸。

**仅在可信电脑上使用：** 此入口在 Codex 运行期间开启随机本机调试端口，其他本机程序也可能通过它读取或控制窗口。Prism 核对商店版进程、端口归属和主页面后，在隔离的脚本环境中运行。只有关闭「仅通过 Codex (Prism) 启动」或使用 v0.1.8 时，连接失败才会回退到兼容模式。只退出 Prism 不会关闭调试端口；完全退出 Codex 后从原快捷方式打开，即可在无调试端口的情况下使用 Codex。登录自启动不会启用调试端口。

<a id="shortcut-only"></a>

### 仅通过快捷方式启动（源码版）

从 [`main` 源码部署](#source-install)后，打开 **Codex (Prism)**，进入 **系统 → 维护 → 仅通过 Codex (Prism) 启动**。首次安装选择内嵌时默认开启。此开关只在内嵌模式下显示，老用户可在这里手动开启。

- 开启后，原快捷方式只打开 Codex。登录 Windows 时不再常驻监视进程，关闭内嵌窗口后辅助进程退出，内嵌连接失败也不会自动加载 WebView2。
- 想恢复自动跟随，可在控制坞关闭开关，或打开同一份源码构建的安装器，点击「恢复兼容模式」。切回原快捷方式前，请完全退出 Codex。
- 更新会保留 `Prism.Data/shortcut-only` 中的选择。它不会授予调试权限。更新后请重新打开 **Codex (Prism)**。

### 第一次使用看板和试管

1. 在 **AI → 用量显示** 打开「启用 AI 看板与试管」「新聊天看板」「上下文试管」。需要本地历史时再开启「读取本地会话统计」。**收起控制坞**后查看这些组件。
2. 在新聊天中点击热力图里有记录的日期，查看当天各模型用量；切换到「配额」查看剩余额度。账号未提供配额时，仍可显示本机 Token 用量。
3. 已有对话中，点击输入框内或旁边的用量条，比较最近一次与会话平均缓存命中率。没有数据时，等本次对话产生用量记录，并检查会话是否重名。

### 切换语言

**系统 → 仅 Prism 界面** 会立即切换控制坞、看板和用量胶囊。**系统 → Codex 与 Prism 语言** 还会在 Codex 的常规设置中选择对应的应用语言。切换期间请保持 Codex 在前台，Prism 会核对选项和设置页的实际文字。安装器右上角的语言只影响安装器。

打开**系统**时，Prism 会检查实际可见的导航或设置文字。内嵌模式会让侧栏中仍显示旧语言的「新聊天」「搜索」「插件」跟随 Codex 实际加载的语言，不翻译对话或改动项目名称。若桌面端仍未应用所选语言，可点**重新检查**或**打开 Codex 常规设置**。Prism 不修改 Codex 安装文件，也不会重启客户端。

### 性能与休眠

兼容模式在静止时降低输入轮询频率，连续 12 秒无交互后请求 WebView2 降低内存占用。内嵌模式复用 Codex 渲染进程，保留 Windows 辅助进程。对比内存时，请在同一会话、相同特效下，比较 Codex、Prism 及其 WebView2 子进程的私有工作集合计。减少独立渲染进程不代表能省下其全部内存。

切到非聊天页面或最小化 Codex 时暂停场景，3 秒后释放特效缓冲。兼容模式下最小化 45 秒后，Prism 还会释放 WebView2 渲染层，恢复窗口时自动连接。关闭壁纸会释放媒体资源，保留已保存的文件。若配额接口要求登录，自动检查会降到每 10 分钟一次，仍可手动刷新。

<a id="windows-source-options"></a>

### Windows 源码安装选项与状态

首次安装自动创建开始菜单入口。完全退出已打开的 Codex，直接启动 **Codex (Prism)**，再检查连接状态。若升级后缺少入口，可单独运行 `.\dist\obsidian-prism-codex-installer.exe --shortcut` 补建。

```powershell
npm run status
```

首次构建从 NuGet 下载固定版本的 WebView2 SDK，并校验 SHA-256。无需运行 `npm install`。首次安装想用兼容模式，请运行 `npm run install:plugin -- --overlay`；若还需要登录自启动，改用 `--startup`。`--no-startup` 关闭登录自启动。升级时不更改启动模式。

`attached: true` 表示 Prism 已连接到当前 Codex 窗口。`mode` 为 `embedded` 表示内嵌，`overlay` 表示兼容模式，未连接渲染层时为 `null`。`shortcutOnly: true` 优先于已保存的 `startAtLogin` 设置，此时关闭 Codex 后看到 `daemonAlive: false` 是正常现象。

### 更新与卸载

**已经在用 v0.1.8 预览版？** 插件只提示版本号更高的更新。请手动运行一次 [v0.1.8 正式版安装器](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/download/v0.1.8/obsidian-prism-codex-installer.exe)，点击「更新 / 修复」。

**图形卸载：** 重新打开安装器，点「卸载」并确认。安装器会移除 Prism、自启动项和本插件的快捷方式，保留偏好及壁纸。完全退出 Codex 后，从原快捷方式重新打开即可。v0.1.8 中，即使缺少运行环境或 Prism 主程序丢失，也能卸载。

更新失败时可点「重试」，或在 v0.1.8 中点「打开发布页」，手动下载稳定版并核对校验值。

从 **v0.1.6** 起，打开 **系统 → 维护 → 检查更新**。点击新版本号可查看发布说明，点击「下载并安装」即可升级。安装器不会关闭 Codex 窗口，原有偏好、壁纸和登录自启动设置都会保留。内嵌用户请重新打开 **Codex (Prism)** 并核对运行模式；若提示 Codex 已在运行，请先完成手头工作，完全退出后再打开。旁边的小星标可打开 GitHub 项目主页。

**还在用 v0.1.5 或更早版本？** 先运行一次[最新版安装器](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe)，选择「更新 / 修复」，以后就能在控制坞内直接更新。

Prism 只在手动检查时向 GitHub 查询最新正式版，确认安装后才下载安装包。启动前核对文件大小、GitHub 提供的 SHA-256 和安装器内的版本号。校验可确认文件完整性，不能替代发布者签名。安装包暂未签名，Windows 可能会提示确认。

从 **v0.1.7** 起，检查到新版时「系统」图标会显示小红点，点击「稍后」即可清除。安装开始前可以取消下载。安装器会保留备份直到确认启动，失败时尝试恢复上一版文件。使用同版本安装器的「启动 Prism」还能修复缺失或大小异常的运行文件；主程序缺失时请使用「安装并启动」。

从源码更新也可以使用以下命令：

```powershell
git pull --ff-only
npm run install:plugin
```

运行 `npm run uninstall:plugin` 可卸载 Prism 并移除自启动项和本插件的快捷方式。兼容模式的偏好及壁纸保留在 `Prism.Data`，内嵌模式的偏好及壁纸保留在 Codex 本地浏览器存储中。如已开启调试端口，请完全退出 Codex 以关闭端口。

## 数据来源与兼容性

以下说明适用于 Windows。Mac 预览版仅按会话 ID 匹配用量，详见 [Mac 数据来源与使用限制](../macos/README.md#中文安装说明)。

**用量从哪里来？** Codex 自带的 app-server 提供模型、默认配置、账号活动和限额。热力图从 `CODEX_HOME` 或 `~/.codex` 下最近修改的 100 个已索引会话日志中提取 `token_count` 增量，按本地日期和 `turn_context` 中的模型汇总，重复的累计值只算一次。摘要仅缓存在内存，界面只收到日期、模型名和数字。内嵌模式优先按本地会话编号匹配；没有编号时，两种模式均要求标题唯一。可在 **AI → 读取本地会话统计** 关闭。缺少本机数据时，若账号提供历史记录，图表会标明账号来源，最多显示 30 天，不拆分模型。

**兼容模式如何跟随 Codex？** Windows 辅助进程通过 UI Automation 测量对话区、输入框和按钮间的空隙，在已有窗口上方绘制 WebView2 透明层。用量条会随空间收窄，无法确定安全位置时退回输入框旁。原快捷方式无需 DOM 修改或调试端口。快速缩放可能有短暂延迟。客户端升级改变控件结构后，定位与主题操作可能需要适配。

**右上角找不到棱镜？** 如果开启了「仅通过 Codex (Prism) 启动」，用原快捷方式打开时不会显示棱镜，请改用 **Codex (Prism)**。兼容模式下可在安装器点击「启动 Prism」。已连接时，按 **Alt+Shift+P** 打开控制坞，在 **工作区 → 棱镜图标右边距** 调整位置。遇到 WPF 渲染线程故障 `0x88980406` 时，Prism 会自动重试一次；一分钟内再次失败时需手动启动。

## 许可与致谢

Xiayuxuann 于 2026 年 12 月 22 日更新了社区移植版。当前源码在 Windows 上首次安装默认使用内嵌入口，并提供 macOS 内嵌预览版。

Copyright (C) 2026 RMvdesi 与上游贡献者。Xiayuxuann 于 2026 年 12 月 15 日修改并移植到 Codex Desktop。项目按 [GPL-3.0-only](../LICENSE) 发布，详见 [作者声明](../NOTICE)、[第三方许可](../THIRD_PARTY_NOTICES.md) 和 [移植记录](../PORT.md)。
