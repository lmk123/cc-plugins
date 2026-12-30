---
name: cleanup
description: 关掉当前会话开过的开发服务、后台任务、浏览器和终端标签页，释放端口和资源
argument-hint: "[可选：要保留的或只清理的，例如 保留 dev server]"
disable-model-invocation: true
allowed-tools:
  - Bash(ps:*)
  - Bash(pgrep:*)
  - Bash(lsof:*)
  - TaskStop
---

# 关掉本会话开的服务和浏览器

用户主动调用本技能就是同意关掉**本会话自己开的**所有还在运行的东西：开发服务、后台任务、浏览器、预览服务器、终端标签页、容器等，不用逐个再问。

调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）。里面说了要保留哪些、或者只清理哪些，以它为准。

边界：

- 只关本会话开的。用户自己开的、其他会话开的，一律不动。拿不准是不是本会话开的，列出来让用户选择（有 AskUserQuestion 就用它多选），不要自己关。
- 只关还在运行的东西。不删文件、日志、构建产物，不动分支和 worktree，也不停子代理、子会话和定时任务。
- 不能关当前客户端（Claude、Codex）自己的进程和它的 MCP server 进程，关了当前会话或工具就没法用了。

## 1. 盘点：以对话记录为准

翻一遍本会话的对话记录（上下文被压缩过的话，也看摘要里提到的），按下面几类列出开过、还没关的东西。前两行按客户端分，其余的用到哪类看哪类：

| 怎么开的 | 要记下的 | 怎么关 |
| --- | --- | --- |
| Claude Code：`Bash` 带 `run_in_background`，或 `Monitor` | task id、命令、端口 | `TaskStop` |
| Codex：`exec_command` 启动、仍在运行的 | session_id（不是 PID）、命令、目录、端口 | 有交互终端且能写入时，用 `write_stdin` 向对应会话发 Ctrl-C；不能的按第 3 步的 `kill` |
| 命令（前台、后台都算）里用 `&`、`nohup`、`disown`、`setsid` 放到后台的 | PID（输出里有的话）、命令、端口 | 第 3 步的 `kill` |
| 会自己转入后台的命令：`docker compose up -d`、`docker run -d`、`pm2 start`、`brew services start`、`xcrun simctl boot`、Android emulator、ngrok / cloudflared 等 | 容器名、compose 项目目录和完整启动命令（连同 `-f`、`-p`、`--profile` 参数）、服务名、设备 udid | 各自的停止命令，见第 3 步 |
| 内置浏览器的 `preview_start` 传 `name` 启动的开发服务 | serverId | `preview_stop` |
| 内置浏览器里本会话开的标签页：`tabs_create`、`preview_start` 传 `url`、面板没开时 `navigate` 打开的 | tabId | `tabs_close` |
| `run_in_terminal`、`open_terminal_tab` 开的终端标签页 | tab_id | `stop_terminal_tab` 传 `close: true`：不传只发 Ctrl-C，标签页还留着，忽略 Ctrl-C 的程序也还在跑。用户在里面打过字的标签页工具会拒绝，归到「保留了」 |
| 浏览器类工具或 MCP（Playwright MCP、Chrome DevTools MCP 等）开过的浏览器、标签页 | 用的是哪个工具，本会话新建的标签页 ID | Claude Code：它自己的关闭工具，如 `mcp__<server>__browser_close`。Codex：只按 ID 关本会话新建的标签页 |
| 命令行 `playwright-cli` 的 `open`、`attach` | 会话名（`-s=`、`--session=`；都没写时，`open` 的是 `default`，`attach` 的看它输出的 ``Session `<会话名>` created``，常常是 `chrome` 这样的浏览器名）、`open` 还是 `attach`、完整命令前缀（`pnpm exec`、`npx` 等）、运行目录 | `open` 的用 `close`，`attach` 的用 `detach`，见第 3 步 |
| 命令行 `chrome-devtools`（没有 `start` 也算，其他命令会自动拉起后台进程） | `--sessionId`、`start` 的参数、完整命令前缀、运行目录 | `stop --sessionId=<ID>`，见第 3 步 |
| Claude in Chrome 里本会话 `tabs_create_mcp` 开的标签页 | tabId | `tabs_close_mcp`，用户原有的标签页不动 |

表里的关闭工具（`stop_terminal_tab`、`tabs_close`、`tabs_close_mcp`、浏览器 MCP 的关闭工具等）在 Claude Code 里常常是 deferred 的，只列了名字没加载：先用 ToolSearch 按名字加载，不要当成不可用而跳过。

开过之后在对话里已经关掉、或者已经自己退出的（比如后台任务的完成通知已经来了），不用再列。但完成通知只说明外层 shell 退出了：命令里用 `&`、`nohup` 等放到后台的进程可能还在跑，照表里「放到后台的」那一行列出来。

会自己转入后台的那类命令，目标原本就在运行时什么也不做：compose 输出 `Running`（不是 `Started` / `Created`）、`pm2 start` 说 already launched、`brew services start` 说 already started、`simctl boot` 报设备已经 boot。看当时的命令输出，原本就在运行的不算本会话开的，不要关，汇报时归到「保留了」。compose 输出 `Recreated` 的是原本就有、因配置变了被重建的容器，看不出原本在不在跑：列出来问用户。

