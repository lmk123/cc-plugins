---
name: prune-claude
description: 找出已经无用的 claude 开头的本地分支、远程分支和 worktree，列清单给你确认后删掉；worktree 里有被 git 忽略的文件时先列给你看，你确认没用才删
argument-hint: "[可选：分支前缀（默认 claude）、远程名或 base 分支名]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git branch --show-current)
  - Bash(git remote -v)
  - Bash(git config --get:*)
  - Bash(git rev-parse:*)
  - Bash(git rev-list:*)
  - Bash(git for-each-ref:*)
  - Bash(git worktree list:*)
  - Bash(git merge-base:*)
  - Bash(git log:*)
  - Bash(git ls-remote:*)
  - Bash(git fetch:*)
  - Bash(gh pr list:*)
---

# 清理无用的 claude 分支和 worktree

用 Claude Code 久了，仓库里会积累很多 `claude/…`、`claude-…` 开头的本地分支、远程分支，以及 `.claude/worktrees/` 下的 worktree，对应的 PR 大多早已合并。两端都默认清理 `claude` 前缀。要清理 Codex 的分支，显式调用 `$devflow:prune-claude codex`。这个 skill 找出其中已经无用的，列清单给用户确认后删掉。

分两段走，中间必须停下等用户确认：

1. **出清单**（第 1–3 步）：只读，不删任何东西。
2. **执行**（第 4–5 步）：用户明确同意后才做，只删清单里列出、用户同意的项。

调用参数可以为空。Claude Code 取 `$ARGUMENTS`，Codex 取用户本次调用 `$devflow:prune-claude` 时附带的文字。里面写了分支前缀、远程名或 base 分支名的，以它为准。参数里的词按这个顺序认：是 `git remote -v` 里的远程名就当远程；是已有分支名（`git rev-parse --verify --quiet refs/heads/<词>` 或 `refs/remotes/<remote>/<词>` 有输出）就当 base；其余当前缀。一个词能对上好几种、或者看不出用意时，问用户。

## 1. 确定范围

- **前缀**（记作 `<prefix>`）：默认 `claude`，同时覆盖 `claude/xxx` 和 `claude-xxx`；`claudette` 这类前缀后面直接跟字母的不算。下文「带前缀」都按这个意思。
- **远程**（记作 `<remote>`）：有 `origin` 用 `origin`；没有就用 `git remote -v` 里唯一的那个；有多个又没有 `origin` 就问用户。没有远程就只处理本地分支和 worktree。
- **base 分支**（记作 `<base>`）：参数里给了就用；否则 `git ls-remote --symref <remote> HEAD`，取 `ref: refs/heads/<base>` 里的名字。没有远程时：`git config --get init.defaultBranch` 给出的分支本地存在就用它，否则本地 `main`、`master` 里存在的那个；都没有或两个都有就问用户。
- 先同步远程：`git fetch --prune <remote>`。fetch 只能用这个形式，不要加 `+` refspec 或往本地分支里 fetch。没有远程时跳过 fetch，也跳过下面的 PR 信息，只按祖先关系判断。
- 当前会话所在的目录：`git rev-parse --show-toplevel`；当前分支：`git branch --show-current`。这两个都不在清理范围内。

列引用时 `git for-each-ref` 要给下面三个模式：`*` 不跨 `/`，单写 `<prefix>-*` 匹配不到 `claude-xxx/yyy`；也不要写成 `<prefix>*`，那会连 `claudette` 一起匹配上：

```bash
git for-each-ref --format='%(refname:short) %(objectname) %(committerdate:relative)' 'refs/heads/<prefix>/**' 'refs/heads/<prefix>-*' 'refs/heads/<prefix>-*/**'
git for-each-ref --format='%(refname:short) %(objectname) %(committerdate:relative)' 'refs/remotes/<remote>/<prefix>/**' 'refs/remotes/<remote>/<prefix>-*' 'refs/remotes/<remote>/<prefix>-*/**'
git worktree list --porcelain
```

## 2. 判断哪些无用（只读）

### PR 信息

```bash
gh pr list --repo <owner>/<repo> --state all --limit 1000 --json number,url,state,headRefName,headRefOid,baseRefName,isCrossRepository
```

`<owner>/<repo>` 取 `<remote>` 的 URL（不区分 SSH / HTTPS，去掉末尾 `.git`）；主机不是 `github.com`（GitHub Enterprise）时写成 `<host>/<owner>/<repo>`，否则 gh 会去查 github.com 上的同名仓库。按 `headRefName` 对分支时只认 `isCrossRepository` 为 false 的 PR，fork 里的同名分支不算；按 `baseRefName` 对分支时不过滤，fork 发来的 PR 也会以本仓库的分支为 base。返回条数等于 `--limit` 时调大再查。gh 用不了（没装、没登录、不是 GitHub）时跳过，只按下面的祖先关系判断，并告诉用户：squash / rebase 合并的分支会因此被判成「有未合并的提交」而保留。

