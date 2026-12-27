# lmk-market

针对 lmk123 市场（cc-plugins）本身的 skill 合集：换环境后检查本市场的插件装好没有，以及给本市场的插件（包括 lmk-market 自己）提反馈 PR。

## 安装

先添加市场（已添加过可跳过），再安装，然后新开会话：

| | Claude Code | Codex |
| --- | --- | --- |
| 添加市场 | `claude plugin marketplace add https://github.com/lmk123/cc-plugins.git` | `codex plugin marketplace add lmk123/cc-plugins` |
| 安装 | `claude plugin install lmk-market@lmk123` | `codex plugin add lmk-market@lmk123` |

## Skills

两个 skill 都只在主动调用时执行。

| Claude Code | Codex | 作用 |
| --- | --- | --- |
| `/lmk-market:check-plugins` | `$lmk-market:check-plugins` | 换了电脑或重装后检查当前客户端里 lmk123 市场的插件：确认命令行可用、添加或更新市场、装好常用的 devflow、lmk-market 和 cvox，补装设置里启用了但没装上的插件，把已装的插件更新到最新版本，最后汇报各插件状态、版本变化和改动 |
| `/lmk-market:improve-plugin [插件名或 <插件>:<skill>] [哪里卡住了]` | `$lmk-market:improve-plugin [插件名或 <插件>:<skill>] [哪里卡住了]` | 在用某个插件卡壳、绕了路的那个对话里调用：复盘问题出在插件的哪里（skill、命令、hook、脚本或参考文档），把在别的项目也成立的改进写回 cc-plugins 仓库并开 PR |

## check-plugins

新电脑还没装 lmk-market 时，可以让 Claude Code 或 Codex 直接读 skill 原文照做，见根目录 README 的[换环境后检查插件](../../README.md#换环境后检查插件)。只想看现状可以在调用时写「只检查」。它只管当前客户端，不会动另一个客户端的设置；设置里没启用的可选插件（lean-context、webext）不管，也不会问。

两端的插件机制不同，处理的范围也不一样：

- **Claude Code**：没装命令行时会补装。常用的三个装在用户级，并卸掉当前项目里和它重复的项目级、local 级安装；整理当前项目的插件设置（删掉重复的启用条目，把市场来源改成 git 源）；给本机 Claude Code 打开过的各项目补装 `.claude/settings.json` / `.claude/settings.local.json` 里启用了的插件，并更新用户级和本机所有项目里已装的插件。
  - 在 worktree 里（比如 Claude Desktop 的 worktree 会话）运行时，按主检出判断当前项目装了哪些插件，补装和更新都会 `cd` 到主检出去做；要在项目级、local 级卸的、要问你删不删市场来源的，都不在 worktree 里做，汇报里会让你到主检出目录再运行一次。
- **Codex**：补装和更新只看当前项目启用的插件，别的项目要到那个项目里运行。显式禁用的保持禁用，只在当前项目启用的不会变成对所有项目启用。不会替你信任 hook。

## improve-plugin

这个 skill 原名 `feedback`（`/lmk-market:feedback`），和 Claude Code 内置的 `/feedback` 重名，在 Claude Desktop 的 `/` 菜单里列不出来，所以改了名。

参数都可以省略：不点名时按对话里用过的插件判断，用过多个、分不清时会问你。

- **从 GitHub 安装的插件**：把 cc-plugins 克隆到临时目录，开 `feedback/<插件>-<skill 或命令>` 分支（问题涉及插件多个部分时只有 `feedback/<插件>`）提交、推送并开 PR，不合并；已有同一插件的反馈 PR 时会问你接着改还是另开。没有推送权限时先问你要不要 fork 后开 PR，不 fork 就存成补丁文件。
- **本地市场**（`claude plugin marketplace add ./` 或 `codex plugin marketplace add .`）或 **`--plugin-dir` 加载的插件**：直接改本机 checkout 里的文件，不提交，也不会改安装缓存。
- 只属于当前项目的问题建议记到项目里，不进插件；cc-plugins 以外的 skill 不处理。
