---
name: store-assets
description: 给浏览器扩展起草 Chrome 网上应用店的上架材料：各语言的商店说明、隐私权表单答案和隐私政策，并在项目里写一个用真实构建截图、生成商店截图和宣传图块的脚本；写好后把位置记进项目的 .claude/webext-release.md，供 /webext:release 上传。用户说做商店截图、写商店说明、准备上架材料时使用
argument-hint: "[可选：只做哪部分，例如只重做截图、加一种语言]"
allowed-tools:
  - Bash(git status:*)
  - Bash(git log:*)
  - Bash(git ls-files:*)
  - Bash(git grep:*)
  - Bash(file:*)
  - Bash(unzip -l:*)
---

# 生成商店上架材料

为 Chrome 网上应用店准备一个扩展的上架材料，都放在项目里，以后界面或功能变了重新生成就行：

- 各语言的商店说明
- 隐私权表单的答案，需要的话还有隐私政策
- 生成截图和宣传图块的脚本：用真实构建驱动 Chrome 截下扩展的界面，再排版成商店要的尺寸

本 skill 不碰商店后台，上传交给用户另行调用的 `/webext:release`（Codex 中为 `$webext:release`，下同）。

调用参数可以为空。Claude Code 取 `$ARGUMENTS`，Codex 取用户调用 `$webext:store-assets` 时附带的文字或本次准备材料的请求。只要求做其中一部分的（例如只重做截图、加一种语言），只做那部分，第 0、4、5 段照样做。

## 0. 看现状、定计划

**Codex**：按下面「材料放哪」的条件先检查打包范围。已经在计划模式时推迟打包。只读调研后把下方要求的计划列给用户，等用户明确批准再写材料。若当前模式仍限制写入，等切回可执行模式再做。跳过下面 Claude 专用的三步，从「先读这些再写计划」继续。

**Claude Code**：先在计划模式里定计划，用户批准后再写材料：

1. **进计划模式前，先跑一次打包命令**（见下面「材料放哪」前两条，跑不了的情况也在那里）：计划模式里不能跑会写文件的命令。
2. **进入计划模式**：不在的话，调用 EnterPlanMode 进入（工具只以名字列在延迟工具里时，先用 ToolSearch 加载它）。EnterPlanMode 不可用或用户拒绝进入时，停下来告诉用户切到计划模式（Shift+Tab）后重新输入 `/webext:store-assets`（原来带的参数照样带上），不要退回到把计划写进回复里。
3. **在计划模式里看现状、写计划**，用 ExitPlanMode 提交，用户批准即视为同意执行。批准之前不创建、修改或删除任何文件。批准时如果选了清空上下文，本 skill 第 1–5 段的细则会跟着丢掉：这个选项默认不显示，是有意接受的风险。

先读这些再写计划：

- 项目的 `.claude/webext-release.md`（有的话），以及仓库里已有的商店材料：说明、截图或截图脚本、隐私权答案、隐私政策。已有的在原处更新、沿用原来的格式，不另起一套，免得两份不一致。
- manifest：`name`、`description`、`default_locale`、`permissions`、`optional_permissions`、`host_permissions`、`optional_host_permissions`、`content_scripts`，以及各个界面的入口（`action.default_popup`、`options_ui` 或 `options_page`、`side_panel`）；`_locales/` 下有哪些语言。
- 扩展实际做什么：README、文档和源码。说明和隐私权答案里的每一句都要能在代码里找到依据。
- 项目已有的 e2e 测试里启动 Chrome、加载扩展、操作界面的辅助代码，以及构建、打 zip 的命令和输出目录。

计划里写明：

