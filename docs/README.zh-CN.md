<div align="center">

<img src="../assets/logo.svg" alt="Obsidian Prism" width="88" height="88">

# Obsidian Prism for Codex

**为 Codex Desktop 打造的光效与交互套件，支持 Windows 和 macOS（预览）**

[English](../README.md) · **简体中文**

右侧 Prism Dock · 像素伙伴 · 对话区涟漪 · 动态壁纸 · 模型配额 · 上下文与缓存胶囊

**[下载 Windows x64 安装器](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe)** · [SHA-256 校验值](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/SHA256SUMS.txt) · **[macOS 源码预览版](../macos/README.md#中文安装说明)**

**v0.1.12 只提供内嵌模式。** 使用 Prism 时直接打开 **ChatGPT(Prism)**，不用 Prism 时打开原版 Codex。macOS 仍是预览版，待 Mac 真机验证。

[快速安装指南](#快速安装指南) · [观看演示](../assets/demo/prism-codex.mp4) · [版本下载](https://github.com/Xiayuxuann/obsidian-prism-codex/releases) · [反馈问题](https://github.com/Xiayuxuann/obsidian-prism-codex/issues) · [GPL-3.0-only](../LICENSE)

[![冬日换装、桌宠拖放、打字落雪、输入框用量条与新聊天看板](../assets/demo/preview.webp)](../assets/demo/prism-codex.mp4)

<sub>36 秒横屏短片 · 1080p · 普通话 AI 配音 · [下载 MP4](https://github.com/Xiayuxuann/obsidian-prism-codex/raw/refs/heads/main/assets/demo/prism-codex.mp4) · [中文字幕](../assets/demo/prism.zh-CN.srt) · [英文字幕](../assets/demo/prism.en.srt)</sub>

<sub>短片和截图在模拟工作区内展示 Prism，使用示例数据。运镜、转场和冬日雪景仅用于演示。</sub>

</div>

[安装完成](#快速安装指南)后，点击右上角棱镜图标，或按 **Alt+Shift+P**（Mac 用 **Option+Shift+P**）展开控制坞。只想切换 Prism 时，选 **System → Prism only → 简体中文**。Windows 还可在 **System → Codex and Prism language → 简体中文** 同时切换两个界面。

本项目由 Xiayuxuann 于 2026 年 12 月 15 日基于 [RMvdesi 与贡献者开发的 Obsidian Prism](https://github.com/RMvdesi/obsidian-prism) 独立移植。项目由社区维护，未经 OpenAI 或原项目官方背书。

## 功能亮点

- **新聊天看板** 会避让 Codex 的欢迎标题，窗口变矮时优先显示热力图。支持近 7 天、30 天、90 天或 26 周的用量。点击日期方格查看当天各模型用量，切到「模型」查看完整排行和推理档位。
- **输入框跟随跑马灯** 默认关闭。在「外观 → 光效与动效」中开启后，靠近鼠标的一段输入框边缘会以当前强调色流动发光。鼠标移出或窗口失焦时停止。
- **输入框用量条** 在原生按钮之间显示剩余额度、缓存命中率和上下文水位。点击可打开动态试管，比较最近一次与会话平均缓存命中率。
- **像素伙伴** 常驻输入框上方，支持拖动、切换阵容、加入迷你伙伴。在 **桌宠 → 执笔伙伴** 选择由谁在 Codex 生成时书写。开启动态效果和指针回应后，选中的伙伴离队时会有其他伙伴接替，归队后自动恢复选择。
- **对话区光效** 只在聊天区域显示。新聊天以字符潮汐入场，在「外观」中可调整对话涟漪档位、暗色辉光和光谱。显示壁纸时隐藏字符层。内嵌模式下，生成期间字符暂停，底部辉光跟随任务状态变化。
- **右侧 Prism Dock** 包含三套可撤销的场景预设和推理强度滑杆。侧栏、对话区、面板与 Dock 同步换色，无需跳到设置页。Windows 原生窗口按钮与 Prism 主题明暗不匹配时，按钮区域会自动补上对比底色。模型和推理强度需点击保存后才写入默认配置。

## 界面预览

### 冬日装扮

![Clawd 的红帽、小紫猫的粉色耳罩、白龙的冰晶冠和 Deepy 的毛球针织帽](../assets/demo/winter.png)

打开 **桌宠 → 冬日装扮**，可以分别选择 Clawd、小紫猫、白龙和 Deepy 的冬装。三只迷你伙伴的围巾共用一个开关。单独关闭 **打字落雪** 可以保留冬装。落雪需要同时启用打字回应和动态效果。关闭冬装总开关会恢复原造型并保留各自的选择。

### 新聊天看板与模型配额

![本地用量汇总与每日用量](../assets/demo/overview.png)

26 周热力图在空间充足时显示月份。按一次 Tab 进入热力图，用方向键在有记录的日期之间移动，按 Enter 选中或取消。Home 和 End 分别跳到最早和最近有记录的一天。

![五小时与每周配额示例](../assets/demo/quotas.png)

配额池、统计周期和重置时间以 Codex 实际返回为准。多个模型可能共用一个额度池。如果当前连接要求使用 ChatGPT 登录，配额页会直接提示。缺失的数据会显示 `--` 或不可用原因。

### 上下文与缓存

![缓存命中率、Token 明细和配额浮窗](../assets/demo/usage.png)

在 **AI → 输入框用量条** 分别开关剩余额度、缓存命中率和估算输出速度。原生按钮变化时，用量条会自动让位。隐藏的字段仍可在详情里查看。在设置或详情里切换缓存统计范围，下次启动会保留选择。

当本地会话记录缺少 Token 数或上下文容量时，Prism 可以显示 Codex 原生圆环中明确标注的中英文上下文使用百分比。详情会标明来源，不会反推 Token 数。关闭 **读取本地会话统计** 后也会停用这个备用读数。

**最近一次** 使用最新一条用量记录。**会话平均** 用累计缓存输入 Token 除以累计输入 Token，反映输入内容的复用比例。如果 Codex 返回账户余额，浮窗会单独显示。

生成期间，用量条里的 **≈ TPS** 表示每秒输出的 Token 估算值。窄窗口可点击试管查看。它使用同一任务内收到的本地累计值差额和采样间隔，不增加读取频率，也不等同于模型的纯解码速度。短回复可能凑不齐两次采样。任务结束、窗口失焦、切换会话或超过 8 秒没有新读数时，估算值自动清空。

### 像素伙伴与控制坞

![四个伙伴和右侧互动设置](../assets/demo/companions.png)

## 快速安装指南

### Windows x64 安装器

1. 先安装 [微软商店版 Codex Desktop](https://apps.microsoft.com/detail/9plm9xgg6vks)。使用 Prism 安装器无需安装 Git 或 Node.js。
2. 下载 [obsidian-prism-codex-installer.exe](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/obsidian-prism-codex-installer.exe)。安装器暂未签名，请在下载目录打开 PowerShell，运行 `Get-FileHash .\obsidian-prism-codex-installer.exe -Algorithm SHA256`，与 [SHA256SUMS.txt](https://github.com/Xiayuxuann/obsidian-prism-codex/releases/latest/download/SHA256SUMS.txt) 核对。
3. 运行安装器，选择「安装 Prism」或「更新 / 修复」。完全退出 Codex，再从开始菜单打开 **ChatGPT(Prism)**。首次启动时请先阅读[本机调试授权说明](#embedded-preview)。

**固定到任务栏（可选）：** 在开始菜单搜索 **ChatGPT(Prism)**，右键点击搜索结果，选择「固定到任务栏」。请固定启动器，不要固定正在运行的 Codex 窗口。若有旧版图标，请先取消固定再重新添加。

**已安装 Prism？** 打开「系统 → 维护 → 检查更新」。更新器只提示更高的版本。从相同版本的源码构建切换到正式版时，请手动运行一次安装器，选择「更新 / 修复」。

<a id="source-install"></a>

### Windows 源码安装

准备好 [商店版 Codex Desktop](https://apps.microsoft.com/detail/9plm9xgg6vks)、Git、Node.js 22+ 和 Windows .NET Framework 4.x 工具。在 PowerShell 中运行以下命令，无需执行 `npm install`：

```powershell
git clone https://github.com/Xiayuxuann/obsidian-prism-codex.git
cd obsidian-prism-codex
npm run install:plugin
```

完全退出 Codex，从开始菜单打开 **ChatGPT(Prism)**。首次启动时请先阅读[本机调试授权说明](#embedded-preview)。运行 `npm run status`，看到 `"attached": true` 和 `"mode": "embedded"` 即表示已内嵌。

### macOS 源码预览版

准备好官方桌面版、Node.js 22+ 和 npm。按 **Command+Q** 完全退出 Codex，在包含 `macos/` 的源码根目录运行：

```sh
npm run install:plugin
open "$HOME/Applications/ChatGPT(Prism).app"
```

将 **ChatGPT(Prism)** 固定到程序坞，之后直接点击启动。首次启动需确认是否允许使用私有调试管道。不开网络调试端口，不修改原应用。预览版只支持一个主窗口，桌面语言自动切换和 EXE 更新器仅适用于 Windows。详见 [Mac 安装、使用限制与卸载](../macos/README.md#中文安装说明)。

### Windows 启动入口

安装根目录为 `~/.gemini/config/plugins/obsidian-prism`。安装器会在开始菜单创建或修复 **ChatGPT(Prism)**。两个入口共用同一份 Codex、项目和对话，无需迁移。

- **ChatGPT(Prism)**：直接启动内嵌版，不用先开 Codex。没有独立渲染窗口，不在登录时常驻，连接失败也不会切换到其他模式。关闭内嵌窗口后辅助进程退出。
- **Codex**：只打开原版应用，不加载 Prism。切换入口前请完全退出 Codex。
- **从旧版升级**：安装器会清理 Prism 旧版自启动项和已停用的运行库，保留偏好、壁纸和自定义图标。若同名快捷方式属于其他程序，请先将其重命名。

<a id="embedded-preview"></a>

**仅在可信电脑上使用：** 内嵌入口在 Codex 运行期间开启随机本机调试端口，其他本机程序也可能通过它读取或控制窗口。Prism 会核对商店版进程、端口归属和主页面，再在隔离的脚本环境中运行。安装器不会自动授予调试权限。只退出 Prism 不会关闭端口，需完全退出 Codex。

只想生成图形安装包时，运行 `npm run build`，再打开 `dist/obsidian-prism-codex-installer.exe`，选择「安装 Prism」或「更新 / 修复」。安装器暂未签名，不会关闭 Codex。完成后请自行打开 **ChatGPT(Prism)**。

### 第一次使用看板和试管

1. 在 **AI → 用量显示** 打开「启用 AI 看板与试管」「新聊天看板」「上下文试管」。需要本地历史时再开启「读取本地会话统计」。**收起控制坞**后查看这些组件。
2. 在新聊天中点击热力图里有记录的日期，查看当天各模型用量；切换到「配额」查看剩余额度。账号未提供配额时，仍可显示本机 Token 用量。
3. 已有对话中，点击输入框内或旁边的用量条，比较最近一次与会话平均缓存命中率。没有数据时，等本次对话产生用量记录，并检查会话是否重名。

### 切换语言

**系统 → 仅 Prism 界面** 会立即切换控制坞、看板和用量胶囊。**系统 → Codex 与 Prism 语言** 还会在 Codex 的常规设置中选择对应的应用语言。切换期间请保持 Codex 在前台，Prism 会核对选项和设置页的实际文字。安装器右上角的语言只影响安装器。

打开**系统**时，Prism 会检查实际可见的导航或设置文字。内嵌模式会让侧栏中仍显示旧语言的「新聊天」「搜索」「插件」跟随 Codex 实际加载的语言，不翻译对话或改动项目名称。若桌面端仍未应用所选语言，可点**重新检查**或**打开 Codex 常规设置**。Prism 不修改 Codex 安装文件，也不会重启客户端。

### 性能与休眠

Prism 复用 Codex 渲染进程，保留 Windows 辅助进程。切到非聊天页面或最小化 Codex 时暂停场景，3 秒后释放特效缓冲。关闭壁纸会释放媒体资源，保留已保存的文件。

拖动滑块时实时预览，停下或关闭控制坞时保存设置。关闭控制坞会释放控件并记住滚动位置。鼠标移动每帧只处理最后一个位置，点击即时响应。小幅拖动窗口边缘时复用当前光效画面，尺寸稳定后再重绘。

对话空闲时，本地用量检查间隔延长到 12 秒。开始生成或切回窗口时会请求新读数，生成结束后再快速补读 3 次，捕捉稍晚写入的用量。新聊天看板仍以 30 秒为周期检查，关闭看板会释放本地历史缓存。

**系统 → 自适应渲染** 默认开启。连续掉帧时自动降低光效帧率，负载恢复后逐步升回上限。滚动对话或使用中文输入法组词时保留当前背景，普通打字时降低光效帧率并暂停视频壁纸。空闲 5 秒后，底部辉光每秒约更新 4 次。**光效帧率上限** 默认 30，最高可选 240，只影响光效，不改变 Codex 窗口的刷新率。

### 更新与卸载

源码安装的用户请在仓库根目录运行以下命令，然后重新打开 **ChatGPT(Prism)**：

```powershell
git pull --ff-only
npm run install:plugin
```

**系统 → 维护 → 检查更新** 只检查已发布的 Windows 版本，不会下载 `main` 分支上的未发布改动。查看版本说明并确认后才会下载。Prism 会校验文件大小、GitHub 提供的 SHA-256 和安装器版本；这些检查不能验证发布者身份。安装器暂未签名。小星标可打开项目主页。

运行 `npm run uninstall:plugin` 或在安装器里点「卸载」即可移除 Prism。保存在本地浏览器存储和 `Prism.Data` 里的偏好与壁纸会保留。完全退出 Codex，再从原快捷方式打开即可。

## 数据来源与兼容性

以下说明适用于 Windows。Mac 预览版仅按会话 ID 匹配用量，详见 [Mac 数据来源与使用限制](../macos/README.md#中文安装说明)。

**用量从哪里来？** Codex 自带的 app-server 提供模型、默认配置、账号活动和限额。热力图从 `CODEX_HOME` 或 `~/.codex` 下最近修改的 100 个已索引会话日志中提取 `token_count` 增量，按本地日期和 `turn_context` 中的模型汇总，重复的累计值只算一次。摘要仅缓存在内存，界面只收到日期、模型名和数字。优先按本地会话编号匹配，没有编号时要求标题唯一。可在 **AI → 读取本地会话统计** 关闭。缺少本机数据时，若账号提供历史记录，图表会标明账号来源，最多显示 30 天，不拆分模型。

**右上角找不到棱镜？** 已授权的内嵌窗口可再次点击 **ChatGPT(Prism)** 尝试重连。若仍有提示，请完全退出 Codex 后重新打开该入口。已连接时，按 **Alt+Shift+P** 打开控制坞，在 **工作区 → 棱镜图标右边距** 调整位置。快捷方式丢失时，选择「更新 / 修复」。

## 许可与致谢

Xiayuxuann 于 2026 年 12 月 22 日更新了社区移植版。当前 Windows 和 macOS（预览）源码都只提供内嵌模式。

Copyright (C) 2026 RMvdesi 与上游贡献者。Xiayuxuann 于 2026 年 12 月 15 日修改并移植到 Codex Desktop。项目按 [GPL-3.0-only](../LICENSE) 发布，详见 [作者声明](../NOTICE)、[第三方许可](../THIRD_PARTY_NOTICES.md) 和 [移植记录](../PORT.md)。
