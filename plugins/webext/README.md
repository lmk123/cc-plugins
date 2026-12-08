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
| `/webext:release [版本号或补充说明]` | 发布新版本：升版本号、跑检查、打包、打 tag 并创建 GitHub release；再打开专用 Chrome profile，通过 chrome-devtools MCP 把软件包、商品详情、截图和隐私权表单提交到 Chrome 网上应用店审核；提交后下载商店签名的 crx 附到 release。只能由你输入命令调用 |

## release

### 准备

- **chrome-devtools MCP**：项目的 `.mcp.json` 里要有一个连到 `http://127.0.0.1:9222` 的 [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp)：

  ```json
  {
    "mcpServers": {
      "chrome-devtools": {
        "command": "npx",
        "args": ["chrome-devtools-mcp@latest", "--browser-url=http://127.0.0.1:9222"]
      }
    }
  }
  ```

- **专用 Chrome profile**：skill 会用单独的 profile 目录（默认 `~/.cache/chrome-web-store-profile`）开一个带远程调试端口的 Chrome。第一次要你自己在那个窗口里登录开发者账号，之后会记住登录。

### 项目配置

项目特有的信息记在项目的 `.claude/webext-release.md`：版本号所在文件、检查和打包命令、发版提交直接推还是开 PR、GitHub release 的格式、发布者 ID 和商品 ID、各语言的说明文件和截图目录、隐私权表单的答案在哪。

第一次在项目里调用时，skill 会照[模板](references/release-config.md)起草这个文件：能从仓库里查到的自己填，查不到的问你，起草好给你过目，随发版提交一起提交。项目里原来就有发布说明（例如项目自己的 release skill）的，会从那里搬过来。

### 不做的事

- 不注册开发者账号、不新建商品：商品要先在后台建好。
- 其他浏览器的商店（Firefox 附加组件、Edge 等）不自动上架：包会附在 GitHub release 上，要你手动上传。
