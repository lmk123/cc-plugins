---
name: push-base
description: 把当前改动（含未提交的）直接推到远程的 base 分支（默认是远程默认分支，通常是 main），不开 PR
argument-hint: "[可选：base 分支名（默认取远程默认分支）、提交说明等补充要求]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git branch --show-current)
  - Bash(git rev-parse:*)
  - Bash(git remote -v)
  - Bash(git log:*)
  - Bash(git diff:*)
  - Bash(git rev-list:*)
  - Bash(git merge-base:*)
  - Bash(git ls-remote:*)
  - Bash(git fetch:*)
  - Bash(git add:*)
  - Bash(git commit:*)
---

# 直接推到 base 分支

不开 PR，把当前改动提交并推到远程的 base 分支。base 分支一般是 `main`，也可能是 `dev` 之类，下文的 `<base>` 都指实际用的分支名。

用户在 `<base>` 上主动调用本技能就是同意提交和推送，正常情况下这两步都不用再问。

调用参数可以为空。Claude Code 取 `$ARGUMENTS`，Codex 取用户本次调用 `$devflow:push-base` 时附带的文字。里面写了分支名就以它为 `<base>`；写了提交说明或别的要求，照着做。

## 1. 摸清现状

```bash
git status --long
git branch --show-current
git remote -v
```

- 有 merge、rebase、cherry-pick、revert、am 或 bisect 正在进行（`git status --long` 会提示，短格式不显示）：告诉用户，停下。
- `git branch --show-current` 输出为空（detached HEAD）：告诉用户，停下。
- 远程 `<remote>` 用 `origin`；没有 `origin` 就问用户推到哪个。
- 定 `<base>`：参数里写了就用它；没写就跑 `git ls-remote --symref <remote> HEAD`，取输出第一行 `ref: refs/heads/<name>` 里的 `<name>`。取不到就问用户。
- **当前分支不等于 `<base>`**：告诉用户当前在哪个分支、`<base>` 是什么，直接停下。不切分支、不提交、不推送，也不给出其他做法让用户选。

然后取远程 `<base>` 的最新提交：

```bash
git fetch <remote> refs/heads/<base>
git rev-parse FETCH_HEAD
```

`git rev-parse FETCH_HEAD` 的结果记作 `<remote-base>`，后面都用这个 sha。fetch 失败（远程没有这个分支、网络、凭据等）：把报错告诉用户，停下。

## 2. 提交未提交的改动

工作区干净就跳过这一步。

有改动时先看清改了什么：

```bash
git status --short --untracked-files=all
git diff
git diff --cached
```

改动很多时先看 `git diff --stat`，再挑有分量的文件细看。下面两种情况先问用户，得到答复再继续：

- 暂存区已经有内容，同时还有没暂存的改动或未跟踪文件：用户可能有意只提交一部分，问是只提交暂存区，还是全部提交。
- 未跟踪文件里有不像该提交的东西：密钥、凭据、`.env`、证书、大体积的构建产物或日志等。列出来问要不要提交，不提交的就不加，也不替用户改 `.gitignore`。

其余情况全部提交。用 `git add -- <文件>...` 明确列出要加的文件，不用 `git add -A` 或 `git add .`；`git status --short` 把含中文的路径写成带双引号的八进制转义时，改写成 `$'…'` 再交给 `git add`。用 `git commit -m …` 新建提交，不加 `--amend`、`-a`：免确认列表里的 `git commit` 按前缀匹配，会连这些一起放行。提交信息按项目约定写：先看项目的 `AGENTS.md`、`CLAUDE.md` 等说明里对 commit message 的要求，没有就照 `git log --oneline -10` 里的语言和格式。提交被 hook 拦下：把报错告诉用户，停下，不加 `--no-verify` 绕过。

## 3. 确定要推的提交

```bash
git log --oneline <remote-base>..HEAD
```

没有输出：告诉用户本地 `<base>` 没有远程没有的提交，没有要推的，停下。

再看能不能直接快进：`git merge-base --is-ancestor <remote-base> HEAD`。

- 成立：直接做第 4 步。
- 不成立（远程 `<base>` 有本地没有的提交）：先用 `git log --oneline HEAD..<remote-base>` 列出远程多出来的提交，再：
  - `git rev-list --merges <remote-base>..HEAD` 没有输出（要推的提交里没有 merge 提交）：直接 `git rebase --autostash <remote-base>`，不用问。
  - 有 merge 提交：rebase 会把它们拆平，问用户要 rebase（同样用 `git rebase --autostash <remote-base>`）还是停下。
  - rebase 停在冲突上：停下，告诉用户 rebase 停在哪个提交、哪些文件冲突，要用户自己解决；不要替用户解决，也不要 `--abort`。
  - rebase 没开始就失败（比如未跟踪文件会被覆盖）：把报错原样告诉用户，停下。
  - 提示 autostash 恢复时有冲突（`Applying autostash resulted in conflicts`）：rebase 本身已经完成，照常往下，汇报时告诉用户怎么收拾：先去掉冲突文件里的冲突标记，再用 `git restore --staged <文件>...` 把它们退回未暂存状态（不要 `git add`），最后从 `git stash list` 里找到这次的 autostash 条目 `git stash drop` 掉（不要 `pop`）。
  - rebase 完成后重跑 `git log --oneline <remote-base>..HEAD`：没有输出说明本地提交的内容远程都已经有了，告诉用户没有要推的，停下。

带 `--autostash` 是因为第 2 步用户可能只提交了暂存区，工作区还留着改动，这时不带它 `git rebase` 会直接拒绝。`git rebase` 没放进免确认列表，执行时会弹权限确认，这是有意的。

## 4. 推送

```bash
git push <remote> HEAD:refs/heads/<base>
```

推送只能是这个形式：不加 `-u`，不加 `--force`、`--force-with-lease` 或 `+` 前缀。`git push` 也没放进免确认列表，推送时会弹权限确认。

被拒时不要换成强推：

- **non-fast-forward**（`(non-fast-forward)` 或 `(fetch first)`）：第 1 步 fetch 之后远程又有了新提交。重跑第 1 步末尾的 `git fetch` 和 `git rev-parse FETCH_HEAD` 更新 `<remote-base>`，回到第 3 步再来一次。第二次还被拒：把报错告诉用户，停下。
- 其他报错（受保护分支要求走 PR、没有权限、网络等）：原样告诉用户，停下。

## 5. 汇报

用两三句话告诉用户：提交了哪些改动（有提交的话，给出提交信息）、有没有 rebase 到远程的新提交上、推了几个提交到 `<remote>/<base>`（推送输出里 `<old>..<new>` 的短 sha）。

第 2 步建了提交、之后在第 3、4 步停下的，还要告诉用户这个提交已经留在本地 `<base>` 上、没有推送；停在 rebase 冲突上的，说明解决冲突并 `git rebase --continue` 后它才会回到 `<base>` 上。
