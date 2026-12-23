# lmk-market

针对 lmk123 市场（cc-plugins）本身的 skill 合集：换环境后检查本市场的插件装好没有，以及给本市场的插件（包括 lmk-market 自己）提反馈 PR。

两个技能都需要主动调用。Claude Code 用 `/lmk-market:<skill>`，Codex 用 `$lmk-market:<skill>`。

## 安装

### Codex

```bash
codex plugin marketplace add lmk123/cc-plugins
codex plugin add lmk-market@lmk123
```

新开会话后使用：

- `$lmk-market:check-plugins` 检查 Codex 市场，补装 devflow、lmk-market、cvox，更新已启用的旧版本，保留显式禁用的插件。可选插件按需安装。不会改动 Claude Code 的设置，也不会替你信任 hook。只想看现状可以写「只检查」。
- `$lmk-market:improve-plugin [插件名或 插件:技能] [哪里卡住了]` 从当前对话复盘问题。本地市场直接改 checkout，Git 市场另行克隆后提 PR。不会改安装缓存。

Codex 的 Git 市场用 `codex plugin marketplace upgrade lmk123` 刷新，用户级和当前项目启用的插件会一起更新，只在其他项目里启用的见[在项目中共享插件（Codex）](../../README.md#在项目中共享插件codex)。本地目录跳过刷新，用 `codex plugin add <插件>@lmk123` 安装更新。然后重开会话。

### Claude Code

先添加市场（已添加过可跳过），再安装：

```
/plugin marketplace add https://github.com/lmk123/cc-plugins.git
/plugin install lmk-market@lmk123
```

## Claude Code 命令

| 命令 | 作用 |
| --- | --- |
| `/lmk-market:check-plugins` | 换了电脑或重装后检查 lmk123 市场的插件：补装 Claude Code 命令行、添加或更新市场、装好用户级的 devflow、lmk-market 和 cvox（卸掉当前项目里和用户级重复的 devflow / lmk-market / cvox 项目级、local 级安装）；整理当前项目的插件设置（删掉和用户级重复的 devflow / lmk-market / cvox，把市场来源改成 git 源）；给本机 Claude Code 打开过的各项目补装 `.claude/settings.json` / `.claude/settings.local.json` 里启用了、本机还没装的本市场插件；把已装的插件更新到最新版本（lean-context、webext 这类其他插件只更新用户级或当前项目装了的，没装的不管）；最后汇报各插件状态、版本变化和改动 |
| `/lmk-market:improve-plugin [插件名或 <插件>:<skill>] [哪里卡住了]` | 在用某个插件卡壳、绕了路的那个对话里调用：复盘问题出在插件的哪里（skill、命令、hook、脚本或参考文档），把在别的项目也成立的改进写回 cc-plugins 仓库并开 PR |

## Claude Code 的 check-plugins

新电脑还没装 lmk-market 时，可以让 Claude 直接读 skill 原文照做，见根目录 README 的「换环境后检查插件」。

在 worktree 里（比如 Claude Desktop 的 worktree 会话）运行时，按主检出判断当前项目装了哪些插件，照常更新；补装插件会 `cd` 到主检出去装；要在项目级、local 级卸的、要问你删不删市场来源的，都不在 worktree 里做，汇报里会让你到主检出目录再运行一次。

## improve-plugin

```
/lmk-market:improve-plugin [插件名或 <插件>:<skill>] [哪里卡住了]
```

这个 skill 原名 `feedback`（`/lmk-market:feedback`），和 Claude Code 内置的 `/feedback` 重名，在 Claude Desktop 的 `/` 菜单里列不出来，所以改了名。

参数都可以省略：不点名时按对话里用过的插件判断，用过多个、分不清时会问你。

- **从 GitHub 安装的插件**：把 cc-plugins 克隆到临时目录，开 `feedback/<插件>-<skill 或命令>` 分支（问题涉及插件多个部分时只有 `feedback/<插件>`）提交、推送并开 PR，不合并；已有同一插件的反馈 PR 时会问你接着改还是另开。没有推送权限时先问你要不要 fork 后开 PR，不 fork 就存成补丁文件。
- **本地市场**（`claude plugin marketplace add ./` 或 `codex plugin marketplace add .`）或 **`--plugin-dir` 加载的插件**：直接改本机 checkout 里的文件，不提交。
- 只属于当前项目的问题建议记到项目里，不进插件；cc-plugins 以外的 skill 不处理。
