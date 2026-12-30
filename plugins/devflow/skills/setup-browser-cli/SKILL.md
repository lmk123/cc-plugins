---
name: setup-browser-cli
description: 给项目配置 playwright-cli 或 chrome-devtools CLI，替换掉对应的浏览器 MCP：锁定版本安装、写配置和使用约定、装官方 skill；配过的项目再运行就是升级
argument-hint: "[可选：playwright | chrome-devtools | both，加补充说明]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git ls-files:*)
  - Bash(git grep:*)
  - Bash(git check-ignore:*)
  - Bash(npm view:*)
---

# 给项目配置浏览器 CLI

让编程助手用命令行操作浏览器，不再依赖 MCP 服务器。用户主动调用本技能就是同意：安装依赖、改项目配置和文档、删掉项目里被替换的 MCP 条目。**不提交、不推送**，改动留在工作区给用户看。

调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）。

全程在仓库根目录操作。下文的参数以 0.1.27 版 `playwright-cli` 和 1.17.0 版 `chrome-devtools` 为准，装到的版本更新时先看 `--help`，不一致的以 `--help` 为准。

## 1. 摸清现状

- **未提交的改动**：`git status --short`。后面要改的文件（`package.json`、锁文件、`.mcp.json`、`.gitignore`、项目文档等）已有未提交改动的，告诉用户会混在一起，问要不要继续。
- **包管理器**：看锁文件和 `packageManager`，以及是不是 workspace。
- **浏览器 MCP**：项目里的 `.mcp.json` 和 `.codex/config.toml`，找运行 `@playwright/mcp` 或 `chrome-devtools-mcp` 的条目，记下名字、全部参数和 `env`。按运行的包认，不要只看条目名。
- **已经配好的 CLI**：看项目规则里有没有用 `playwright-cli` 或 `chrome-devtools` 命令的约定，有就是配过，记下里面的启动命令、会话名和收尾命令。不要只看依赖，`chrome-devtools-mcp` 可能是给 MCP 装的。
- **引用**：用 `git grep -n -i -E` 找 `mcp__<条目名>__`、`browser_[a-z_]+`、`playwright.?mcp`、`chrome.?devtools`，分清哪些是在教助手用 MCP，哪些和这次无关（例如业务代码、历史记录）。
- **自己找 `playwright-core` 的脚本**：搜 `playwright-core`。`@playwright/cli` 带的是 alpha 版，从 `node_modules/.pnpm` 里挑最高版本的脚本装完后会选错，要改成从真正依赖它的那个包解析。

## 2. 选 CLI

参数指定了就照做。没指定：已经配好的 CLI 都升级，项目里还有的 MCP 也换成对应的 CLI；两样都没有才装 `playwright-cli`。

| | `playwright-cli` | `chrome-devtools` |
| --- | --- | --- |
| npm 包 | `@playwright/cli` | `chrome-devtools-mcp`（CLI 和 MCP 服务器在同一个包里） |
| 适合 | 日常操作页面、验收、看请求 | 性能、内存、Lighthouse、CSS 来源、调试浏览器扩展 |
| 连用户日常的 Chrome | 通过 Playwright Extension，只控制自己开的和用户选的标签页，能留在后台 | `--autoConnect`，能碰到整个 profile 的窗口，每次连接要用户在 Chrome 里点允许 |

只替换选中的 CLI 对应的 MCP。用户指定的和项目里现有的不是同一种时（例如现有 Chrome DevTools MCP，参数是 `playwright`），问用户原来的 MCP 留不留。

## 3. 安装

装成根目录的开发依赖，精确锁定版本，已经装过的升到最新：

| 包管理器 | 安装 | 命令前缀 |
| --- | --- | --- |
| pnpm | `pnpm add -D -E <包>@latest`，workspace 加 `-w` | `pnpm exec` |
| npm | `npm install -D -E <包>@latest` | `npx --no-install` |
| yarn | `yarn add -D -E <包>@latest`，v1 的 workspace 加 `-W` | `yarn` |
| 没有 `package.json` | 不装，也不要为此新建 `package.json`；用 `npm view <包> version` 查出版本 | `npx -y @playwright/cli@<版本>` 代替 `playwright-cli`；`npx -y -p chrome-devtools-mcp@<版本> chrome-devtools` 代替 `chrome-devtools` |

