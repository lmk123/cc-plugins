# webext

浏览器扩展（WebExtension）开发相关的 skill 合集。

## 安装

### Codex

```bash
codex plugin marketplace add lmk123/cc-plugins
codex plugin add webext@lmk123
codex mcp get chrome-webstore --json
```

新开会话后，`$webext:store-assets` 准备材料，`$webext:release` 发版。前者也可通过自然语言触发，后者只接受主动调用。两端共用 `.claude/webext-release.md` 和同一个专用 Chrome profile。Codex 先展示材料计划，等你同意再写文件。MCP 名为 `chrome-webstore`，按实际列出的工具名调用，权限由 Codex 控制。

Codex CLI 0.176.0 起，技能列表默认只给模型名字和位置，不带描述（见[官方说明](https://learn.chatgpt.com/docs/build-skills#skill-descriptions-in-codex-cli)），`store-assets` 通过自然语言触发会变得不可靠。可以直接输入 `$webext:store-assets`，或者在 `~/.codex/config.toml` 里恢复描述，再重启 Codex：

```toml
[features]
omit_skill_descriptions = false
```

### Claude Code

先添加市场（已添加过可跳过），再安装：

```
/plugin marketplace add https://github.com/lmk123/cc-plugins.git
/plugin install webext@lmk123
```

## Skills

| Claude Code | Codex | 作用 |
| --- | --- | --- |
| `/webext:store-assets [只做哪部分]` | `$webext:store-assets [只做哪部分]` | 起草 Chrome 网上应用店的上架材料：各语言的商店说明、隐私权表单答案和隐私政策，并在项目里写一个用真实构建截图、生成商店截图和宣传图块的脚本；位置记进项目的 `.claude/webext-release.md`，供 `/webext:release` 上传 |
| `/webext:release [版本号或补充说明]` | `$webext:release [版本号或补充说明]` | 发布新版本：升版本号、跑检查、打包、打 tag 并创建 GitHub release；再通过专用 Chrome profile 和 chrome-devtools MCP 把软件包、商品详情、截图和隐私权表单提交到 Chrome 网上应用店审核；提交后下载商店签名的 crx 附到 release。只能由你输入命令调用 |

## store-assets

在项目里准备上架材料，都留在项目里，以后界面或功能变了重新生成就行：

- **商店说明**：每种语言一个纯文本文件，照代码如实写。
- **隐私权**：表单答案（英文，给审核人员看）；项目还没有隐私政策的一并起草。数据使用的勾选是对商店的承诺，会逐条问你。
- **图片**：在项目里写一个脚本，用真实构建驱动本机 Chrome 截下扩展的界面，排版成 1280×800 的截图和宣传图块；截图里的网站都是虚构的，要联网的功能怎么给出固定结果会写进计划。图片输出到材料目录下的子目录并加进 `.gitignore`，不提交。

材料目录不能被打进上传商店的 zip：制订计划前会先跑一次打包命令，看实际打进 zip 的是哪个目录（跑不了的，计划里先推断，你批准后第一步跑一次核对），材料目录放在它外面，放不到外面的就在打包命令里排除；第一次生成后用 `unzip -l` 和 `git status` 核对，之后 `/webext:release` 每次打包也会查。

在 Claude Code 里，动手前会进入计划模式调研，把方案（语言、文件放哪、截图清单和配图文字）写成计划交给你批准，批准后再写；进不了计划模式时会请你切到计划模式（Shift+Tab）后重新调用。它不碰商店后台，上传交给 `/webext:release`。

## release

### 准备

- **chrome-devtools MCP**：插件自带一个 [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) 服务器 `chrome-webstore`（Claude Code 的 `/mcp` 里叫 `plugin:webext:chrome-webstore`），不用在项目里配：

  ```bash
  npx -y chrome-devtools-mcp@latest --browser-url=http://127.0.0.1:9222 --categoryPerformance=false --categoryNetwork=false --categoryEmulation=false --categoryMemory=false --devtoolsComments=false --usageStatistics=false
  ```

  它连下面那个专用 profile 的调试端口 9222，关掉了发版用不上的性能、网络、模拟、内存和 DevTools 评论几类工具，剩 25 个。装了插件的项目每个会话都会启动它，所以也关掉了它默认开着、一启动就发给 Google 的使用统计；只在调用工具时才去连 Chrome，9222 没开也显示已连接。默认开着工具搜索时，会话开始只占工具名，几百 token。不想在某个项目里带它的，在 `/mcp` 里为这个项目关掉。

  和项目里已有的 chrome-devtools-mcp 服务器不冲突：只有命令和参数都一模一样时，Claude Code 才把插件这份当重复跳过，只连项目那份。插件这份用不了时（关掉了、连不上、被当成重复），skill 会退而找项目里带 `--browser-url`（或 `--browserUrl`）且连本机的服务器，用它的端口；没带的会自己启动 Chrome，读不出那个 profile 里的登录，不用。一个能用的都没有就停下，请你在 `/mcp` 里打开插件这份。

  Claude Code 的 skill 只预先放行了插件这份的只读工具；退而用项目里的服务器时，查看页面也会弹权限确认，端口不是 9222 的，检查端口的 curl 也会弹确认。

- **专用 Chrome profile**：skill 会用单独的 profile 目录 `~/.cache/chrome-web-store-profile` 开一个带远程调试端口的 Chrome，所有项目共用这一个。第一次要你自己在那个窗口里登录开发者账号，之后各项目都不用再登录；后台商品列表里找不到这个项目的商品时，skill 会告诉你当前登录的是哪个账号，请你在同一个窗口里切换或添加账号。

### 项目配置

项目特有的信息记在项目的 `.claude/webext-release.md`：版本号所在文件、检查和打包命令、发版提交直接推还是开 PR、GitHub release 的格式、发布者 ID 和商品 ID、各语言的说明文件和截图目录、隐私权表单的答案在哪、商店材料目录（每次打包后核对它没有被打进 zip）。

第一次在项目里调用时（或 `/webext:store-assets` 只填了商店材料那几项、旧配置还没有商店材料目录时），skill 会照[模板](references/release-config.md)起草或补全这个文件：能从仓库里查到的自己填，查不到的问你，起草好给你过目，随发版提交一起提交。项目里原来就有发布说明（例如项目自己的 release skill）的，会从那里搬过来。

### 不做的事

- 不注册开发者账号、不新建商品：商品要先在后台建好。
- 其他浏览器的商店（Firefox 附加组件、Edge 等）不自动上架：包会附在 GitHub release 上，要你手动上传。
