---
name: check-plugins
description: 检查这台电脑上 lmk123 市场的插件装好没有：补装 Claude Code 命令行、添加或更新市场、装好用户级的 devflow、lmk-market 和 cvox，整理当前项目的插件设置，给本机各项目补装设置里启用的本市场插件，并把已装的插件更新到最新版本
disable-model-invocation: true
allowed-tools:
  - Bash(claude --version)
  - Bash(pwd -P)
  - Bash(git rev-parse --path-format=absolute --git-common-dir)
  - Bash(jq -r '.projects | keys[]' ~/.claude.json)
  - Read(~/**/.claude/settings.json)
  - Read(~/**/.claude/settings.local.json)
  - Bash(claude plugin marketplace list:*)
  - Bash(claude plugin marketplace add https://github.com/lmk123/cc-plugins.git)
  - Bash(claude plugin marketplace update lmk123)
  - Bash(claude plugin list:*)
  - Bash(claude plugin install devflow@lmk123:*)
  - Bash(claude plugin install lmk-market@lmk123:*)
  - Bash(claude plugin install lean-context@lmk123:*)
  - Bash(claude plugin install cvox@lmk123:*)
  - Bash(claude plugin install webext@lmk123:*)
  - Bash(claude plugin enable devflow@lmk123:*)
  - Bash(claude plugin enable lmk-market@lmk123:*)
  - Bash(claude plugin enable cvox@lmk123:*)
  - Bash(claude plugin update devflow@lmk123:*)
  - Bash(claude plugin update lmk-market@lmk123:*)
  - Bash(claude plugin update lean-context@lmk123:*)
  - Bash(claude plugin update cvox@lmk123:*)
  - Bash(claude plugin update webext@lmk123:*)
  - Bash(claude plugin uninstall devflow@lmk123:*)
  - Bash(claude plugin uninstall lmk-market@lmk123:*)
  - Bash(claude plugin uninstall cvox@lmk123:*)
---

# 换环境后检查插件

换了电脑或重装后，在项目目录里检查 lmk123 市场（lmk123/cc-plugins）的插件装好没有。无论用户主动调用还是在新电脑上让你直接读原文，都只走当前客户端对应的一节。用户要求只检查时只读并列出待办。

## Codex

在 Codex 中调用 `$lmk-market:check-plugins` 或直接读取本文件时，只管理 Codex，不运行 `claude`，不读写 Claude 的配置和缓存。

1. 用 `codex --version`、`codex plugin --help` 确认 CLI 有 `add`、`list`、`marketplace`。找不到时先检查桌面端是否带有可用的 CLI。仍不可用就说明缺少的能力和安装或升级方法，停下。
2. 用 `codex plugin marketplace list --json` 查 `marketplaces` 中的 `lmk123`。已存在时先运行 `codex plugin list --marketplace lmk123 --available --json`，记下 `installed` 的插件名、版本和启用状态。以市场的 `marketplaceSource` 判定来源：
   - 没有 lmk123 市场时运行 `codex plugin marketplace add lmk123/cc-plugins`。
   - Git 来源指向 lmk123/cc-plugins 时运行 `codex plugin marketplace upgrade lmk123 --json`，保留原来的 ref。检查返回的 `errors`。
   - 本地目录直接用当前 checkout，不 pull、不改源码。来源不明、指向其他仓库或本地清单的插件仓库对不上时，先告诉用户并确认来源，不删市场重加。
   - 添加或刷新失败就汇报，别用过期快照继续安装。只检查时不添加、不刷新。
3. 再查市场和插件列表。市场 `root` 下的 `.claude-plugin/marketplace.json` 是共用清单，按它的版本和 `installed` 的实际版本比对。列表的 `enabled` 已经算上当前项目的配置。`available` 是未安装项：`enabled: true` 的是启用了但没装上，`enabled: false` 不代表用户禁用了插件。
   - 常用的 `devflow`、`lmk-market`、`cvox` 缺失就补装。其他插件只处理已装的、启用了但没装上的和用户点名的。不要照搬 Claude 的 scope，不改项目配置。
   - 保留用户或项目显式设置的 `enabled = false`。配置文件里只看相关的 `[plugins."<插件>@lmk123"]` 项，用户配置在 `$CODEX_HOME/config.toml`（默认 `~/.codex/config.toml`）。已装但禁用、被策略限制的只汇报，别用 add 重新启用。
   - 对缺失项和已启用但落后于市场的插件逐个运行 `codex plugin add <插件>@lmk123 --json`。它会把用户配置里该插件的 `enabled` 写成 `true`，对所有项目启用，所以运行前先记下用户配置里的这一项。列表里 `enabled: true`、用户配置里却没有 `enabled = true` 的，是只在当前项目启用的插件：装完立刻把这一项恢复原样，原来没有的删掉，原来是 `false` 的改回 `false`。不先卸载，不把更高版本降回去。单项失败记下原因，继续其余项。
4. 用 `codex plugin list --marketplace lmk123 --json` 核对结果。汇报来源、版本变化、禁用和失败项。安装或更新后提醒新开会话。其中有带 hook 的插件（cvox、lean-context）时，提醒用户在 `/hooks` 或桌面端的 Hooks 设置中检查并信任，更新改了脚本也要重新信任，信任前 hook 不会运行。不要替用户信任 hook。**到此结束**。

## Claude Code

在 Claude Code 中用 `/lmk-market:check-plugins` 或直接读取本文件时，按下面七步执行。

下面写了「不用问」的操作直接做；写了「先问用户」的，问了得到同意再做；写了「最后告诉用户」的，不要自己处理，留到第 7 步一起汇报。

## 1. 确认装了 Claude Code 命令行

```bash
claude --version
```

在 Claude Desktop 里用时可能还没装命令行。没装就用官方安装方式装上，不用问用户：

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

装完当前终端找不到 `claude` 的话，后面的命令改用安装输出里给的完整路径（一般是 `~/.local/bin/claude`）。

已经装了但版本太旧的话，后面的 `claude plugin` 命令会报不认识子命令或参数（比如 `--json`）：先运行 `claude update` 升到最新，再继续，不用问用户。

## 2. 添加或更新市场

```bash
claude plugin marketplace list --json
```

- 没有 lmk123：

  ```bash
  claude plugin marketplace add https://github.com/lmk123/cc-plugins.git
  ```

- 有 lmk123：

  ```bash
  claude plugin marketplace update lmk123
  ```

- 已有的 lmk123 来源不是这个 git URL（比如 github 源）：照样运行上面的 `update`，最后告诉用户，不要自己删了重加（删市场会连带卸载它的插件）。

## 3. 用户级装好 devflow、lmk-market 和 cvox

```bash
claude plugin list --json
```

再确定当前项目的根目录，记作 `<项目根>`：

```bash
git rev-parse --path-format=absolute --git-common-dir
pwd -P
```

第一条的输出以 `/.git` 结尾的，去掉 `/.git` 就是 `<项目根>`，在 Claude Desktop 的 worktree 会话里它是主检出的根目录；第一条报错（不在 git 仓库里）或不以 `/.git` 结尾的，用 `pwd -P` 的输出。主目录本身是 git 仓库、bare 仓库挂 worktree、把仓库的子目录当项目打开这类少见情况下可能定错，有意不处理。下文：

- **当前项目的记录**：list 里 scope 为 project 或 local、且 `projectPath` 是 `<项目根>` 的记录（`projectPath` 和上面两条命令的输出都是解析过符号链接的真实路径）。其他 `projectPath` 的都是其他项目的记录，包括在 worktree 里装出来、`projectPath` 是 worktree 路径的。
- **`.claude/settings.local.json`** 都指 `<项目根>` 下的那份：worktree 里的 Claude Code 读写的也是它。`.claude/settings.json` 仍指当前目录下的，对它的改动随当前分支提交。
- **当前目录（`pwd -P`）不是 `<项目根>` 的**（worktree 会话，或在子目录里运行）：下面要运行 project、local 级 `claude plugin uninstall` 的地方都不在这里运行，记下插件和 scope，最后告诉用户到 `<项目根>` 里再运行一次本 skill；project、local 级 `install` 按第 5 步 `cd` 到项目目录运行；`claude plugin update` 照常在这里运行。实测（`claude` 2.1.336）install 把 `projectPath` 记成当前目录、uninstall 只找 `projectPath` 是当前目录的记录，update 才会找到 `<项目根>` 的记录。

确认 `devflow@lmk123`、`lmk-market@lmk123` 和 `cvox@lmk123` 都有一条 scope 为 user 且已启用的记录（对所有项目生效）。这三个不用问用户：

- 没装的：`claude plugin install <插件>@lmk123 --scope user`
- 装了没启用的：`claude plugin enable <插件>@lmk123 --scope user`。报 already enabled at user scope 的就是用户级已启用，不算失败：项目设置里值为 false 时（比如让 cvox 在这个项目里静音），list 会把用户级的记录也显示成没启用，那个 false 不要动

用户级装好并启用后，当前项目就不需要它们的项目级、local 级安装了：list 里这三个插件当前项目的记录（当前目录不是 `<项目根>` 的不在这里卸，见上面），运行下面的命令卸掉，不用问用户。对应设置文件（project 级看 `.claude/settings.json`，local 级看 `.claude/settings.local.json`）的 enabledPlugins 里这个插件值为 false 的不卸：那是有意关掉的，卸载会把这个 false 一起删掉。卸载会把值为 true 的条目一起删掉，留下空的 enabledPlugins，卸之前记下哪些 scope 有这条，第 4 步要用。

```bash
claude plugin uninstall <插件>@lmk123 --scope <scope>
```

当前目录是用户主目录（`~`）的话不卸，最后告诉用户这些 project / local 级记录没卸：这里的 `.claude/settings.json` 就是用户级设置，卸 project 级会把用户级的启用条目一起删掉。用户级没装好或没启用的插件，先不卸它的项目级、local 级记录；卸载失败的连同报错最后告诉用户。

## 4. 整理当前项目的插件设置

当前目录是用户主目录（`~`）的话，这里的 `.claude/settings.json` 就是用户级设置，不是项目设置：跳过这一步，最后告诉用户到项目目录里再运行一次。

- **enabledPlugins 里有 `"devflow@lmk123": true`、`"lmk-market@lmk123": true` 或 `"cvox@lmk123": true`，或第 3 步卸过 project 级、local 级的 devflow / lmk-market / cvox**：第 3 步确认这个插件在用户级已装好并启用后，把这条从项目的 enabledPlugins 里删掉（第 3 步卸过项目级记录的已经没了），删完 enabledPlugins 空了就把这个键也删掉，不用问用户。第 3 步没装好的先留着，最后告诉用户。值为 false 的是项目有意关掉的，不要动。第 3 步卸过 local 级 devflow / lmk-market / cvox 的，`.claude/settings.local.json` 的 enabledPlugins 空了也把这个键删掉。
- **extraKnownMarketplaces.lmk123** 的值应为：

  ```json
  {"source": {"source": "git", "url": "https://github.com/lmk123/cc-plugins.git"}}
  ```

  - 已有但写成 github 源（`{"source": "github", "repo": "lmk123/cc-plugins"}`）就改成这个，不管项目启用了哪些插件。
  - 写成其他形式（比如本地目录）的先问用户。
  - 处理完上面几条后 `.claude/settings.json` 的 enabledPlugins 里还有值为 true 的 `@lmk123` 插件（比如 lean-context、webext）但没有这一项，就补上，不然别的电脑打开项目不会提示安装。
  - 处理完上面几条后 `.claude/settings.json` 的 enabledPlugins 里已经没有值为 true 的 `@lmk123` 插件的话，问用户要不要删掉 extraKnownMarketplaces.lmk123（留着的话别的电脑打开项目仍会提示添加市场，却没有插件可装）。当前目录不是 `<项目根>` 的先不问，最后告诉用户到 `<项目根>` 里再运行一次本 skill 时再决定。

## 5. 给本机各项目补装设置里启用的插件

项目设置里启用了、本机还没装的 `@lmk123` 插件都装上，不用问用户；设置里没写的插件不管，也不要问要不要装。

先列出要看的项目：`<项目根>`，加上 Claude Code 在本机打开过的目录：

```bash
jq -r '.projects | keys[]' ~/.claude.json
```

去掉重复的、用户主目录（`~`）本身（那里的 `.claude/settings.json` 是用户级设置），以及路径里带 `/.claude/worktrees/` 的（Claude Desktop 和 `claude --worktree` 建的 worktree，以主检出为准）。其他位置的 worktree、把子目录当项目打开的会被当成单独的项目，有意不处理。

每个项目读 `<项目>/.claude/settings.json` 和 `<项目>/.claude/settings.local.json`（目录或文件不存在的跳过），挑出 enabledPlugins 里值为 true 的 `@lmk123` 插件：

- devflow、lmk-market、cvox 不管：第 3 步已在用户级装好。
- `.claude/settings.local.json` 里同一插件值为 false 的不装：本机有意关掉的。
- 第 3 步的 list 里这个插件有 scope 为 user 的记录，或有 `projectPath` 是这个项目的记录（本机关掉的也算），就不用装。

剩下的按启用它的文件定 scope：`.claude/settings.json` 里是 true 的用 `project`，只在 `.claude/settings.local.json` 里是 true 的用 `local`。install 把 `projectPath` 记成当前目录，又没有指定项目的参数，所以先 `cd` 到这个项目（当前目录就是这个项目的不用 `cd`）：

```bash
cd "<项目>" && claude plugin install <插件>@lmk123 --scope <scope>
```

`cd` 到工作目录以外会弹权限确认，是预期的。装失败的连同项目路径和报错最后告诉用户。

## 6. 把已装的插件更新到最新版本

第 2 步市场没能添加或更新成功的话，跳过这一步，最后告诉用户（`claude plugin update` 从本机的市场副本取最新版，市场没更新就取不到新版本）。

重新运行一次：

```bash
claude plugin list --json
```

从中挑出下面这些 `@lmk123` 插件这次没有新装的记录：

- devflow、lmk-market、cvox
- 其他 `@lmk123` 插件（比如 lean-context、webext）：不是每台电脑、每个项目都装，有符合下面条件的记录才更新；没有就不管，汇报里也不要提（第 5 步补装失败的除外）

两类都只挑：

- scope 为 user 的
- 当前项目的记录（见第 3 步）；其他项目的记录不管

每条运行下面的命令，`--scope` 填这条记录自己的 scope，不用问用户，当前目录不是 `<项目根>` 也照常运行；已经是最新版的会直接提示不用更新。project、local 级更新成功的输出里写着更新的是哪个目录的记录，不是 `<项目根>` 的（当前目录自己也有这个插件的记录时会这样），最后告诉用户到 `<项目根>` 里再运行一次本 skill：

```bash
claude plugin update <插件>@lmk123 --scope <scope>
```

更新前的版本号取这次 list 里的 `version`，全部更新完再运行一次 `claude plugin list --json` 取更新后的版本号，留给第 7 步汇报。更新被拒、输出里要求确认市场声明的命令的（在 Bash 工具里不是终端，不会弹确认，而是直接拒绝），不要加 `-y` 或 `--accept-command` 重试，最后告诉用户在自己的终端里运行这条命令、看过要执行的命令再确认（scope 为 project 或 local 的，要先 `cd` 到 `<项目根>` 再运行，汇报里写出这个目录）；其他原因更新失败的，最后连同报错告诉用户。

## 7. 汇报

列出 devflow、lmk-market、cvox 各自的状态和版本号（更新了的写出从哪个版本升到哪个版本），第 6 步挑出来的其他插件也同样列出（第 6 步跳过了的，照它的条件从第 3 步的 list 里挑；没装的其他插件不要提），第 5 步给哪些项目补装了哪些插件、什么 scope（补装失败的连同项目路径和报错汇报），再写卸掉了当前项目哪些 scope 的 devflow / lmk-market / cvox、你改了什么，以及前面说要最后告诉用户的情况。装了、启用了或更新了插件的话，提醒用户运行 `/reload-plugins` 或重启 Claude Code 才会生效。