## 2. 补查：进程树和端口

对话记录可能不全（压缩后丢了任务 ID，或者命令自己拉起了别的进程），再从系统这边查一遍。

**Claude 进程的子进程**（只查 Claude Code：Codex 的服务进程由多个会话共享，它的子进程不能都算作本会话的，直接看下面的监听端口）。Bash 工具每条命令跑在一个新 shell 里，这个 shell 的父进程一般就是 Claude 进程。先确认：

```bash
ps -o pid,pgid,command -p $PPID
```

命令行是 `claude` 才往下查，记下它的 pgid，第 3 步要用。显示的是沙箱包装进程（比如 Linux 上的 `bwrap`）或别的东西的话，下面的进程树查不准：跳过这一段，只靠对话记录和端口来认，第 3 步的进程也一律按 PID 逐个关。

```bash
pgrep -lf -P $PPID
```

本 skill 里的 `pgrep -lf` 是 macOS 写法，`-l` 配 `-f` 会显示完整命令行。Linux（procps）的 `-l` 只显示进程名，看不出是哪条命令，要换成 `pgrep -af`。

列出的是 Claude 进程的直接子进程，其中：

- 命令行就是这条 `pgrep` 的那个 shell：当前命令自己，跳过。
- MCP server（命令行里带 `mcp` 的 stdio server，比如 `npx @playwright/mcp`）：由 Claude 管理，不要关。它开的浏览器用第 1 步表里的关闭工具关。
- 其余的多半是还在跑的后台任务的 shell。每个都看一下整个进程组，开发服务拉起的子进程、浏览器一般都在组里：

  ```bash
  pgrep -lf -g <pgid>
  ```

  按进程组查用 `pgrep -g`，不要用 `ps -g`：Linux 的 `ps -g` 是按会话 ID 或组名筛选的，不是进程组。

**监听端口**：

```bash
lsof -nP -iTCP -sTCP:LISTEN
```

对第 1 步记下的端口找到对应的 PID。端口以当时命令输出里实际监听的为准：端口被占时，开发服务可能启动失败，或者像 Vite 那样自动换到下一个端口，原先那个端口上跑的是用户自己的进程，命令行还可能一模一样。所以按端口找到的 PID 还要核对确实是本会话的：在上面查到的后台任务进程组里（查过进程树的），或者运行时长（`ps -o etime= -p <pid>`）和本会话启动它的时间对得上；对不上的按下一段问用户。`&`、`nohup` 放到后台、外层 shell 已经退出的进程，父进程会变成 1，上面的进程树里找不到，只能靠对话记录里的端口或命令行来认。

**浏览器 CLI**：`playwright-cli` 和 `chrome-devtools` 的后台进程父进程是 1，也不监听 TCP 端口，上面两种查法都找不到。对话记录里用过它们、但会话名或 ID 不全时才查：

- `playwright-cli`：在当初的运行目录、用当初的命令前缀执行 `playwright-cli list`。`browser-type` 带 `(attached)` 的是 `attach` 来的，其余是 `open` 的。列出的不一定都是本会话的：同一目录下的其他会话也在里面，目录和上级都没有 `.playwright/` 时，还会混进其他项目的。
- `chrome-devtools`：没有列出全部会话的命令，从运行目录 `/tmp/chrome-devtools-mcp-<ID>-<uid>` 反查。还在跑的才有 `daemon.pid`，下面打印每个的启动时间和启动时所在的目录：

  ```bash
  find /tmp/ -maxdepth 2 -path '*/chrome-devtools-mcp-*' -name daemon.pid 2>/dev/null | while read -r f; do p=$(cat "$f"); echo "$f"; ps -o pid=,lstart= -p "$p"; lsof -a -p "$p" -d cwd -Fn | grep '^n'; done
  ```

会话名、ID 或启动时间能和对话记录对上的才算本会话的，只有目录对得上不算。

进程树、端口或浏览器 CLI 里找到、但对话记录里对不上的：列出来（PID、命令、端口、运行时长，运行时长用 `ps -o etime= -p <pid>` 查）问用户要不要关，不要自己判断后直接关。

## 3. 关闭

先用工具关，再处理剩下的进程。

**用工具关**：用第 1 步表里的关闭方式。`TaskStop`、Ctrl-C 不一定会连带关掉任务拉起的子进程，第 4 步要核对。

**浏览器 CLI**：都在当初的运行目录、用当初的命令前缀执行，只关第 1、2 步确认过的会话名和 ID。项目规则里写了收尾命令的，照它来。

