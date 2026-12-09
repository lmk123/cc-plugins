---
name: check-plugins
description: 检查这台电脑上 lmk123 市场的插件装好没有：补装 Claude Code 命令行、添加或更新市场、装好用户级的 devflow 和 lmk-market，整理当前项目的插件设置，并把已装的插件更新到最新版本
disable-model-invocation: true
allowed-tools:
  - Bash(claude --version)
  - Bash(pwd -P)
  - Bash(git rev-parse --path-format=absolute --git-common-dir)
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
  - Bash(claude plugin update devflow@lmk123:*)
  - Bash(claude plugin update lmk-market@lmk123:*)
  - Bash(claude plugin update lean-context@lmk123:*)
  - Bash(claude plugin update cvox@lmk123:*)
  - Bash(claude plugin update webext@lmk123:*)
  - Bash(claude plugin uninstall lmk-feedback@lmk123:*)
  - Bash(claude plugin uninstall devflow@lmk123:*)
  - Bash(claude plugin uninstall lmk-market@lmk123:*)
---

# 换环境后检查插件

换了电脑或重装后，在项目目录里检查 lmk123 市场（lmk123/cc-plugins）的插件装好没有。用户可能是输入 `/lmk-market:check-plugins` 调用的，也可能是在还没装 lmk-market 的新电脑上让你读这个文件照做，两种情况步骤一样。

下面写了「不用问」的操作直接做；写了「先问用户」的，问了得到同意再做；写了「最后告诉用户」的，不要自己处理，留到第 6 步一起汇报。

## 1. 确认装了 Claude Code 命令行

```bash
claude --version
```

在 Claude Desktop 里用时可能还没装命令行。没装就用官方安装方式装上，不用问用户：

- macOS / Linux：

  ```bash
  curl -fsSL https://claude.ai/install.sh | bash
  ```

- Windows：

  ```bash
  powershell -NoProfile -Command "irm https://claude.ai/install.ps1 | iex"
  ```

装完当前终端找不到 `claude` 的话，后面的命令改用安装输出里给的完整路径（macOS / Linux 一般是 `~/.local/bin/claude`，Windows 一般是 `~/.local/bin/claude.exe`，即 `%USERPROFILE%\.local\bin\claude.exe`）。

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

## 3. 用户级装好 devflow 和 lmk-market

```bash
claude plugin list --json
```

再确定当前项目的根目录，记作 `<项目根>`：

```bash
git rev-parse --path-format=absolute --git-common-dir
pwd -P
```

第一条的输出以 `/.git` 结尾的，去掉 `/.git` 就是 `<项目根>`，在 Claude Desktop 的 worktree 会话里它是主检出的根目录；第一条报错（不在 git 仓库里）或不以 `/.git` 结尾的，用 `pwd -P` 的输出。下文：

- **当前项目的记录**：list 里 scope 为 project 或 local、且 `projectPath` 是 `<项目根>` 的记录。`projectPath` 和上面两条命令的输出都是解析过符号链接的真实路径；Windows 的 Git Bash 里 `pwd -P` 输出 `/c/Users/…`、git 输出 `C:/Users/…`，都换成 `C:\Users\…` 再比，不分大小写。其他 `projectPath` 的都是其他项目的记录，包括在 worktree 里装出来、`projectPath` 是 worktree 路径的。
- **`.claude/settings.local.json`** 都指 `<项目根>` 下的那份：worktree 里的 Claude Code 读写的也是它（Windows 上按 worktree 各存一份，用当前目录的）。`.claude/settings.json` 仍指当前目录下的，对它的改动随当前分支提交。
- **当前目录（`pwd -P`）不是 `<项目根>` 的**（worktree 会话，或在子目录里运行）：下面要运行 project、local 级 `claude plugin install`、`uninstall` 的地方都不在这里运行，记下插件和 scope，最后告诉用户到 `<项目根>` 里再运行一次本 skill；`claude plugin update` 照常在这里运行。实测（`claude` 2.1.336）install 把 `projectPath` 记成当前目录、uninstall 只找 `projectPath` 是当前目录的记录，update 才会找到 `<项目根>` 的记录。

