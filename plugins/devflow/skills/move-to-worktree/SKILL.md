---
name: move-to-worktree
description: 把当前未提交的改动（含暂存区和未跟踪文件）搬进一个从当前提交新建的 worktree，原 checkout 恢复干净，当前会话切到新 worktree 接着干；当前在默认分支以外的分支上时，连分支一起搬进 worktree，原 checkout 切回默认分支
argument-hint: "[可选：worktree 名或分支名、只搬哪些文件、要新建分支等补充要求]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git rev-parse:*)
  - Bash(git rev-list:*)
  - Bash(git diff:*)
  - Bash(git worktree list:*)
  - Bash(git check-ignore:*)
  - Bash(git worktree add -b:*)
  - Bash(git worktree add --detach:*)
  - Bash(git stash push:*)
  - Bash(git stash list:*)
  - Bash(git stash apply:*)
---

# 把当前改动搬进新 worktree

从当前提交新建一个 worktree 和分支，把还没提交的改动（暂存区、未暂存的改动、未跟踪文件，暂存状态照旧）搬过去，原 checkout 恢复干净，再把当前会话切进新 worktree。已经提交的不搬：新分支从当前 HEAD 建，本来就带着它们。

当前在默认分支以外的分支上时走「分支模式」：不新建分支，把当前分支本身（连同未提交的改动，没有改动也照搬）搬进新 worktree，原 checkout 切回默认分支。一个分支同一时间只能被一个 worktree 检出，所以新 worktree 先以分离 HEAD 建出来，等原 checkout 切走后再切到这个分支。

用户主动调用本技能就是同意新建 worktree 和分支（分支模式下是把原 checkout 切回默认分支）、搬走改动、切换会话，这些都不用再问。

调用参数可以为空。Claude Code 取 `$ARGUMENTS`，Codex 取用户本次调用 `$devflow:move-to-worktree` 时附带的文字。写了名字的，带 `/` 的当完整分支名，目录名用把 `/` 换成 `-` 的结果；不带 `/` 的当 `<name>`；分支模式下名字只用作目录名，分支不变。写了要新建分支的，不走分支模式。写了只搬哪些文件的，第 1 步的清单、第 4 步的 stash、第 7 步的对照都只算这些路径，其余改动留在原处（分支模式下它们会跟着原 checkout 切到默认分支，切不过去时 `git switch` 会拒绝）。写了别的要求，照着做。

## 1. 摸清现状

```bash
git status --long
git status --short --untracked-files=all
git rev-parse HEAD
git rev-parse --abbrev-ref HEAD
git rev-parse --abbrev-ref origin/HEAD
git worktree list --porcelain
```

- 有 merge、rebase、cherry-pick、revert、am 或 bisect 正在进行（`git status --long` 会提示，短格式不显示）：告诉用户，停下。stash 只带走改动，进行中的状态会留在原 checkout 里。
- 定模式：`git rev-parse --abbrev-ref HEAD` 输出的是当前分支名，输出 `HEAD` 是分离 HEAD。`git rev-parse --abbrev-ref origin/HEAD` 输出 `origin/<默认分支>`，去掉 `origin/` 记作 `<default>`；报错（没有 `origin/HEAD`）时，当前分支叫 `main` 或 `master` 就把它当 `<default>`，否则问用户默认分支是哪个。当前在 `<default>` 以外的分支上、参数没要求新建分支的，走分支模式，当前分支名记作 `<branch>`；其余情况照常新建分支。
- 分支模式下，`git worktree list --porcelain` 里有别的 worktree 带着 `branch refs/heads/<default>`（默认分支被别处检出，原 checkout 切不过去；当前会话本身在桌面应用建的 worktree 里时通常就是这样）：告诉用户，停下，什么都不动；想照旧从当前提交新建分支搬走改动的，可以在参数里写上要新建分支再调用一次。
- `git status --short` 没有输出：分支模式照常往下走，第 4、6、7 步里跟改动有关的都跳过；不是分支模式的，没有要搬的改动，告诉用户，停下，不建 worktree。有输出就原样记下，记作「搬前清单」，第 7 步对照用。
- `git rev-parse HEAD` 的结果记作 `<base-sha>`。
- `git worktree list --porcelain` 第一项 `worktree <路径>` 是主 checkout，记作 `<main>`。当前会话已经在某个 worktree 里也一样：新 worktree 都放在主 checkout 下。
- 不是分支模式时，`git rev-parse --abbrev-ref @{u}` 有输出（当前分支有 upstream）时记作 `<upstream>`，再用 `git rev-list --count <upstream>..HEAD` 记下原分支领先几个提交，第 8 步汇报用；没有 upstream（报错）就跳过。

