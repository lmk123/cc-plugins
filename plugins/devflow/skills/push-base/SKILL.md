---
name: push-base
description: 把当前改动（含未提交的）直接推到远程的 base 分支（默认是远程默认分支，通常是 main），不开 PR
argument-hint: "[可选：base 分支名（默认取远程默认分支）、提交说明等补充要求]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git branch --show-current)
  - Bash(git rev-parse:*)
  - Bash(git config --get:*)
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

用户在 `<base>` 上输入 `/devflow:push-base` 就是同意提交和推送，正常情况下这两步都不用再问。

调用参数：`$ARGUMENTS`（可能为空）。里面写了分支名就以它为 `<base>`；写了提交说明或别的要求，照着做。

## 1. 摸清现状

```bash
git status --long
git remote -v
```

- 有 merge、rebase、cherry-pick、revert、am 或 bisect 正在进行：告诉用户，停下。按含义判断，不要只认某几句：英文输出有 `You are currently …`、`You are in the middle of an am session`、`… currently in progress`（多提交的 cherry-pick/revert 进行到两个提交之间时）、`still merging`、`unmerged paths` 等，git 设成中文时是对应的中文提示。这里要用 `git status --long`：短格式不显示这些状态，冲突解决完、还没提交的 merge 会被当成普通改动提交掉；只写 `git status` 不够，用户配了 `status.short=true` 时它默认就是短格式。
- 用 `git branch --show-current` 拿到当前分支名。输出为空（detached HEAD）：告诉用户，直接停下，不用再往下定远程和 `<base>`。
- 定远程 `<remote>`：依次看 `git config --get branch.<当前分支>.pushRemote`、`git config --get remote.pushDefault`、`git config --get branch.<当前分支>.remote`，第一个是 `git remote -v` 里某个远程名的就用它（和 git 自己 `git push` 选远程的顺序一致，fork 工作流里 main 跟踪 upstream、推送配到 origin 时不会推错地方）；都不是的话，有 `origin` 就用它；没有 `origin` 但只有一个远程就用那个；有多个远程又没有 `origin`，问用户推到哪个。
- 定 `<base>`：参数里写了就用它；没写就跑 `git ls-remote --symref <remote> HEAD`，取输出第一行 `ref: refs/heads/<name>` 里的 `<name>`。取不到就问用户。
- **当前分支不等于 `<base>`**：告诉用户当前在哪个分支、`<base>` 是什么，直接停下。不切分支、不提交、不推送，也不给出其他做法让用户选。

然后先记下本地对远程 `<base>` 的旧记录，再取远程 `<base>` 的最新提交：

```bash
git rev-parse --verify --quiet refs/remotes/<remote>/<base>
git fetch --refmap= --write-fetch-head <remote> refs/heads/<base>
git rev-parse FETCH_HEAD
```

第一条的结果记作 `<old-tracking>`（没有这个 ref 时输出为空，记为空），第 3 步用它判断远程是否被强推改写过。fetch 带 `--refmap=`，只写 FETCH_HEAD、不动 `refs/remotes/<remote>/<base>`：不带的话跟踪分支会被顺带更新到远程最新，这次在推送前停下后再跑，`<old-tracking>` 就已经是改写后的值，查不出强推；推送成功时 git 会自己更新它。带 `--write-fetch-head` 是防用户配了 `fetch.writeFetchHEAD=false`：那样 FETCH_HEAD 不会写，读到的是上次 fetch 留下的旧值。源端写全 `refs/heads/`：只写分支名时，远程有同名 tag 会先匹配到 tag。`git rev-parse FETCH_HEAD` 的结果记作 `<remote-base>`，后面都用这个 sha。fetch 失败（远程没有这个分支、网络、凭据等）：把报错告诉用户，停下。

## 2. 提交未提交的改动

工作区干净就跳过这一步。

有改动时先看清改了什么：

```bash
git status --short --untracked-files=all
git diff
git diff --cached
```

`git config --get status.showUntrackedFiles` 是 `no` 或 `false` 时，用户有意不看未跟踪文件（常见于整个 home 目录做仓库的情况），上面改用 `--untracked-files=no`，未跟踪文件一律不提交，汇报时提一句；第 1 步的 `git status --long` 这时也不显示它们，只有未跟踪文件时就算干净。

改动很多时先看 `git diff --stat`，再挑有分量的文件细看。下面两种情况先问用户，得到答复再继续：

- 暂存区已经有内容，同时还有没暂存的改动或未跟踪文件：用户可能有意只提交一部分，问是只提交暂存区，还是全部提交。
- 未跟踪文件里有不像该提交的东西：密钥、凭据、`.env`、证书、大体积的构建产物或日志等。列出来问要不要提交，不提交的就不加，也不替用户改 `.gitignore`。

其余情况全部提交。用 `git add -- <文件>...` 明确列出要加的文件，不用 `git add -A` 或 `git add .`。含中文等非 ASCII 或特殊字符的路径，`git status --short` 会加上双引号、写成八进制转义（如 `"\344\270\255.md"`），原样照抄给 `git add` 会报 pathspec 不匹配：去掉双引号改写成 `$'\344\270\255.md'`（ANSI-C 引号，转义规则相同）；之后让用户跑 `git restore --staged` 时文件名也这样写。用 `git commit -m …` 新建提交，不加 `--amend`、`-a`：免确认列表里的 `git commit` 按前缀匹配，会连这些一起放行。提交信息按项目约定写：先看项目的 `CLAUDE.md` 等说明里对 commit message 的要求，没有就照 `git log --oneline -10` 里的语言和格式。提交被 hook 拦下：把报错告诉用户，停下，不加 `--no-verify` 绕过。

## 3. 确定要推的提交

