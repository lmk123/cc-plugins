# webext

浏览器扩展（WebExtension）开发相关的 skill 合集。

## 安装

先添加市场（已添加过可跳过），再安装：

```
/plugin marketplace add https://github.com/lmk123/cc-plugins.git
/plugin install webext@lmk123
```

## Skills

| 命令 | 作用 |
| --- | --- |
| `/webext:store-assets [只做哪部分]` | 起草 Chrome 网上应用店的上架材料：各语言的商店说明、隐私权表单答案和隐私政策，并在项目里写一个用真实构建截图、生成商店截图和宣传图块的脚本；位置记进项目的 `.claude/webext-release.md`，供 `/webext:release` 上传 |
| `/webext:release [版本号或补充说明]` | 发布新版本：升版本号、跑检查、打包、打 tag 并创建 GitHub release；再通过专用 Chrome profile 和 chrome-devtools MCP 把软件包、商品详情、截图和隐私权表单提交到 Chrome 网上应用店审核；提交后下载商店签名的 crx 附到 release。只能由你输入命令调用 |

## store-assets

在项目里准备上架材料，都留在项目里，以后界面或功能变了重新生成就行：

- **商店说明**：每种语言一个纯文本文件，照代码如实写。
- **隐私权**：表单答案（英文，给审核人员看）；项目还没有隐私政策的一并起草。数据使用的勾选是对商店的承诺，会逐条问你。
- **图片**：在项目里写一个脚本，用真实构建驱动本机 Chrome 截下扩展的界面，排版成 1280×800 的截图和宣传图块；截图里的网站都是虚构的，要联网的功能怎么给出固定结果会写进计划。图片输出到材料目录下的子目录并加进 `.gitignore`，不提交。

材料目录不能被打进上传商店的 zip：进计划模式前会先跑一次打包命令，看实际打进 zip 的是哪个目录（跑不了的，计划里先推断，你批准后第一步跑一次核对），材料目录放在它外面，放不到外面的就在打包命令里排除；第一次生成后用 `unzip -l` 和 `git status` 核对，之后 `/webext:release` 每次打包也会查。

动手前会进入计划模式调研，把方案（语言、文件放哪、截图清单和配图文字）写成计划交给你批准，批准后再写；进不了计划模式时会请你切到计划模式（Shift+Tab）后重新调用。它不碰商店后台，上传交给 `/webext:release`。

## release

### 准备

- **chrome-devtools MCP**：要用一个 [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) 服务器，不用提前配。skill 会先找项目里已有的、带 `--browser-url`（或 `--browserUrl`）且连本机的那个，用它的端口；没带的会自己启动 Chrome，读不出下面那个 profile 里的登录，不用。一个能用的都没有时，它会问你可不可以给这个项目加一个本地作用域的 `chrome-webstore`：

  ```bash
  claude mcp add chrome-webstore -- npx chrome-devtools-mcp@latest --browser-url=http://127.0.0.1:9222
  ```

  本地作用域只对你、只对这个项目目录生效，存在 `~/.claude.json`，不进 git；`.mcp.json` 和已有的服务器都不动。加好后，在桌面 app 里它会在同一个文件夹开一个新会话接着发布；在 CLI 里会请你新开会话再调用。

  skill 预先放行了 `chrome-webstore` 和 `chrome-devtools` 这两个名字的只读工具（权限规则的服务器名不能用通配）；用别的名字的，查看页面时也会弹权限确认；端口不是 9222 的，检查端口的 curl 也会弹确认。

- **专用 Chrome profile**：skill 会用单独的 profile 目录 `~/.cache/chrome-web-store-profile` 开一个带远程调试端口的 Chrome，所有项目共用这一个。第一次要你自己在那个窗口里登录开发者账号，之后各项目都不用再登录；后台商品列表里找不到这个项目的商品时，skill 会告诉你当前登录的是哪个账号，请你在同一个窗口里切换或添加账号。

### 项目配置

项目特有的信息记在项目的 `.claude/webext-release.md`：版本号所在文件、检查和打包命令、发版提交直接推还是开 PR、GitHub release 的格式、发布者 ID 和商品 ID、各语言的说明文件和截图目录、隐私权表单的答案在哪、商店材料目录（每次打包后核对它没有被打进 zip）。

第一次在项目里调用时（或 `/webext:store-assets` 只填了商店材料那几项、旧配置还没有商店材料目录时），skill 会照[模板](references/release-config.md)起草或补全这个文件：能从仓库里查到的自己填，查不到的问你，起草好给你过目，随发版提交一起提交。项目里原来就有发布说明（例如项目自己的 release skill）的，会从那里搬过来。

### 不做的事

- 不注册开发者账号、不新建商品：商品要先在后台建好。
- 其他浏览器的商店（Firefox 附加组件、Edge 等）不自动上架：包会附在 GitHub release 上，要你手动上传。