确认 `devflow@lmk123` 和 `lmk-market@lmk123` 都有一条 scope 为 user 且已启用的记录（对所有项目生效）。这两个不用问用户：

- 没装的：`claude plugin install <插件>@lmk123 --scope user`
- 装了没启用的：`claude plugin enable <插件>@lmk123 --scope user`

lmk-market 原来叫 lmk-feedback，市场里已经没有 `lmk-feedback@lmk123`，装着的旧插件更新不到新版本。`lmk-market@lmk123` 在用户级装好并启用后，把 list 里这些 `lmk-feedback@lmk123` 记录卸掉，不用问用户：scope 为 user 的，以及当前项目的记录（当前目录不是 `<项目根>` 的，当前项目的记录不在这里卸，见上面）。每条运行下面的命令，`--scope` 填这条记录自己的 scope；卸 project 级的之前，先记下项目 `.claude/settings.json` 的 enabledPlugins 里 `lmk-feedback@lmk123` 的值，卸 local 级的之前记下 `.claude/settings.local.json` 里的（卸载会把这条一起删掉），第 4 步要用：

```bash
claude plugin uninstall lmk-feedback@lmk123 --scope <scope>
```

lmk-market 没装好或没启用的，先不卸 lmk-feedback；卸载失败的连同报错；其他项目的 lmk-feedback 记录（`projectPath` 不是 `<项目根>` 的）在这里卸不掉，列出它们的 `projectPath`，让用户到那些目录里再运行一次。这几种都最后告诉用户。

devflow、lmk-market 在用户级装好并启用后，当前项目就不需要它们的项目级、local 级安装了。当前目录是用户主目录（`~`）的话跳过这一段；下面说的记录确实有的话，最后告诉用户这些 project / local 级记录没卸：这里的 `.claude/settings.json` 就是用户级设置，卸 project 级会把用户级的启用条目一起删掉；留着不影响使用，第 5 步照样会更新它们。list 里这两个插件当前项目的记录（当前目录不是 `<项目根>` 的不在这里卸，见上面），先看对应设置文件（project 级看 `.claude/settings.json`，local 级看 `.claude/settings.local.json`）的 enabledPlugins 里这个插件的值：值为 false 的是项目有意关掉的，不要卸（卸载会把这个 false 一起删掉）；local 级的值为 true 时，还要看 `.claude/settings.json` 里这个插件是不是 false（lmk-market 还要看那里的 `lmk-feedback@lmk123`，包括上面卸 project 级 lmk-feedback 前记下的值，是 false 的第 4 步会换成 lmk-market 的 false），是的话也不要卸（local 级的 true 盖过项目的 false，卸了 local 级插件就在这个项目里被关掉了）。其他情况（值为 true、没有这一条、设置文件不存在）都运行下面的命令卸掉，不用问用户。项目设置里的条目删掉了、本机却还留着安装记录的，不卸就会一直被第 5 步更新。卸载不会新建设置文件；值为 true 的条目会一起删掉（卸之前记下哪些 scope 有这条，第 4 步要用），留下的空 enabledPlugins 交给第 4 步处理：

```bash
claude plugin uninstall <插件>@lmk123 --scope <scope>
```

用户级没装好或没启用的插件，先不卸它的项目级、local 级记录；卸载失败的连同报错最后告诉用户。

## 4. 整理当前项目的插件设置

当前目录是用户主目录（`~`）的话，这里的 `.claude/settings.json` 就是用户级设置，不是项目设置：跳过这一步，最后告诉用户到项目目录里再运行一次。