### 分支

本地分支和远程分支各自判断，下面的「tip」是分支当前指向的提交：

- **已无用**，满足任一条：
  - tip 已在 base 里：`git merge-base --is-ancestor <tip> refs/remotes/<remote>/<base>`（没有远程时用本地 `refs/heads/<base>`）。没提交过东西的空分支也算。
  - 有同名、已合并（`state` 为 `MERGED`）的 PR，且 tip 已在那个 PR 里：`git merge-base --is-ancestor <tip> <headRefOid>`。`<headRefOid>` 本地没有时（`git rev-parse --verify --quiet <headRefOid>^{commit}` 没输出）不算满足。这条覆盖 squash / rebase 合并。
- **有 open PR**（同名 PR 里有 `OPEN` 的）：保留，不管上面满不满足。
- **是 open PR 的 base**（远程分支是某个 `OPEN` PR 的 `baseRefName`，比如叠起来的 PR）：远程分支保留，不管上面满不满足，写明是哪个 PR 的 base。删掉 PR 的 base 分支，GitHub 会把那个 PR 直接关掉。本地分支不受这条影响。
- **PR 已关闭未合并**（同名 PR 只有 `CLOSED` 的，且不满足「已无用」）：单列，默认保留，用户点名才删。
- **其他**（有不在 base、也不在已合并 PR 里的提交）：保留，用 `git rev-list --count refs/remotes/<remote>/<base>..<tip>`（没有远程时用 `refs/heads/<base>..<tip>`）列出领先的提交数和最后提交时间。

不碰：`<base>` 本身、当前分支、`<remote>/HEAD`。

### worktree

范围：`git worktree list --porcelain` 里分支带前缀的项，以及以下 `detached` 项。Claude Code 沿用 `.claude/worktrees/`。Codex 只在前缀为 `claude` 时看 `.claude/worktrees/`，前缀为 `codex` 时看主 checkout 下的 `.worktrees/codex/`，不凭路径清理桌面应用管理的其他 detached worktree。

- 跳过：第一项（主 checkout）、当前会话所在的目录。
- 标着 `locked`：保留，说明被锁定（有锁定原因一并列出）。
- 它的分支（detached 的就是它的 HEAD）没达到「已无用」：保留，原因同那个分支。`prunable` 的也一样：detached 的 `prunable` 记录里的 HEAD 可能是那些提交唯一的引用，目录也可能只是被移走或在没挂载的盘上（`git worktree repair` 能接回来），清掉记录提交就找不回了。
- 达到了、标着 `prunable`（目录已经不在了）的：列入「将删除的 worktree」，执行时用 `git worktree remove "<path>"` 只清这一条记录。不要用 `git worktree prune`：它会把所有 `prunable`、未 `locked` 的记录一起清掉，包括范围外的和用户说了要留的。
- 达到了、目录还在的，看工作区。把这些 worktree 的路径都填进下面这一条命令里一起跑（只弹一次权限确认），路径加引号：

  ```bash
  for p in "<path1>" "<path2>"; do echo "== $p"; git -C "$p" -c core.quotePath=false status --porcelain --ignored --untracked-files=normal; done
  ```

  `--untracked-files=normal` 不能省：用户配置了 `status.showUntrackedFiles=no` 时，省掉它就看不到未跟踪文件。`core.quotePath=false` 让中文文件名原样输出；含空格、引号等的路径仍会被双引号包起来、带转义，后面拼路径前要先还原。按每个 worktree 的输出分三种：

  - **有 `!!` 以外的行**（已跟踪文件的改动、`??` 未跟踪文件）：保留，把这些行列出来。`git worktree remove` 不加 `--force` 也会拒绝删它。
  - **只有 `!!` 行**：归入「需要你确认的 worktree」。`git worktree remove` 不加 `--force` 也会把被 git 忽略的文件一起删掉、不提示，所以这一组必须让用户看过再决定。为了帮用户判断，用一条命令把这组的每个 `!!` 条目都过一遍（`<main>` 是主 checkout 的路径）：
    - 文件：`cmp -s "<path>/<file>" "<main>/<file>"`，相同的标「与主 checkout 相同」（多半是创建 worktree 时从主 checkout 复制过来的，比如 `.env`）；主 checkout 没有或内容不同的标「只在这个 worktree 里」。
    - 目录（以 `/` 结尾）：`du -sh "<path>/<dir>"` 标大小。`node_modules/`、`dist/`、`.next/` 这类依赖或构建产物可以注明「通常可重新生成」，但删不删由用户决定。
  - **没有输出**：可以直接删。

### 检查会话占用

Codex 有 `list_threads` 时用 history 模式分页查当前主机的未归档 Codex 会话，必要时用 `read_thread` 只取元数据，按本仓库的工作路径和分支套用下面的保留规则。正在运行、等用户输入的算活跃。查不到的会话（包括另一客户端的会话）在清单里说明，不要把没查到当成无人使用的依据。