- **商店语言**：默认就是 `_locales` 里的语言，`default_locale` 是默认语言。
- **材料放哪**：说明、隐私权答案、脚本和配图文字放在一个材料目录里（默认是扩展项目目录下的 `store/`），它不能被打进上传商店的 zip。位置照实际打出来的 zip 定，不按项目结构推断：
  - 进计划模式前先跑一次项目的打包命令，用 `unzip -l` 看打进 zip 的是哪个目录。跑之前读清这个命令会生成、删掉或覆盖哪些文件：只动构建目录、zip 这类被 `.gitignore` 忽略的输出的直接跑；会动到被 git 跟踪或没被忽略的文件的，先问用户。计划里写明跑出了哪些文件。
  - 项目还没有打 zip 的命令、调用时已经在计划模式里、或用户不让先跑的：计划里定好打包命令（`/webext:release` 也要用它），写明照它推断打进 zip 的是哪个目录、依据是什么，以及照上一条读清的它会生成、删掉或覆盖哪些文件；批准后第一步跑它，用 `unzip -l` 核对，和计划不一样的停下告诉用户。
  - 材料目录放在被打包的目录外面；放不到外面的（例如打包的就是项目根目录），在打包命令里排除材料目录，写进计划。
  - 生成的图片一律输出到材料目录下固定的子目录（例如 `store/images/`，截图按语言放 `store/images/<语言>/`），把这个子目录加进 `.gitignore`，不提交：`/webext:release` 发版前要求工作区干净，没忽略的图片会让它停下，或者被一起提交。
  - 第一次生成后照第 3 段「生成后核对」里「位置」那一条再查一遍。之后 `/webext:release` 每次打包也会查 zip 里有没有材料目录下的文件。
- **截图清单**：3 到 5 张，按上传顺序排，第一张最重要。每张写明截哪个界面、界面处在什么状态、配图文字（一句标题加一句说明）。挑最能说明用途的画面，一个核心功能一张。要联网的功能、离不开某个真实网站样子的画面，写明怎么给出固定结果、怎么画（见第 3 段）。
- **配色**：沿用扩展图标和界面的颜色。

## 1. 商店说明

- 每种语言一个纯文本文件，例如 `store/description.<语言>.txt`。商店的说明不渲染 Markdown，要原样粘贴：小标题单独占一行（英文可以全大写），列表用 `•` 开头的普通行。
- 如实、具体地写扩展做什么、怎么用：商店政策要求说明和实际功能一致。不堆关键词，不写代码里没有的功能；有它防不住、做不到的地方，照实写一节。
- 用到敏感权限（浏览记录、所有网站、剪贴板等）的，说明为什么需要、数据去了哪里。
- 先写默认语言，其他语言照它翻译，结构保持一致，用当地的说法（例如繁体中文用台湾的用词，不是简体逐字转换）。
- 商店页的名称和简介直接取自包里 manifest 的 `name`、`description`（写成 `__MSG_xxx__` 的从 `_locales` 取），后台没有地方填。顺便核对 `description` 不超过 132 个字符。它们也是扩展里给用户看的文字，要改的话问用户。

## 2. 隐私权答案和隐私政策

隐私权表单的答案写在一个文件里（例如 `store/privacy.md`），用英文写：是给审核人员看的。包括：

- **单一用途**（Single purpose）：一段话说清扩展做的那一件事。
- **权限理由**：manifest 里的每个权限、每组主机权限（包括 optional 的）各写一条：哪个功能用它、拿它做什么、不拿它做什么。
- **是否使用远程代码**：MV3 不允许执行远程托管的代码，一般答 No。代码里有加载远程脚本、`eval` 远程内容的，停下告诉用户。
- **数据使用**：要勾的数据类别和三条声明。这是对商店的承诺：照代码起草每个类别勾不勾、为什么，逐条给用户确认，不要自己定。
- 商品详情页上的类别、官方网址、首页网址、支持网址，以及隐私权页上的隐私政策网址。

处理用户数据的扩展要有隐私政策。项目还没有的，照代码起草一份（例如仓库根目录的 `PRIVACY.md`），和说明、数据使用的勾选保持一致。链接指向仓库文件的，仓库必须公开、文件已经合并到默认分支，审核人员才打得开。

## 3. 截图和宣传图块

### 商店的要求