## 2. 定名字，建 worktree

参数没给名字时，看 `git diff --stat`、`git diff --cached --stat` 和未跟踪文件，按改动的内容起一个简短的英文 kebab-case 名字（比如 `fix-login-redirect`），记作 `<name>`。分支模式下改用分支名：去掉开头的 `claude/`（Codex 中去掉 `codex/`），其余的 `/` 换成 `-`（`claude/fix-login` 是 `fix-login`，`feat/a` 是 `feat-a`）。

- 分支 `<branch>`：分支模式下就是当前分支；否则参数给了完整分支名就用它，没给时 Claude Code 用 `claude/<name>`，Codex 用 `codex/<name>`
- 路径 `<path>`：Claude Code 用 `<main>/.claude/worktrees/<name>`，Codex 用 `<main>/.worktrees/codex/<name>`。下面的忽略检查和写入都用对应的相对目录

在主 checkout 根目录检查（只跑当前平台那条）：

```bash
git check-ignore -q .claude/worktrees/  # Claude Code
git check-ignore -q .worktrees/codex/   # Codex
```

退出码不是 0（没被忽略）时，把上面检查的目录（含末尾的 `/`）作为单独一行追加到 `$(git rev-parse --git-common-dir)/info/exclude` 末尾，不改 `.gitignore`。不加的话，主 checkout 的 `git status` 会一直显示这个目录，原 checkout 就不算干净。

回到原 checkout 建 worktree（第 3、4 步仍在原 checkout 执行）：

```bash
git worktree add -b <branch> "<path>" <base-sha>
```

分支模式下 `<branch>` 还被原 checkout 检出着，改成先以分离 HEAD 建出来，第 6 步再切到分支上：

```bash
git worktree add --detach "<path>" <base-sha>
```

只能用这两种形式，不加 `--force`，不把 `-b` 换成 `-B`（`-B` 会把同名的已有分支重置掉）。被拒（分支已存在、目录已存在等）就换个名字（比如加 `-2`）再试一次，还被拒就把报错告诉用户，停下。到这里原 checkout 还没动过。

## 3. 复制 `.worktreeinclude` 列出的被忽略文件

当前 checkout 根目录没有 `.worktreeinclude` 就跳过。Claude Code 自己建 worktree 时会把同时匹配 `.worktreeinclude`（gitignore 语法）、又被 git 忽略的文件（`.env` 之类）复制过去，手动 `git worktree add` 不会，这里补上：

```bash
git ls-files -z --others --ignored --exclude-from=.worktreeinclude | git check-ignore -z --stdin | tar -cf - --null -T - | tar -xvf - -C "<path>"
```

在当前 checkout 根目录跑。这一步要放在第 4 步之前：`.worktreeinclude` 本身还没提交时，stash 会把它一起搬走。被忽略的文件只是复制，原 checkout 里的照旧留着。

## 4. 把改动存进 stash

```bash
git stash push --include-untracked -m "devflow move-to-worktree <name>" [-- <路径>...]
git stash list --format='%H %gs'
```

stash 只能用这个形式，不加 `--all`（会把 `node_modules/` 这类被忽略的文件一起收走、从原 checkout 删掉）。`-- <路径>...` 只在参数限定了文件时加。

在 `git stash list` 的输出里找带 `devflow move-to-worktree <name>` 的那一行（有多行时取最上面的），它的 SHA 记作 `<stash-sha>`。stash 栈是所有 worktree、所有会话共用的，别的会话随时可能往里推或弹出，所以之后一律按 `<stash-sha>` 用，不用 `stash@{0}`，也不 `pop`。

stash 失败：把报错告诉用户，停下，改动还在原处；告诉用户第 2 步建的空 worktree 还在，不要了可以 `git worktree remove "<path>"`、`git branch -d <branch>`（分支模式下分支是原来的，不删）。

分支模式下，stash 之后（没有改动就直接）把原 checkout 切回默认分支：

```bash
git switch <default>
```