```bash
git log --oneline <remote-base>..HEAD
```

没有输出：告诉用户本地 `<base>` 没有远程没有的提交，没有要推的，停下。

**先看远程 `<base>` 有没有被强推改写过**：`<old-tracking>` 不为空，并且 `git merge-base --is-ancestor <old-tracking> <remote-base>` 不成立，就是被改写过。这时用 `git log --oneline <remote-base>..<old-tracking>` 列出被远程删掉的提交，再对其中每个提交跑 `git merge-base --is-ancestor <sha> HEAD` 区分哪些还在本地，一起告诉用户：还在本地的，不管下面是快进还是 rebase，推上去都会把它们加回远程。问继续还是停下，用户说继续再往下走。没被改写过（包括 `<old-tracking>` 为空）就直接往下。

再看能不能直接快进：`git merge-base --is-ancestor <remote-base> HEAD`。

- 成立：直接做第 4 步。
- 不成立（远程 `<base>` 有本地没有的提交）：先用 `git log --oneline HEAD..<remote-base>` 列出远程多出来的提交，再看要推的提交能不能放心 rebase：
  - 同时满足下面两条：直接 `git rebase --autostash <remote-base>`，不用问。
    - `git rev-list --count <remote-base>..HEAD --not --exclude=<remote>/<base> --exclude=<remote>/HEAD --remotes` 等于要推的提交总数（它们都还没推到任何远程分支上）。排除这两个 ref 是因为它们还停在 fetch 前的旧值：远程被强推改写过时，被删掉的提交还挂在上面，不排除就会被误算成「已推到别的远程分支」；没被改写过时它们指向的提交都已经是 `<remote-base>` 的祖先，排除了也不影响结果。
    - `git rev-list --merges <remote-base>..HEAD` 没有输出（没有 merge 提交）。
  - 否则：告诉用户哪一条不满足——rebase 会改写已经推到别的远程分支上的提交，或者会把 merge 提交拆平——问要 rebase（同样用 `git rebase --autostash <remote-base>`）还是停下。
  - rebase 停在冲突上：停下，告诉用户 rebase 停在哪个提交、哪些文件冲突，需要他自己解决；不要替他解决，也不要 `--abort`。
  - rebase 没开始就失败（比如未跟踪文件会被覆盖）：把报错原样告诉用户，停下。
  - 提示 autostash 恢复时有冲突（英文是 `Applying autostash resulted in conflicts`）：rebase 本身已经完成，照常往下。这时冲突标记已经写进工作区、相关文件处于未合并状态，没冲突的那些改动则被放进了暂存区，那条 autostash 也还留在 stash 列表里。这些改动原本都没暂存（暂存了的在第 2 步已经提交），之后不管是推送成功还是在哪一步停下，都要告诉用户：先手动去掉冲突文件里的冲突标记，再用 `git restore --staged <文件>...` 把冲突文件和被暂存的文件都退回未暂存状态（对未合并的文件也有效），不要用 `git add` 标记解决，那样这些改动会留在暂存区，下次提交会被一起带上；然后从 `git stash list` 里找到这次的 autostash 条目用 `git stash drop` 删掉；不要 `git stash pop`，那会把同一份改动再套用一次。第 4 步推送被拒、回到这里又需要 rebase 时，工作区还有未合并的文件，`git rebase --autostash` 建不了 stash，不要去跑，直接停下，说明是因为上一次 autostash 留下的冲突还没解决。
  - rebase 完成后重跑 `git log --oneline <remote-base>..HEAD`：没有输出说明本地提交的内容远程都已经有了，rebase 时全被跳过，告诉用户没有要推的，停下。

带 `--autostash` 是因为第 2 步用户可能只提交了暂存区，工作区还留着改动，这时不带它 `git rebase` 会直接拒绝。`git rebase` 没放进免确认列表，执行时会弹权限确认，这是有意的。

## 4. 推送

```bash
git push <remote> HEAD:refs/heads/<base>
```

推送只能是这个形式：不加 `-u`，不加 `--force`、`--force-with-lease` 或 `+` 前缀。`git push` 也没放进免确认列表：要推的分支因项目而异，写不成精确匹配的规则，按前缀放行又会连强推一起放过，所以推送时会弹权限确认。

**推送被拒时**先看报错属于哪一类，不要换成强推：

- **non-fast-forward**（`! [rejected] … (non-fast-forward)` 或 `(fetch first)`，git 设成中文时是对应的中文提示）：第 1 步 fetch 之后远程又有了新提交。重新跑第 1 步末尾的 `git fetch` 和 `git rev-parse FETCH_HEAD` 更新 `<remote-base>`（`<old-tracking>` 不重取，沿用第一次记下的值），回到第 3 步再来一次（强推改写那一问用户已经答过继续的，不再问）。第二次还被拒：把报错告诉用户，停下。
- **受保护分支**（`GH006`、`protected branch hook declined`、要求 PR、要求状态检查等）：告诉用户 `<base>` 不允许直接推送，需要改走 PR，停下。
- **没有权限**（`Permission … denied`、`403` 等）、网络、凭据等其他报错：原样告诉用户，停下。

## 5. 汇报

用两三句话告诉用户：提交了哪些改动（有提交的话，给出提交信息）、有没有 rebase 到远程的新提交上、推了几个提交到 `<remote>/<base>`（推送输出里 `<old>..<new>` 的短 sha）。

第 2 步建了提交、之后在第 3、4 步停下的，停下时除了说明原因，还要告诉用户这个提交已经留在本地 `<base>` 上、没有推送。停在 rebase 冲突上的例外：这时 HEAD 是 detached 状态，这个提交在进行中的 rebase 里，要说明解决冲突并 `git rebase --continue` 完成后它才会回到 `<base>` 上。