- 截图 1280×800（或 640×400），每种语言最多 5 张。默认语言的放「全球通用」，其他语言的放各自语言下。
- 小型宣传图块 440×280，顶部宣传图块 1400×560（可选）。宣传图块是全球通用的，只生成默认语言的一套。
- PNG 不能带 alpha 通道，商店会拒收。

### 脚本怎么写

脚本放在材料目录里，配图文字按语言放进单独的文件（例如 `store/copy.ts`），和排版代码分开。在 `package.json` 里加一个命令（例如 `store`），先构建、打 zip，再生成图片。

- **启动 Chrome、加载扩展**：项目有 e2e 辅助代码的直接复用，脚本也照跑 e2e 的方式运行（例如借测试框架跑，就能直接 import 那些辅助代码）。没有的，用 `puppeteer-core` 加本机 Chrome（路径允许用 `CHROME_PATH` 覆盖）：正式版 Chrome 不再认 `--load-extension`，改用 puppeteer 的 `enableExtensions: [<构建目录>]` 加 `pipe: true`。再 `waitForTarget` 等扩展的 service worker 出现，从它的 URL 读出扩展 ID；要预置的数据可以 `sw.evaluate(() => chrome.storage.local.set(...))` 直接写入。没有 background service worker 的扩展等不到它：改用 `enableExtensions: true`（`pipe: true` 照旧）启动、`browser.installExtension(<构建目录>)` 安装，从返回值取扩展 ID，预置数据在扩展页面里 `page.evaluate`。
- **固定语言**：每种语言把构建复制一份到临时目录，只留 `_locales/<语言>`，manifest 的 `default_locale` 改成它，界面语言就不会跟着本机走（macOS 上的 Chrome 不认 `--lang`）。这只管 `chrome.i18n.getMessage`：界面里用 `Intl`、`toLocaleString`、`navigator.language` 显示的日期、数字还跟着本机，每个页面再用 CDP 的 `Emulation.setLocaleOverride` 和 `Emulation.setUserAgentOverride` 的 `acceptLanguage` 固定成该语言；`chrome.i18n.getUILanguage()` 改不了，用到它的界面核对截图时留意。
- **可选权限**：headless Chrome 没法回答权限弹窗。画面需要可选权限的，在这份复制里把 `optional_permissions`、`optional_host_permissions` 挪进 `permissions`、`host_permissions`，安装时就授予。
- **虚构的网站**：截图里的网站和网页一律虚构，不出现真实的品牌、人名和账号。起一个本地 http 服务器回应所有域名，启动参数加 `--host-resolver-rules=MAP * 127.0.0.1:<端口>`；域名用保留的 `.example` 结尾，图标用 emoji 画的 SVG。content script 的 `matches` 只认 `https://` 或只认某些网站的，虚构网页上不会注入：在按语言复制的那份 manifest 里给 `content_scripts` 的 `matches` 和 `host_permissions` 加上虚构网站的地址（例如 `http://*.example/*`）；扩展只为某个真实网站服务、画面离不开那个网站的样子的，照计划里定的画法；计划里没写到的，先和用户商量。再加 `--disable-features=HttpsFirstBalancedModeAutoEnable`：新版 Chrome 访问 http 地址时会先试 https，本地服务器只有 http，页面会被拦下。要显示网站图标的，先把这些网站访问一遍、等几秒，让 Chrome 缓存下图标。
- **要联网的功能**（翻译、AI 接口、要登录的数据）：截图时不请求真实服务、不用真实账号，照计划里定的办法给出固定的结果（本地假服务、扩展里的测试开关等）；计划里没写到的，先和用户商量再往下写。
- **截扩展的界面**：headless 截不到浏览器自己的界面（工具栏、弹出窗口），所以 popup、选项页、侧边栏都以标签页打开（`chrome-extension://<ID>/<页面路径>`）。viewport 宽度设成它在浏览器里的实际宽度，`deviceScaleFactor: 2` 截得清楚，再按根元素的实际高度裁（popup 最高 600）。像用户那样点击、输入，走到要截的状态；按钮文字从 `_locales/<语言>/messages.json` 读，同一段操作代码各语言通用。网页里的界面（content script 的浮层等）在虚构网页的标签页里触发，截下整个网页区域。
- **截图前**：`emulateMediaFeatures` 固定 `prefers-color-scheme`，不跟着本机的深浅色走；加 `* { caret-color: transparent !important }` 藏起光标；等字体和图片加载完（`document.fonts.ready`、`img.decode()`）。
- **排版**：用 `page.setContent` 渲染一个正好是目标尺寸的 HTML（`deviceScaleFactor: 1`）再截图。一边是配图文字和扩展图标，另一边是用 HTML 画的简化浏览器窗口（标签栏、地址栏、工具栏上的扩展图标），截下来的界面以 data URL 嵌进去。
  - `<html lang>` 设成该语言。中文、日文按语言写字体栈（简体 `PingFang SC`、繁体 `PingFang TC`、日文 `Hiragino Sans`，后面接 Windows 上对应的字体）：排在最前面、含汉字的字体决定字形，共用一个字体栈会让繁体和日文显示成大陆字形。
  - 中文、日文没有空格可以断行，标题在哪换行用配图文字里的 `\n` 写明，配 `white-space: pre-line`。