- `playwright-cli` 用 `open` 开的：`playwright-cli -s=<会话名> close`。
- `playwright-cli` 用 `attach` 连的是用户的浏览器，只断开、不关浏览器：`attach --extension` 的用 `playwright-cli -s=<会话名> detach --close-tabs`，会连带关掉会话里的所有标签页。会话里有用户选进来的标签页，或者是 `attach --cdp` 连的，先用 `tab-close <编号>` 只关本会话新建的（`tab-list` 里看编号；每关一个，后面的编号会前移，要关多个时从大到小关，否则会关到用户的标签页），再单独 `detach`。
- `chrome-devtools`：`chrome-devtools stop --sessionId=<ID>`。`start` 带了 `--browserUrl`、`--wsEndpoint`、`--autoConnect` 的，连的是现成的浏览器，`stop` 后标签页会留下：先用 `close_page <编号>` 关掉本会话新建的（`list_pages` 里看编号）。
- 不要用 `playwright-cli` 的 `close-all`、`kill-all`，会断掉别的会话。
- 本会话用 `chrome-devtools` 时没带 `--sessionId` 的，用的是全机共用的后台进程，别的会话可能也在用：不要直接 `stop`，先问用户。

**进程**：拿要关的进程的 pgid 和第 2 步记下的 Claude 进程的 pgid 比：

- 要关的进程 pgid 和它**不同**：关整个进程组，开发服务拉起的子进程一起关：`kill -TERM -<pgid>`
- pgid **相同**，或者第 2 步没能确认 Claude 进程（在 Codex 里都算这种）：不能按进程组关，会连客户端一起杀掉。改成按 PID 从子进程到父进程逐个 `kill -TERM <pid>`。这时 `pgrep -g` 列出的可能是客户端所在的整组进程，不能拿来找子进程：从要关的进程开始用 `pgrep -lf -P <pid>` 一层层往下找，只关这棵子树

等两三秒再看（第 4 步），还在的再 `kill -KILL`。

**容器和守护进程**，用各自的停止命令，只停本会话开的那几个：

- docker compose：在当初启动的目录里，带上启动时的 `-f`、`-p`、`--profile` 参数执行 `docker compose [同样的参数] stop <本会话启动的服务>`，只停不删。少了这些参数会落到默认的 compose 文件和项目名上，停不掉，或者停错项目。不要用 `down`：它会删掉容器，容器里没挂卷的数据和容器日志一起没了，还会停掉同一项目里用户自己开着的服务
- 单个容器：`docker stop <容器>`；当初用 `--rm` 启动的会自动删掉，没用的不要顺手 `docker rm`
- pm2：本会话新加进 pm2 的用 `pm2 delete <名字>`；当时 `pm2 start` 是重启列表里原有的、已停止的应用（输出是 `Applying action restartProcessId` 之类，不是 `Starting ...`）的只 `pm2 stop <名字>`，不要 delete，否则会删掉用户原有的应用配置
- brew services：`brew services stop <服务>`
- iOS 模拟器：`xcrun simctl shutdown <udid>`；Android emulator：`adb -s <serial> emu kill`

**不要按名字大范围杀**：`pkill -f node`、`killall node`、`killall "Google Chrome"` 这类写法会连用户自己的 Chrome、编辑器和其他会话的服务一起杀掉。只按第 1、2 步确认过的 PID、pgid、容器名、服务名来关。

`kill`、`docker`、`pm2` 这些命令没有放进免确认列表（按前缀匹配会放行任意目标），执行时弹权限确认是有意的。

## 4. 核对

- 关过的进程组：`pgrep -lf -g <pgid>`，确认没有剩下的进程
- 第 1 步记下的端口：`lsof -nP -iTCP:<port> -sTCP:LISTEN`，确认已经释放
- 浏览器 CLI：会话名或 ID 写错、目录不对时，关闭命令什么也没关，退出码还是 0，要重新查：`playwright-cli list` 里没有这个会话名了，`chrome-devtools status --sessionId=<ID>` 显示 `not running`。这两条也要在当初的运行目录执行，并先核对会话名、ID 和对话记录里的一致，否则没关掉也会显示成这样
- 开发服务拉起的浏览器（Extension.js、web-ext、Electron 等）可能脱离进程组留下来，它们的命令行通常带着项目目录下的 profile 路径：用本会话的工作目录（在 worktree 里就用 worktree 路径，不要用主仓库路径，其他会话的 worktree 就在它下面）`pgrep -lf '<工作目录>'` 找残留进程。路径要加单引号，否则带空格的路径会被拆开；pgrep 把它当正则，路径里有 `+`、`(`、`[` 等字符的要用反斜杠转义。会话就在主仓库里时，命令行里带 `<主仓库>/.claude/worktrees/` 或 `<主仓库>/.worktrees/codex/` 的进程是其他会话的，排除掉。这是子串匹配，`/a/proj` 也会命中 `/a/proj-old` 下的进程：路径后面紧跟的不是 `/`、空格或结尾的排除掉。Linux 的 pgrep 不排除祖先进程，正在跑这条命令的 shell 也会被列出来，跳过。命令行或 profile 路径能和第 1 步记下的命令对上的才关；对不上的（编辑器、其他会话的服务等）列出来问用户
- 端口被不是本会话开的进程占着：只汇报，不关

## 5. 汇报

分三类简短列出：

- **已关掉**：名称或命令、端口 / PID / 容器名
- **保留了**：用户在参数里要求保留的、确认不是本会话开的、问过用户说不关的
- **没关掉**：关闭失败或核对时还在的，附上原因和残留的 PID / 端口