**Claude Code**：有 `mcp__ccd_session_mgmt__list_sessions` 工具时（没加载的先用 ToolSearch 按名字加载；加载不到就跳过这一节），用它列出未归档的会话（`limit` 给大一点，比如 200；返回条数等于 `limit` 时调大再查，漏掉的会话就保护不到），按每个会话的 `branch` 和 `cwd` 对上分支和 worktree（`cwd` 等于 worktree 路径或在它的子目录里都算）：

- 会话 `live` 为 true，或 `state` 是 `working`、`needs_input`：一律保留，说明在哪个会话里。
- 其他未归档会话的分支和 worktree：即使满足「已无用」也单列，默认保留，用户点名才删。删了 worktree 和分支，那个会话就没法接着用了。

没有对应工具时（如命令行里），没法知道别的会话是不是正在用某个 worktree，在清单里提醒用户一句。

### 分支和 worktree 的关系

worktree 检出着的分支，只有那个 worktree 也在本次删除之列时才能删；worktree 保留的，它的分支也保留。

## 3. 给清单，等确认

按下面的分组列出，每项编号，方便用户点名。每项写出分支名 / worktree 路径、tip 短 SHA、最后提交时间、判定依据（已在 base 里，或者是哪个已合并的 PR）：

1. **将删除的 worktree**（工作区干净的，以及分支已无用的 `prunable` 记录）
2. **需要你确认的 worktree**：逐个列出路径和它的被忽略文件清单（附上面标的「与主 checkout 相同」「只在这个 worktree 里」、目录大小）
3. **将删除的本地分支**、**将删除的远程分支**（`<remote>/<分支>`）。第 2 组 worktree 检出着的本地分支也列在这里，注明「跟随 worktree：那个 worktree 不删就保留」
4. **默认保留、可点名删除的**：PR 已关闭未合并的分支、属于未归档会话的分支和 worktree
5. **保留**：有 open PR、是 open PR 的 base、有未合并提交、有未提交改动、被锁定、会话正在用的，各写一句原因

然后问用户是否按清单删除。说明第 2、4 组只删用户明确点名的（用户说「全部」就是这一组全删），第 1、3 组用户没反对的都删。**用户明确同意前什么都不做**。用户说了要删第 5 组的东西：有未合并提交、有未提交改动的，这个 skill 不删，告诉用户自己处理；其余的照用户说的加进删除清单。

## 4. 执行

按这个顺序做，每一步失败都只是跳过那一项、记下原因，不换别的办法绕过去：

1. **删 worktree**（包括 `prunable` 的记录）：删之前再核对一遍：
   - 重跑 `git worktree list --porcelain`，要删的每个 worktree 的 `HEAD` 和清单里的 SHA 不一样（期间有新提交，detached 的删了就找不回）就不删，汇报。
   - 目录还在的，再跑一次第 2 步那条 status 命令，输出和给用户看的不一样（多了被忽略的文件、出现了改动）就不删，汇报。

   都一样就逐个：

   ```bash
   git worktree remove "<path>"
   ```

   不加 `--force`，被拒就跳过，不要改用 `--force`、`-f -f`、`git worktree unlock` 或 `git worktree prune`。`prunable` 的记录也用这条命令删，只清掉那一条；必须在删本地分支之前，记录还在时 git 仍认为它的分支被占用，`git branch -D` 会拒绝。
2. **删本地分支**：还被 worktree 检出着的分支（worktree 没删成，或者用户没点名删第 2、4 组里那个 worktree）跳过。其余的先 `git rev-parse refs/heads/<分支>`，和清单里的 SHA 不一样（期间有新提交）就跳过；一样就：

   ```bash
   git branch -D <分支>
   ```

   用 `-D` 是因为 squash / rebase 合并的分支 `-d` 会拒绝；是否已合并在第 2 步（判断哪些无用）已经核对过。
3. **删远程分支**：每个分支用清单里的 SHA 做 lease，远程分支在这期间被推了新提交时 git 会拒绝：

   ```bash
   git push --force-with-lease=refs/heads/<分支>:<清单里的 SHA> <remote> --delete <分支>
   ```

   只能用这个形式，被拒（`stale info`、受保护分支、没权限）就跳过，不要去掉 lease 或改用别的写法重试。多个分支可以在一条命令里给多个 `--force-with-lease=…` 和多个分支名。

不碰：主 checkout、当前会话所在的 worktree 和分支、`<base>`、不带前缀的分支；不 stash、不 reset、不 checkout / switch。

`git worktree remove`、`git branch -D`、`git push`、`git -C …` 都有意不放进免确认列表，执行时会弹权限确认：这些前缀按前缀匹配，放进去会连 `--force`、删 base 分支、任意 git 子命令一起放行。

## 5. 汇报

用几句话说：删了哪些 worktree（提一句里面被 git 忽略的文件也一起删了）、本地分支和远程分支各删了几个、哪些没删成及原因、保留的各组各有几项。没删成的 worktree 和分支逐个列出路径和原因。