- **输出**：每次先清空输出目录（截图按编号命名，换了顺序旧文件会残留）。文件名带编号和用途，例如 `screenshot-1-<名称>.png`、`promo-small-440x280.png`、`promo-marquee-1400x560.png`。宣传图块放在输出目录顶层，不放进各语言的截图目录：`/webext:release` 按目录数截图、上传截图。

### 生成后核对

- 跑一遍脚本，用 `file` 看每张 PNG：尺寸对，是 `8-bit/color RGB` 而不是 `RGBA`。带 alpha 的，给排版页面的 `body` 一个不透明的背景再生成。
- 位置（第一次生成和改了位置后）：再单独跑一次打包命令，`unzip -l <zip>` 里没有材料目录和图片（脚本是先打 zip 再生成图片的，只看它打的 zip 查不出图片）；`git status --porcelain --untracked-files=all` 里看不到生成的图片（不加这个参数，整个没跟踪的材料目录只显示成一行 `?? store/`，看不出图片有没有被忽略）。两项都要满足，不满足就调整材料目录的位置、打包命令的排除项或 `.gitignore`，重新生成再查。
- 每种语言的截图不超过 5 张。
- 用 Read（Codex 用可用的本地图片查看工具）逐张看图：文字没有溢出、截断或重叠，语言和字形对，界面是清单里说的状态，没有真实的网站、人名或账号，没有占位文字和报错。有问题就改脚本重新生成，不手改图片。

## 4. 记进发布配置

`/webext:release` 照项目的 `.claude/webext-release.md` 上传这些材料，Claude Code 的模板在 `${CLAUDE_PLUGIN_ROOT}/references/release-config.md`，Codex 从本 SKILL.md 所在目录读 [同一模板](../../references/release-config.md)。

- 已有配置的，更新其中的：「商店材料目录」（第 0 段定下的材料目录）、「商店图片」（生成命令；输出目录写材料目录下的图片子目录，例如 `store/images/`）、「商品详情」表（每种语言的说明文件和截图目录，默认语言注明截图放全球通用）、宣传图块的路径、隐私权答案在哪；第 0 段新定了打 zip 的命令的，还有「打包命令」和「给 Chrome 的 zip」。
- 还没有配置的，照模板新建，只填上面这几项，其余的 `<…>` 占位留着，第一次 `/webext:release` 时补上。
- 「商品详情」表第一列写后台语言下拉框里的名称，例如「英语 – en」「中文（中国） – zh-CN」；拿不准的照这个格式写，发布时在后台核对。

## 5. 收尾

- 照项目规范跑 lint、类型检查。
- 把生成的图片和起草的文字给用户过目，告诉用户：新增、改了哪些文件，怎么重新生成图片（`package.json` 里的命令），还有哪些要用户拍板（数据使用的勾选、要不要改 manifest 的名称和简介、隐私政策放在哪）。提交由用户决定。