- 不要改成全局安装：各项目要能各自锁定版本，换电脑后装依赖就能用。
- pnpm 提示这两个包的 `skills` 或构建脚本等待批准时不用批准，不影响使用，官方 skill 在第 5 步装。

下文的命令省略前缀，执行和写进文档时都要带上。

## 4. 配置

先给每个选中的 CLI 定一份**启动方式**：完整的启动命令（含参数）、会话名（每个任务不同，还是固定一个）、收尾命令。后面写约定、验证都照它来。取第一个有的，用户调用时另有说明的以用户为准：

1. **项目规则里已有的约定**：照抄，不要按 MCP 或默认值重定。MCP 已经删了，从现状里推不出当初的选择。
2. **原来 MCP 的参数**：按下面的表对应。**两种 CLI 的默认值都和 MCP 相反**：MCP 默认开有界面的浏览器并保存登录，CLI 默认无界面、关掉就清空。所以 MCP 没写的参数也要对应。
3. **默认值**：`playwright-cli` 连用户日常的 Chrome；`chrome-devtools` 不带启动参数，每次开一个全新的无界面浏览器。

对应参数时：

- 表里没有的参数查 `open --help`、`attach --help`、`start --help` 和包的 README。`env` 里的变量 CLI 大多照样读；其中的令牌、密码不要写进仓库文件，告诉用户要自己放进环境变量。
- 找不到对应写法的，汇报时列给用户，不要悄悄丢掉。
- 两种 CLI 的目录参数都不要写成 `=~/…`：shell 不展开，会在仓库里建一个名叫 `~` 的目录存登录信息，不报错。

### playwright-cli

| 启动方式 | 原来的 MCP 参数 | 启动命令 | 会话名 | 收尾 |
| --- | --- | --- | --- | --- |
| 连日常 Chrome | `--extension` | `attach --extension=chrome --session=<会话名>` | 任务名 | `detach --close-tabs` |
| 连现成浏览器 | `--cdp-endpoint=<地址>` | `attach --cdp=<地址> --session=<会话名>` | 任务名 | `detach` |
| 独立浏览器，保留登录 | 这一列的其他参数都没写 | `-s=<会话名> open --persistent <网址>` | 固定一个 | `close` |
| 独立浏览器，用指定目录 | `--user-data-dir=<目录>` | `-s=<会话名> open --profile=<目录> <网址>` | 任务名 | `close` |
| 独立浏览器，不保留登录 | `--isolated` | `-s=<会话名> open <网址>` | 任务名 | `close` |

用 `open` 的三种，再叠加这些参数：MCP 没写 `--headless` 的加 `--headed`，写了的不加；`--browser`、`--device`、`--mobile` 照搬。

每种启动方式有自己的提醒，第 6 步只把定下的那种写进约定：

- **连日常 Chrome**：
  - 让标签页留在后台的 `.playwright/cli.config.json` 只从当前目录读，换个目录 attach 标签页会弹到前面。
  - 用户选进会话的标签页也会被 `detach --close-tabs` 关掉，有的话只用 `detach`。
  - 需要干净环境或手机尺寸时改用 `open`，用 `close` 收尾。
- **连现成浏览器**：连上时的当前标签页是浏览器里原有的，先用 `tab-new` 开自己的，收尾前用 `tab-close` 关掉。
- **独立浏览器，保留登录**：登录按项目目录和会话名分开存，别换会话名，换了就没有了。没登录时请用户在浏览器窗口里登录；没带 `--headed` 的没有窗口，写成先收尾、加 `--headed` 重开再登录。
- **独立浏览器，用指定目录**：登录存在目录里，和会话名无关；同一时间只能有一个会话用它，后开的会报错。没登录时的写法同上一条。

另外两处配置，不管哪种启动方式都要：