- **enabledPlugins 里有 `"devflow@lmk123": true` 或 `"lmk-market@lmk123": true`，或第 3 步卸过 project 级、local 级的 devflow / lmk-market**：第 3 步确认这个插件在用户级已装好并启用后，把这条从项目的 enabledPlugins 里删掉（第 3 步卸过项目级记录的已经没了），删完 enabledPlugins 空了就把这个键也删掉，不用问用户。第 3 步没装好的先留着，最后告诉用户。值为 false 的是项目有意关掉的，不要动。第 3 步卸过 local 级 devflow / lmk-market 的，`.claude/settings.local.json` 的 enabledPlugins 空了也把这个键删掉。
- **enabledPlugins 里有 `"lmk-feedback@lmk123"`，或第 3 步卸 project 级之前有**：这是 lmk-market 改名前的旧名，市场里已经没有这个插件，删掉这条（第 3 步卸过的已经没了）。值为 false 的是项目有意关掉的，enabledPlugins 里还没有 lmk-market（第 3 步卸载前也没有）的就补上 `"lmk-market@lmk123": false`。删完 enabledPlugins 空了（第 3 步的卸载会留下 `"enabledPlugins": {}`）就把这个键也删掉。都不用问用户。第 3 步没卸掉的 project 级 lmk-feedback（lmk-market 没装好、卸载失败，或当前目录不是 `<项目根>`），这条也先留着，最后告诉用户。`.claude/settings.local.json` 的 enabledPlugins 里有 `"lmk-feedback@lmk123"`、或第 3 步卸 local 级之前有的，同样处理（没有 local 级安装记录也可能有这条，比如用户在这个项目里关掉了用户级的插件）：删掉这条；值为 false 的，它的 enabledPlugins 里还没有 lmk-market（第 3 步卸载前也没有）就补上 `"lmk-market@lmk123": false`；值为 true、而 `.claude/settings.json` 处理完后有 `"lmk-market@lmk123": false` 的，它的 enabledPlugins 里还没有 lmk-market（第 3 步卸载前也没有）就补上 `"lmk-market@lmk123": true`（local 的 true 原本盖过项目的 false，不补就在这个项目里被关掉了）；enabledPlugins 空了就把这个键删掉；第 3 步没卸掉的 local 级 lmk-feedback 这条先留着。
- **enabledPlugins 里已有 `"lean-context@lmk123": true`**：项目已经决定要用，直接确认本机装好了：第 3 步的 list 里它既没有 scope 为 user 的记录，也没有当前项目的记录（见第 3 步；其他项目的记录不算），就运行 `claude plugin install lean-context@lmk123 --scope project`，不用问用户；当前目录不是 `<项目根>` 的不在这里装，见第 3 步。`.claude/settings.local.json` 里是 false 的不补装（用户在本机关掉了它，local 级盖过项目的 true）。
- **enabledPlugins 里有 `"lean-context@lmk123": false`**：项目有意关掉的，不要动，也不要问。
- **`.claude/settings.json` 里没有 lean-context，但 `.claude/settings.local.json` 里有 `"lean-context@lmk123": true`**：不要再问要不要装，只问用户要不要挪到 `.claude/settings.json`。
- **两处都没有 lean-context**：先问用户这个项目要不要装，不是每个项目都要装。用户同意了再运行 `claude plugin install lean-context@lmk123 --scope project`。当前目录不是 `<项目根>` 的先不问，最后告诉用户到 `<项目根>` 里再运行一次本 skill 时再决定（见第 3 步）。必须写进 `.claude/settings.json`，不要用 `--scope local`，也不要写进 `.claude/settings.local.json`。
- **`.claude/settings.json` 的 enabledPlugins 里有值为 true 的其他 `@lmk123` 插件**（devflow、lmk-market、lmk-feedback、lean-context 以外的，比如 webext）：项目已经决定要用。第 3 步的 list 里它既没有 scope 为 user 的记录，也没有当前项目的记录（见第 3 步），就运行 `claude plugin install <插件>@lmk123 --scope project`，不用问用户；装失败的连同报错最后告诉用户；当前目录不是 `<项目根>` 的不在这里装，见第 3 步。`.claude/settings.local.json` 里这个插件是 false 的不补装（用户在本机关掉了它，local 级盖过项目的 true）。`.claude/settings.json` 里值为 false 的是项目有意关掉的，不要动。只写在 `.claude/settings.local.json` 里的、两处都没写的都不管，也不要问要不要装。
- **extraKnownMarketplaces.lmk123** 的值应为：

  ```json
  {"source": {"source": "git", "url": "https://github.com/lmk123/cc-plugins.git"}}
  ```

  - 已有但写成 github 源（`{"source": "github", "repo": "lmk123/cc-plugins"}`）就改成这个，不管项目装没装 lean-context。
  - 写成其他形式（比如本地目录）的先问用户。
  - 处理完上面几条后 enabledPlugins 里还有值为 true 的 `@lmk123` 插件（比如装了 lean-context）但没有这一项，就补上，不然别的电脑打开项目不会提示安装。
  - 处理完上面几条后 enabledPlugins 里已经没有值为 true 的 `@lmk123` 插件的话，问用户要不要删掉 extraKnownMarketplaces.lmk123（留着的话别的电脑打开项目仍会提示添加市场，却没有插件可装）。