只能用这个形式，不加 `-f`、`--discard-changes`，不用 `-C`。当前分支忽略、默认分支却跟踪着的同名文件会被 git 直接覆盖，罕见，有意接受。失败了：把报错告诉用户，停下；原 checkout 还在 `<branch>` 上，有 stash 的在原 checkout 里 `git stash apply --index <stash-sha>` 放回改动，第 2 步建的 worktree 不要了可以 `git worktree remove "<path>"`。

## 5. 切换会话

**Codex**：从这一步起把每条命令的工作目录显式设为 `<path>`，编辑时也用新目录下的路径。桌面端提供 `attach_worktree` 时用绝对路径关联当前对话，返回 pending 就用 `get_worktree_creation_status` 查看结果。关联失败也要在新目录完成恢复和核对。关联本身不代表默认目录切换成功，第 8 步按实际情况说明，必要时给出 `codex -C "<path>"`。跳到第 6 步。

**Claude Code**：用 EnterWorktree 工具，`path` 填 `<path>`，把当前会话切进新 worktree（只以名字列在延迟工具里时先用 ToolSearch 加载）。之后的命令都在新 worktree 里跑。

没有这个工具，或者调用被拒、报错：不切换，第 6、7 步的 git 命令改成 `git -C "<path>" …`，第 8 步汇报时请用户到 `<path>` 开新会话接着做（命令行里是 `cd "<path>" && claude`）。

## 6. 恢复改动

分支模式下先在新 worktree 里切到分支上（第 2 步建的是分离 HEAD，和分支在同一个提交上，不会有冲突）：

```bash
git switch <branch>
```

失败了：把报错告诉用户，停下。说明原 checkout 已经切到 `<default>`，`<branch>` 现在没有被任何地方检出；想回到原状，在原 checkout 里 `git switch <branch>`，有 stash 的再 `git stash apply --index <stash-sha>` 放回改动，新 worktree 不要了可以 `git worktree remove "<path>"`。然后恢复改动：

```bash
git stash apply --index <stash-sha>
```

新 worktree 和原 checkout 在同一个提交上，正常不会冲突。失败了：不要 drop，把报错告诉用户，说明改动都还在 `<stash-sha>` 里，原 checkout 里 `git stash apply --index <stash-sha>` 就能放回原处，然后停下。分支模式下原 checkout 已经在 `<default>` 上，不要让用户在那里 apply（改动会落到默认分支上），改成在新 worktree 里解决冲突或清理后重新 apply。

## 7. 核对，清掉 stash

```bash
git status --short --untracked-files=all
```

和第 1 步的「搬前清单」逐行对照，文件和状态列（哪些在暂存区、哪些没暂存）都要一样；`.worktreeinclude` 复制过来的被忽略文件不会出现在这里。

- 对得上：用 `git stash list --format='%gd %H'` 找到 `<stash-sha>` 现在的 `stash@{n}`，再 `git stash drop stash@{n}`。找不到这个 SHA（别的会话动过 stash 栈）就跳过，不要按位置猜。查到位置和 drop 之间别的会话恰好动了栈会删错，罕见，有意接受：`git stash drop` 会打印删掉的 SHA，和 `<stash-sha>` 不一样就用 `git stash store <那个 SHA>` 放回去。`git stash drop` 没放进免确认列表，执行时会弹权限确认，这是有意的。
- 对不上：不 drop，在汇报里列出差异，告诉用户完整的改动还在 `<stash-sha>` 里，可以在新 worktree 里对照 `git stash show --include-untracked -p <stash-sha>` 补齐。

## 8. 汇报

用几句话告诉用户：

- 新 worktree 的路径和分支、从哪个提交建的（`<base-sha>` 的短 SHA）、搬了几个文件，原 checkout 现在是干净的（参数限定了文件的，说明其余改动还留在原处）。分支模式下说明分支本身搬了过去，原 checkout 已切回 `<default>`；这里没拉取远程，本地 `<default>` 可能落后于远程
- 会话已经切到新 worktree；没切成的，请用户去 `<path>` 开新会话
- 第 3 步复制了哪些被忽略的文件。其余被忽略的文件（依赖目录、构建产物、没列进 `.worktreeinclude` 的 `.env` 等）没带过去，需要的话在新 worktree 里重新安装或自己复制
- 第 1 步记下原分支领先 `<upstream>` 的提交数不为 0 时，说明：这些提交新分支也带着，原分支没动；想让原分支回到 upstream，可以在原 checkout 里 `git reset --keep <upstream>`（填成实际值）。只给命令，不替用户执行。