- 写 `.playwright/cli.config.json`，已有的只补缺的字段。它只对 `attach --extension` 起作用（对应 MCP 的 `--background`），用其他启动方式的项目也写上，临时改连日常 Chrome 时标签页才不会弹到前面：

  ```json
  {
    "background": true
  }
  ```

  不要在里面写 `extension` 或 `cdpEndpoint`：`open` 也会读这个文件，会从开独立浏览器变成连到用户的 Chrome。
- `.gitignore` 加 `.playwright-cli/`（快照和日志，可能含登录信息）。第 5 步的安装命令会在有 `.git` 的目录里自动加，跑完核对一下。

### chrome-devtools

启动命令固定是 `start --sessionId=<ID> <启动参数>`，ID 每个任务不同，收尾是 `stop --sessionId=<ID>`，要定的只有启动参数。它没有项目级配置文件，参数只能由第 6 步的约定带上。

| 原来的 MCP 参数 | 启动参数 |
| --- | --- |
| `--browser-url`、`--autoConnect`、`--channel` 等 | 同名参数 |
| 没写 `--headless` | `--headless=false` |
| 没写 `--isolated` | `--userDataDir=<目录>` |
| `--viewport` | `start` 不支持，在约定里写明开页面后用 `resize_page` |
| `--categoryExtensions` | 默认已开，不用写 |

- 原来就是连现成浏览器的（`--browser-url`、`--ws-endpoint`、`--autoConnect`），「没写」的那两行不用管。
- `--userDataDir` 的目录：原来的 MCP 写了就照用，没写就用它的默认目录 `$HOME/.cache/chrome-devtools-mcp/chrome-profile`（`--channel` 不是 stable 的，末尾加 `-<channel>`），原来的登录还在。

## 5. 装官方 skill

官方 skill 教助手具体命令，原样提交，不手改。始终装到 `.claude/skills/`；项目也用 Codex 的（有正文写在 `AGENTS.md` 里的规则、`.codex/` 或 `.agents/`），再装一份到 `.agents/skills/`。

目标目录已存在时，确认里面没有未提交的改动，先删掉再装：下面两种装法都只覆盖，不会清掉新版本里已经没有的文件。

- **playwright-cli**：`playwright-cli install --skills`，给 Codex 的用 `playwright-cli install --skills=agents`。要在写好 `.playwright/cli.config.json` 之后跑，否则会多下载一份 FFmpeg。
- **chrome-devtools**：没有安装命令，把 `node_modules/chrome-devtools-mcp/skills/chrome-devtools-cli` 整个目录复制过去。没有 `package.json` 的项目，在仓库外的临时目录里 `npm pack chrome-devtools-mcp@<版本>` 解压后复制。只要这一个，包里其他 skill 是按 MCP 写的。

用 `git check-ignore` 确认装好的 skill 和 `.playwright/cli.config.json` 没有被忽略。

## 6. 写使用约定，改掉旧引用

约定写进项目规则的正文：根目录 `CLAUDE.md` 只有一行 `@AGENTS.md` 的写进 `AGENTS.md`，否则写进 `CLAUDE.md`；两份都有正文的，两边都要能看到。已经写过的就地更新，不要再加一节。照项目文档的语言和风格写，只留选中的和以前配过的 CLI。`<前缀>` 用第 3 步的，其余 `<…>` 按第 4 步定的启动方式填：

- 会话名每个任务不同的，约定里保留 `<任务名>` 这样的占位；固定的写死一个具体名字。`chrome-devtools` 的 `<ID>` 始终保留。
- `<启动命令>` 里的参数要写全，不要只写启动方式的名字。
- `<提醒>` 只写定下的那种启动方式的。没有提醒、没有启动参数的，把对应的占位删掉。

