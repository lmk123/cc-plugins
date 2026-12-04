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

用户输入 `/devflow:cleanup` 就是同意关掉**本会话自己开的**所有还在运行的东西：开发服务、后台任务、浏览器、预览服务器、终端标签页、容器等，不用逐个再问。

调用参数：`$ARGUMENTS`（可能为空）。里面说了要保留哪些、或者只清理哪些，以它为准。

边界：

- 只关本会话开的。用户自己开的、其他会话开的，一律不动。拿不准是不是本会话开的，列出来用 AskUserQuestion 多选问用户，不要自己关。
- 只关还在运行的东西。不删文件、日志、构建产物，不动分支和 worktree，也不停子代理、子会话和定时任务。
- 不能关 Claude 自己的进程和它的 MCP server 进程，关了当前会话或工具就没法用了。

## 1. 盘点：以对话记录为准

翻一遍本会话的对话记录（上下文被压缩过的话，也看摘要里提到的），按下面几类列出开过、还没关的东西：

| 怎么开的 | 要记下的 | 怎么关 |
| --- | --- | --- |
| `Bash` 带 `run_in_background`，或 `Monitor` | task id、命令、端口 | `TaskStop` |
| 前台 `Bash` 里用 `&`、`nohup`、`disown`、`setsid` 放到后台的 | PID（输出里有的话）、命令、端口 | 第 3 步的 `kill` |
| 会自己转入后台的命令：`docker compose up -d`、`docker run -d`、`pm2 start`、`brew services start`、`xcrun simctl boot`、Android emulator、ngrok / cloudflared 等 | 容器名、compose 项目目录、服务名、设备 udid | 各自的停止命令，见第 3 步 |
| 内置浏览器的 `preview_start` | serverId | `preview_stop` |
| 内置浏览器里本会话 `tabs_create` 开的标签页 | tabId | `tabs_close` |
| `run_in_terminal`、`open_terminal_tab` 开的终端标签页 | tab_id | `stop_terminal_tab` |
| 浏览器类 MCP（Playwright MCP、Chrome DevTools MCP 等）开过的浏览器 | 用的是哪个 MCP | 它自己的关闭工具，如 `mcp__<server>__browser_close`；工具没加载就先用 ToolSearch 按名字加载 |
| Claude in Chrome 里本会话 `tabs_create_mcp` 开的标签页 | tabId | `tabs_close_mcp`，用户原有的标签页不动 |

开过之后在对话里已经关掉、或者已经自己退出的（比如后台任务的完成通知已经来了），不用再列。

## 2. 补查：进程树和端口

对话记录可能不全（压缩后丢了 task id，或者命令自己拉起了别的进程），再从系统这边查一遍。

**Claude 进程的子进程**。Bash 工具每条命令跑在一个新 shell 里，这个 shell 的父进程就是 Claude 进程，所以：

```bash
pgrep -lf -P $PPID
```

列出的是 Claude 进程的直接子进程，其中：

- 命令行就是这条 `pgrep` 的那个 shell：当前命令自己，跳过。
- MCP server（命令行里带 `mcp` 的 stdio server，比如 `npx @playwright/mcp`）：由 Claude 管理，不要关。它开的浏览器用第 1 步表里的关闭工具关。
- 其余的多半是还在跑的后台任务的 shell。每个都看一下整个进程组，开发服务拉起的子进程、浏览器一般都在组里：

  ```bash
  ps -o pid,ppid,pgid,etime,command -g <pgid>
  ```

**监听端口**：

```bash
lsof -nP -iTCP -sTCP:LISTEN
```

对第 1 步记下的端口找到对应的 PID。`&`、`nohup` 放到后台、外层 shell 已经退出的进程，父进程会变成 1，上面的进程树里找不到，只能靠对话记录里的端口或命令行来认。

进程树或端口里找到、但对话记录里对不上的：列出来（PID、命令、端口、运行时长）问用户要不要关，不要自己判断后直接关。

## 3. 关闭

先用工具关，再处理剩下的进程。

**用工具关**：`TaskStop`、`preview_stop`、`stop_terminal_tab`、浏览器 MCP 的关闭工具、关标签页。`TaskStop` 不一定会连带关掉任务拉起的子进程，第 4 步要核对。

**进程**：先看 Claude 进程自己的进程组：

```bash
ps -o pid,pgid,command -p $PPID
```

- 要关的进程 pgid 和它**不同**：关整个进程组，开发服务拉起的子进程一起关：`kill -TERM -<pgid>`
- pgid **相同**：不能按进程组关，会连 Claude 一起杀掉。改成按 PID 从子进程到父进程逐个 `kill -TERM <pid>`

等两三秒再看（第 4 步），还在的再 `kill -KILL`。

**容器和守护进程**，用各自的停止命令，只停本会话开的那几个：

- docker compose：在当初启动的目录里 `docker compose down`，不加 `-v`，卷里的数据要留着
- 单个容器：`docker stop <容器>`；当初用 `--rm` 启动的会自动删掉，没用的不要顺手 `docker rm`
- pm2：`pm2 delete <名字>`
- brew services：`brew services stop <服务>`
- iOS 模拟器：`xcrun simctl shutdown <udid>`；Android emulator：`adb -s <serial> emu kill`

**不要按名字大范围杀**：`pkill -f node`、`killall node`、`killall "Google Chrome"` 这类写法会连用户自己的 Chrome、编辑器和其他会话的服务一起杀掉。只按第 1、2 步确认过的 PID、pgid、容器名、服务名来关。

`kill`、`docker`、`pm2` 这些命令没有放进免确认列表（按前缀匹配会放行任意目标），执行时弹权限确认是有意的。

## 4. 核对

- 关过的进程组：`ps -o pid,command -g <pgid>`，确认没有剩下的进程
- 第 1 步记下的端口：`lsof -nP -iTCP:<port> -sTCP:LISTEN`，确认已经释放
- 开发服务拉起的浏览器（Extension.js、web-ext、Electron 等）可能脱离进程组留下来，它们的命令行通常带着项目目录下的 profile 路径：`pgrep -lf <项目路径>` 找残留进程，确认是本会话拉起的再关
- 端口被不是本会话开的进程占着：只汇报，不关

## 5. 汇报

分三类简短列出：

- **已关掉**：名称或命令、端口 / PID / 容器名
- **保留了**：用户在参数里要求保留的、确认不是本会话开的、问过用户说不关的
- **没关掉**：关闭失败或核对时还在的，附上原因和残留的 PID / 端口