## 5. 把已装的插件更新到最新版本

第 2 步市场没能添加或更新成功的话，跳过这一步，最后告诉用户（`claude plugin update` 从本机的市场副本取最新版，市场没更新就取不到新版本）。

重新运行一次：

```bash
claude plugin list --json
```

从中挑出下面这些 `@lmk123` 插件这次没有新装的记录：

- devflow、lmk-market、lean-context
- 其他 `@lmk123` 插件（上面三个和 lmk-feedback 以外的，比如 webext）：不是每台电脑、每个项目都装，有符合下面条件的记录才更新；没有就不管，汇报里也不要提（第 4 步补装失败的除外）

两类都只挑：

- scope 为 user 的
- 当前项目的记录（见第 3 步）；其他项目的记录不管

`lmk-feedback@lmk123` 不更新：市场里已经没有它，第 3 步没卸掉的留给第 6 步汇报。

每条运行下面的命令，`--scope` 填这条记录自己的 scope，不用问用户，当前目录不是 `<项目根>` 也照常运行；已经是最新版的会直接提示不用更新。project、local 级更新成功的输出里写着更新的是哪个目录的记录，不是 `<项目根>` 的（当前目录自己也有这个插件的记录时会这样），最后告诉用户到 `<项目根>` 里再运行一次本 skill：

```bash
claude plugin update <插件>@lmk123 --scope <scope>
```

更新前的版本号取这次 list 里的 `version`，全部更新完再运行一次 `claude plugin list --json` 取更新后的版本号，留给第 6 步汇报。更新被拒、输出里要求确认市场声明的命令的（在 Bash 工具里不是终端，不会弹确认，而是直接拒绝），不要加 `-y` 或 `--accept-command` 重试，最后告诉用户在自己的终端里运行这条命令、看过要执行的命令再确认（scope 为 project 或 local 的，要先 `cd` 到 `<项目根>` 再运行，汇报里写出这个目录）；其他原因更新失败的，最后连同报错告诉用户。

## 6. 汇报

列出三个插件（devflow、lmk-market、lean-context）各自的状态和版本号（更新了的写出从哪个版本升到哪个版本），第 4 步补装的和第 5 步挑出来的其他插件也同样列出（第 5 步跳过了的，照它的条件从第 3 步的 list 里挑；没装的其他插件不要提，第 4 步补装失败的照样连同报错汇报），再写卸掉了哪些 scope 的 lmk-feedback、卸掉了当前项目哪些 scope 的 devflow / lmk-market、你改了什么，以及前面说要最后告诉用户的情况。装了、启用了或更新了插件的话，提醒用户运行 `/reload-plugins` 或重启 Claude Code 才会生效。