```markdown
## 浏览器自动化

命令用法见 `playwright-cli` / `chrome-devtools-cli` skill（官方生成，别手改，升级后重装）。skill 里的裸命令都要加前缀，一律在**仓库根**跑。

`<前缀> playwright-cli …`：

- 默认<启动方式>：`<启动命令>`，之后每条命令带 `-s=<会话名>`。
- <提醒>
- 用完只收自己的会话：`<收尾命令>`。别用 `close-all` / `kill-all`，会断掉别的会话。

`<前缀> chrome-devtools …`：

- 每个任务先用 `uuidgen` 生成一个 ID，`start --sessionId=<ID> <启动参数>`，之后每条命令都带 `--sessionId=<ID>`。不带的话全机共用一个后台进程，`start`、`stop` 会断掉别的会话。
- 命令报连接断开，或者打开的不是原来的浏览器时，重新跑完整的 `start`：后台进程没了会按默认参数自动重启，变成一个空的无界面浏览器，不报错。
- 用完 `stop --sessionId=<ID>`。
```

再改第 1 步找到的旧引用：

- **Playwright**：`browser_navigate` → `goto`，`browser_snapshot` → `snapshot`，`browser_type` → `fill`，`browser_evaluate` → `eval`，`browser_take_screenshot` → `screenshot`，`browser_network_requests` → `requests`（默认不列页面本身和静态资源，要看这些加 `--static`），`browser_network_request` → `request`、`request-headers`、`request-body`、`response-headers`、`response-body`，`browser_close` → 上面的收尾命令。其余的查 `playwright-cli --help`。
- **Chrome DevTools**：命令和工具同名，去掉 `mcp__<条目名>__` 前缀；针对页面的命令第一个参数是页面编号（`list_pages` 里看）。例外：`evaluate_script` 的第一个参数是函数，页面编号用 `--pageId` 传；`fill_form` 没有对应命令，逐个用 `fill`；`wait_for` 也没有，用 `evaluate_script` 传异步函数轮询，写上超时。
- 流程里依赖 MCP 特性的（例如先用 ToolSearch 加载工具、登录状态留在专用 profile 里）要连步骤一起改，不能只换名字。

## 7. 删掉被替换的 MCP

- `.mcp.json`：删对应条目，删完没有别的服务器就删掉文件。
- `.claude/settings.json`：删 `enabledMcpjsonServers` 里的名字和 `mcp__<条目名>__` 开头的权限规则。不要自己补 CLI 的放行规则，留给用户决定。
- `.codex/config.toml`：删 `[mcp_servers.<条目名>]` 和它的子表。
- `.playwright-mcp/` 的忽略规则保留，免得旧文件变成未跟踪。

其他 MCP 一律不动。用户级配置和 `.claude/settings.local.json` 里的只告诉用户，不改。

## 8. 验证

- `git grep` 再搜一遍，没有残留的 MCP 引用；改过的 JSON、TOML 能正常解析。
- 照刚写的约定实际跑一遍，用 `https://example.com`：
  - `playwright-cli`：启动、`goto`（连现成浏览器的用 `tab-new`，免得占掉原有的标签页）、`snapshot`、收尾。连日常 Chrome 时先告诉用户会开一个标签页，可能要在 Chrome 里点允许。报 `Playwright Extension not found` 的，把报错里的安装地址给用户，先用 `open` 验证其余部分。
  - `chrome-devtools`：`start`、`new_page`、`take_snapshot`、`stop`。要连现成浏览器（`--browserUrl` 等）而它没开着的，改用默认参数验证，并说明没验证连接。
- 改了脚本或 `package.json` 的，跑项目的 lint 和类型检查。

## 9. 汇报

不提交。说清：

- 装了哪个 CLI、什么版本，定了什么启动方式、依据是什么；原来的 MCP 参数各对应成什么，哪些没有对应。
- 改了哪些文件。官方 skill 占大部分 diff，不用逐行看。
- 验证了什么，没验证什么。
- 要用户做的：
  - 其他检出和 worktree 要重新装依赖，删掉的 MCP 要新开会话才会消失。
  - 从 MCP 换成 `open --persistent` 的，新 profile 是空的，要重新登录一次。
  - 删过 MCP 权限规则的，CLI 命令会重新弹确认，告诉用户可以放行哪个前缀。
  - 用户级配置里还有同类 MCP 的，由用户决定删不删。
