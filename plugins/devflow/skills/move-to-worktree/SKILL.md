---
name: move-to-worktree
description: 把当前未提交的改动（含暂存区和未跟踪文件）搬进一个从当前提交新建的 worktree，原 checkout 恢复干净，当前会话切到新 worktree 接着干
argument-hint: "[可选：worktree 名或分支名、只搬哪些文件等补充要求]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git rev-parse:*)
  - Bash(git rev-list:*)
  - Bash(git diff:*)
  - Bash(git worktree list:*)
  - Bash(git check-ignore:*)
  - Bash(git worktree add -b:*)
  - Bash(git stash push:*)
  - Bash(git stash list:*)
  - Bash(git stash apply:*)
---

# 把当前改动搬进新 worktree

从当前提交新建一个 worktree 和分支，把还没提交的改动（暂存区、未暂存的改动、未跟踪文件，暂存状态照旧）搬过去，原 checkout 恢复干净，再把当前会话切进新 worktree。已经提交的不搬：新分支从当前 HEAD 建，本来就带着它们。

用户输入 `/devflow:move-to-worktree` 就是同意新建 worktree 和分支、搬走改动、切换会话，这些都不用再问。

调用参数：`$ARGUMENTS`（可能为空）。写了名字的，带 `/` 的当完整分支名，目录名用把 `/` 换成 `-` 的结果；不带 `/` 的当 `<name>`。写了只搬哪些文件的，第 1 步的清单、第 4 步的 stash、第 7 步的对照都只算这些路径，其余改动留在原处。写了别的要求，照着做。

## 1. 摸清现状

```bash
git status --long
git status --short --untracked-files=all
git rev-parse HEAD
git worktree list --porcelain
```

- 有 merge、rebase、cherry-pick、revert、am 或 bisect 正在进行（`git status --long` 会提示，短格式不显示）：告诉用户，停下。stash 只带走改动，进行中的状态会留在原 checkout 里。
- `git status --short` 没有输出：没有要搬的改动，告诉用户，停下，不建 worktree。有输出就原样记下，记作「搬前清单」，第 7 步对照用。
- `git rev-parse HEAD` 的结果记作 `<base-sha>`。
- `git worktree list --porcelain` 第一项 `worktree <路径>` 是主 checkout，记作 `<main>`。当前会话已经在某个 worktree 里也一样：新 worktree 都放在主 checkout 下。
- `git rev-parse --abbrev-ref @{u}` 有输出（当前分支有 upstream）时记作 `<upstream>`，再用 `git rev-list --count <upstream>..HEAD` 记下原分支领先几个提交，第 8 步汇报用；没有 upstream（报错）就跳过。

## 2. 定名字，建 worktree

参数没给名字时，看 `git diff --stat`、`git diff --cached --stat` 和未跟踪文件，按改动的内容起一个简短的英文 kebab-case 名字（比如 `fix-login-redirect`），记作 `<name>`。

- 分支 `<branch>`：参数给了完整分支名就用它，否则是 `claude/<name>`（和桌面应用建的 worktree 一样带 `claude` 前缀，之后 `/devflow:prune-claude` 能清理）
- 路径 `<path>`：`<main>/.claude/worktrees/<name>`

先确认 `.claude/worktrees/` 被 git 忽略：

```bash
git check-ignore -q .claude/worktrees/
```

退出码不是 0（没被忽略）时，把 `.claude/worktrees/` 这一行追加到 `$(git rev-parse --git-common-dir)/info/exclude` 末尾，不改 `.gitignore`。不加的话，主 checkout 的 `git status` 会一直显示这个目录，原 checkout 就不算干净。

然后建 worktree：

```bash
git worktree add -b <branch> "<path>" <base-sha>
```

只能用这个形式，不加 `--force`，不把 `-b` 换成 `-B`（`-B` 会把同名的已有分支重置掉）。被拒（分支已存在、目录已存在等）就换个名字（比如加 `-2`）再试一次，还被拒就把报错告诉用户，停下。到这里原 checkout 还没动过。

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

stash 失败：把报错告诉用户，停下，改动还在原处；告诉用户第 2 步建的空 worktree 还在，不要了可以 `git worktree remove "<path>"`、`git branch -d <branch>`。

## 5. 切换会话

用 EnterWorktree 工具，`path` 填 `<path>`，把当前会话切进新 worktree（只以名字列在延迟工具里时先用 ToolSearch 加载）。之后的命令都在新 worktree 里跑。

没有这个工具，或者调用被拒、报错：不切换，第 6、7 步的 git 命令改成 `git -C "<path>" …`，第 8 步汇报时请用户到 `<path>` 开新会话接着做（命令行里是 `cd "<path>" && claude`）。

## 6. 恢复改动

```bash
git stash apply --index <stash-sha>
```

新 worktree 和原 checkout 在同一个提交上，正常不会冲突。失败了：不要 drop，把报错告诉用户，说明改动都还在 `<stash-sha>` 里，原 checkout 里 `git stash apply --index <stash-sha>` 就能放回原处，然后停下。

## 7. 核对，清掉 stash

```bash
git status --short --untracked-files=all
```

和第 1 步的「搬前清单」逐行对照，文件和状态列（哪些在暂存区、哪些没暂存）都要一样；`.worktreeinclude` 复制过来的被忽略文件不会出现在这里。

- 对得上：用 `git stash list --format='%gd %H'` 找到 `<stash-sha>` 现在的 `stash@{n}`，再 `git stash drop stash@{n}`。找不到这个 SHA（别的会话动过 stash 栈）就跳过，不要按位置猜。查到位置和 drop 之间别的会话恰好动了栈会删错，罕见，有意接受：`git stash drop` 会打印删掉的 SHA，和 `<stash-sha>` 不一样就用 `git stash store <那个 SHA>` 放回去。`git stash drop` 没放进免确认列表，执行时会弹权限确认，这是有意的。
- 对不上：不 drop，在汇报里列出差异，告诉用户完整的改动还在 `<stash-sha>` 里，可以在新 worktree 里对照 `git stash show --include-untracked -p <stash-sha>` 补齐。

## 8. 汇报

用几句话告诉用户：

- 新 worktree 的路径和分支、从哪个提交建的（`<base-sha>` 的短 SHA）、搬了几个文件，原 checkout 现在是干净的（参数限定了文件的，说明其余改动还留在原处）
- 会话已经切到新 worktree；没切成的，请用户去 `<path>` 开新会话
- 第 3 步复制了哪些被忽略的文件。其余被忽略的文件（依赖目录、构建产物、没列进 `.worktreeinclude` 的 `.env` 等）没带过去，需要的话在新 worktree 里重新安装或自己复制
- 第 1 步记下原分支领先 `<upstream>` 的提交数不为 0 时，说明：这些提交新分支也带着，原分支没动；想让原分支回到 upstream，可以在原 checkout 里 `git reset --keep <upstream>`（填成实际值）。只给命令，不替用户执行。
