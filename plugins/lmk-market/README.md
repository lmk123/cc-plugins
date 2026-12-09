# lmk-market

针对 lmk123 市场（cc-plugins）本身的 skill 合集：换环境后检查本市场的插件装好没有，以及给本市场的插件（包括 lmk-market 自己）提反馈 PR。

这里的每个 skill 都在 frontmatter 里设了 `disable-model-invocation: true`，Claude 不会自行触发，只有你输入 `/lmk-market:<skill>` 时才执行。

lmk-market 原名 lmk-feedback。之前装过 lmk-feedback 的，按根目录 README「换环境后检查插件」里还没装 lmk-market 的方式跑一次 check-plugins，会装上 lmk-market 并卸掉旧的 lmk-feedback。

## 安装

先添加市场（已添加过可跳过），再安装：

```
/plugin marketplace add https://github.com/lmk123/cc-plugins.git
/plugin install lmk-market@lmk123
```

## Skills

| 命令 | 作用 |
| --- | --- |
| `/lmk-market:check-plugins` | 换了电脑或重装后检查 lmk123 市场的插件：补装 Claude Code 命令行、添加或更新市场、装好用户级的 devflow 和 lmk-market（卸掉改名前的 lmk-feedback，以及当前项目里和用户级重复的 devflow / lmk-market 项目级、local 级安装）；整理当前项目的插件设置（删掉和用户级重复的 devflow / lmk-market 和旧名 lmk-feedback，问你要不要装 lean-context，补装项目设置里启用了、本机还没装的其他插件，把市场来源改成 git 源）；把已装的插件更新到最新版本（webext 这类其他插件只更新用户级或当前项目装了的，没装的不管）；最后汇报各插件状态、版本变化和改动 |
| `/lmk-market:improve-plugin [插件名或 <插件>:<skill>] [哪里卡住了]` | 在用某个插件卡壳、绕了路的那个对话里调用：复盘问题出在插件的哪里（skill、命令、hook、脚本或参考文档），把在别的项目也成立的改进写回 cc-plugins 仓库并开 PR |

## check-plugins

新电脑还没装 lmk-market 时，可以让 Claude 直接读 skill 原文照做，见根目录 README 的「换环境后检查插件」。

在 worktree 里（比如 Claude Desktop 的 worktree 会话）运行时，按主检出判断当前项目装了哪些插件，照常更新；要在项目级、local 级装或卸的不在 worktree 里做，汇报里会让你到主检出目录再运行一次。

## improve-plugin

```
/lmk-market:improve-plugin [插件名或 <插件>:<skill>] [哪里卡住了]
```

这个 skill 原名 `feedback`（`/lmk-market:feedback`），和 Claude Code 内置的 `/feedback` 重名，在 Claude Desktop 的 `/` 菜单里列不出来，所以改了名。

参数都可以省略：不点名时按对话里用过的插件判断，用过多个、分不清时会问你。

- **从 GitHub 安装的插件**：把 cc-plugins 克隆到临时目录，开 `feedback/<插件>-<skill 或命令>` 分支（问题涉及插件多个部分时只有 `feedback/<插件>`）提交、推送并开 PR，不合并；已有同一插件的反馈 PR 时会问你接着改还是另开。没有推送权限时先问你要不要 fork 后开 PR，不 fork 就存成补丁文件。
- **本地市场**（`claude plugin marketplace add ./`）或 **`--plugin-dir` 加载的插件**：直接改本机 checkout 里的文件，不提交。
- 只属于当前项目的问题建议记到项目里，不进插件；cc-plugins 以外的 skill 不处理。
