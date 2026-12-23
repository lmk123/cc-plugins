# cvox

Claude Code 和 Codex 的语音提醒。出现权限确认框、或者任务做完在等你回复时，用系统语音念一句带项目名的提醒。下表是 Claude Code 的默认文案，Codex 会把开头换成 Codex。

| 时机 | 中文播报（`zh-cn`） | 英文播报（`en`） |
| --- | --- | --- |
| 出现权限确认框 | Claude Code 需要权限，来自 {project} | Claude Code needs permission, from {project} |
| 任务完成 | Claude Code 任务完成，来自 {project} | Claude Code task completed, from {project} |

还内置了日语、韩语。终端里的命令行和 Claude Desktop（Code 标签页）的本地会话都会响。只做语音，不弹系统通知（见[横幅通知](#横幅通知)）。

插件本身只是外壳：hook 调用的运行时 [cvox-core](https://github.com/lmk123/cvox-core) 在第一次会话开始时从 GitHub 下载（约 3 MB），并按插件里钉死的 SHA256 校验。

## 安装与生效范围

先添加市场（已添加过可跳过），再安装，然后新开会话：

| | Claude Code | Codex |
| --- | --- | --- |
| 添加市场 | `claude plugin marketplace add https://github.com/lmk123/cc-plugins.git` | `codex plugin marketplace add lmk123/cc-plugins` |
| 安装 | `claude plugin install cvox@lmk123` | `codex plugin add cvox@lmk123` |
| 信任 hook | 不用 | 在 CLI 的 `/hooks` 或桌面端「设置 → Hooks」里检查并信任 cvox 的三个 hook。初次安装或脚本更新后，未经信任的 hook 不会运行 |

这样装对本机的所有项目生效。

### 只在某个仓库里装（仅 Claude Code）

**装在哪一级，就在哪个范围响**（在仓库的主检出里运行命令）：

| 级别 | 命令 | 在哪里响 |
| --- | --- | --- |
| user | `claude plugin install cvox@lmk123` | 你在本机的所有项目 |
| local | `claude plugin install cvox@lmk123 --scope local` | 只有你，在这个仓库里：写进主检出根目录的 `.claude/settings.local.json`（不进 git），这个仓库的所有 worktree 也读这个文件，所以都会响 |
| project | `claude plugin install cvox@lmk123 --scope project` | 这个仓库的所有人：写进 `.claude/settings.json`，**提交以后**基于这个提交的检出和 worktree 才会响（别的电脑也要装上市场和插件，见根目录 README「在项目中共享插件」） |

在会话里也可以用 `/plugin install cvox@lmk123` 选级别。装好、改了设置后都要**新开会话**（或在会话里运行 `/reload-plugins`）才生效。

worktree 的细节：Claude Desktop 开的 worktree 会话一律读主检出根目录的项目设置，跟主检出一致；终端里在 worktree 中运行的 `claude` 读的是这个 worktree 自己检出的 `.claude/settings.json`，所以 project 级要提交后才带得过去。Windows 上 local 级的文件按 worktree 各存一份，新 worktree 里要另外装。

### 让某个项目静音

对所有项目装了、但某个项目不想听：在那个项目里关掉。

Claude Code（更高的级别会盖过 user 级的启用）：

```bash
# 只对你：这个仓库的主检出和所有 worktree 都不响
claude plugin disable cvox@lmk123 --scope local
```

```bash
# 对这个仓库的所有人（改的是要提交的 .claude/settings.json）
claude plugin disable cvox@lmk123 --scope project
```

Codex 在该受信任项目的 `.codex/config.toml` 里设置：

```toml
[plugins."cvox@lmk123"]
enabled = false
```

## 第一次使用

- 每次会话开始时插件会检查运行时，没有就从 `github.com` 下载到客户端数据目录的 `bin/<版本>/`（Claude Code 在 `~/.claude/plugins/data/cvox-lmk123/`，Codex 在 `$CODEX_HOME/plugins/data/cvox-lmk123/`，默认 `~/.codex/plugins/data/cvox-lmk123/`），校验 SHA256 后才使用。所以第一次会话需要能访问 GitHub。
- 断网、GitHub 访问不了、校验不通过时都**静默不响**，不会报错，也不会阻塞会话；下一次触发时再试。想知道原因就打开 `debug` 选项看[日志](#调试)。
- 插件升级到新的 cvox-core 版本时会自动下载新版，并删掉旧版本的目录。

## 选项

| 选项 | 默认值 | 作用 |
| --- | --- | --- |
| `language` | `auto` | 播报语言。`auto` 跟随系统语言，也可选 `en`、`zh-cn`、`ja`、`ko` |
| `permission_enabled` | 开 | 出现权限确认框时播报 |
| `permission_message` | 空 | 自定义权限提醒的内容，空着就用 `language` 对应的内置文案；可以写 `{project}` |
| `stop_enabled` | 开 | 任务完成时播报 |
| `stop_message` | 空 | 自定义任务完成的内容，规则同上 |
| `debug` | 关 | 把每个收到的事件和出错原因记进日志，见[调试](#调试) |

这些都是个人设置，**不能按项目设置**；按项目能改的只有下面的播报名。

### 在 Claude Code 里改

任选一种：

- 在会话里运行 `/plugin configure cvox@lmk123`，或者在 `/config` 里找到 cvox 的几行
- 在终端里：

  ```bash
  echo '{"language": "zh-cn", "stop_enabled": "false"}' | claude plugin configure cvox@lmk123 --values-stdin
  ```

  值都要写成字符串，开关写 `"true"` / `"false"`。

改完要新开会话才生效。这些值只存在用户级设置（`~/.claude/settings.json` 的 `pluginConfigs`）里。

### 在 Codex 里改

写在 `$CODEX_HOME/cvox.conf`（默认 `~/.codex/cvox.conf`）。每行写一个 `键=值`，等号两侧不加空格，不加引号。支持上表的六个键，未写的用默认值，下次触发即生效。例如：

```ini
language=zh-cn
permission_enabled=true
stop_message=Codex 已完成 {project} 的任务
debug=false
```

## 项目名

`{project}` 按这个顺序取第一个有值的：

1. 项目根目录 `.cvox.yml` 里的 `project`
2. git 主仓库的目录名：在 Claude Desktop 开的 worktree（目录名形如 `frosty-burnell-ed71e8`）里念的也是主仓库的名字
3. 项目目录名

想换个更好念的名字，在项目里运行 `/cvox:name 我的应用`（Codex 是 `$cvox:name 我的应用`）。

它会在项目根写出（或只改其中的 `project` 一行）：

```yaml
# cvox: the project name spoken in voice notifications.
project: 我的应用
```

下一次播报就生效，不用重启。这个文件是给项目提交的，提交后所有检出和 worktree 都用这个名字。在 worktree 里，Claude Desktop 的会话先读、也写主检出根目录的 `.cvox.yml`，Codex 读写的是当前检出根目录的那份（找不到时再看会话工作目录）。

## 不会响的情况

Codex 只在收到 `PermissionRequest` 和 `Stop` 时播报，建议在本地交互会话里使用：单次运行的 `codex exec` 在退出时会取消尚未完成的后台 hook，可能听不到结束提醒。

下面这些规则针对 Claude Code，内置在 cvox-core 里，不能配置：

- Claude Desktop 的 Preview / 浏览器工具大多会被自动批准、不弹确认框，所以不响（真的会弹框的 `preview_start` 照常响）
- 后台还有 subagent 在跑时，会话只是暂停，不算任务完成，不响；等它们都跑完、会话真正停下来才响
- Claude Desktop 开出的子会话自己跑完一轮（不是你发的消息）时不响
- 自动触发的一轮（不是你发的消息）开出了一个本地会话、并让它做完后叫醒这里时，这一轮停下不响：还用不着你，等那个会话跑完叫醒这里再说
- 子会话停下来回报，但它其实只是在等后台命令或 subagent 跑完、之后会自己接着干时，被这些回报叫醒的那一轮停下不响：等子会话真正做完、再回报时才响。只要有一个子会话的回报说它在等你、被停止了，或者已经做完，照常响

## 平台

| 系统 | 语音 | 说明 |
| --- | --- | --- |
| macOS | 系统自带的 `say` | 开箱即用 |
| Linux | `espeak`，没有时用 `espeak-ng` | 要先装，例如 `sudo apt install espeak-ng` |
| Windows | 系统自带的语音（PowerShell 调用 SAPI） | 需要 [Git for Windows](https://git-scm.com/downloads/win)，见下 |

Windows：Claude Code 用 Git Bash 运行插件的 hook 命令，cvox 的启动脚本是 sh 脚本。没装 Git for Windows 时 hook 会退回 PowerShell 运行，找不到 `sh`，于是不响（hook 是后台运行的，不会阻塞任何操作）。Windows 版目前只按 Git Bash 的环境写好，还没在 Windows 真机上测过。

## 横幅通知

cvox 只发声，不弹系统通知。需要横幅通知时：

- Claude Desktop：在应用的通知设置里打开
- 终端里的 Claude Code：用 `/config` 里的 **Local notifications**，也就是设置项 `preferredNotifChannel`（如 `iterm2`、`ghostty`、`kitty`、`terminal_bell`）
- 终端里的 Codex：在 `~/.codex/config.toml` 的 `[tui]` 里设 `notifications = true`，默认只在终端没有焦点时通知

## 调试

打开 `debug` 选项后，每个收到的事件和出错原因会追加到客户端数据目录（见[第一次使用](#第一次使用)）下的 `debug.log`，Claude Code 是 `~/.claude/plugins/data/cvox-lmk123/debug.log`，Windows 上是 `%USERPROFILE%\.claude\plugins\data\cvox-lmk123\debug.log`。超过 1 MiB 时转存为 `debug.log.1`。

```text
2026-12-06T11:30:00+08:00 event=PermissionRequest tool=Bash cwd=/work/app
2026-12-06T11:31:12+08:00 event=Stop tool= cwd=/work/app muted=child_session
2026-12-06T11:32:05+08:00 error="launcher: download failed (curl exit 6): https://github.com/lmk123/cvox-core/releases/download/v0.1.0/cvox-core_0.1.0_darwin_arm64"
```

`muted=` 表示被上面的内置规则静音；`error="launcher: …"` 是下载、校验这一步出的错。

## 已知限制

- Claude Desktop 的浏览器工具第一次访问某个网站、请你允许时不会响：hook 收到的内容和自动批准的浏览器操作分不出来。
- 子会话停下时还开着一个不会自己结束的后台命令（比如 dev server），之后又不再自己醒来的话，被它的回报叫醒的那一轮不响，之后也不会再响。很少见：子会话真正收尾时通常会调用 Claude Desktop 的收尾工具，cvox 据此判断它做完了。
- Windows 需要 Git for Windows，且还没在真机上测过（见[平台](#平台)）。

## 本地开发

- 在仓库根运行 `node --test plugins/cvox/tests/*.test.mjs`。测试用替身检查两端传给 core 的参数、环境和事件，不下载二进制或出声。
- 设置环境变量 `CVOX_BIN` 指向本地编译的 cvox-core（在 cvox-core 仓库里 `go build -o cvox-core .`），启动脚本就直接用它，跳过下载和校验。
- cvox-core 发新版后，在仓库根运行 `scripts/update-cvox-core.sh <版本号>` 改写启动脚本里钉住的版本号和校验和，再按仓库约定升插件版本。
