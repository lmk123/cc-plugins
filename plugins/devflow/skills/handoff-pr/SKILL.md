---
name: handoff-pr
description: 把这次聊天里做的改动交给新会话 review：没提交的先提交，没有 PR 先开 PR，再开一个顶层的新会话，用 pr-review-loop 对这个 PR 一轮一轮 review、修复，收敛后自动合并清理
argument-hint: "[可选：PR 编号或链接、不要合并等补充要求]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git branch --show-current)
  - Bash(git rev-parse:*)
  - Bash(git remote -v)
  - Bash(git log:*)
  - Bash(git diff:*)
  - Bash(git fetch:*)
  - Bash(git add:*)
  - Bash(git commit:*)
  - Bash(gh pr view:*)
  - Bash(gh pr list:*)
  - Bash(gh repo view:*)
---

# 把改动交给新会话跑 pr-review-loop

用在任务是聊天过程中做的、没有用 `pr-review-loop` 启动的时候。当前会话只负责把 PR 准备好、开新会话，不 review，也不等新会话做完。

用户主动调用本技能就是同意：提交和推送这次任务的改动、开 PR、关掉这个 PR 的 Auto-fix 和自动合并、开新会话，以及新会话照 `pr-review-loop` 的流程在收敛后合并 PR、删远程分支。这些都不用再问，下文写明要问的除外。

调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）。里面有 PR 编号或链接的，就是要交接的 PR；其余的是补充要求，照着做，其中对后续流程的限制（比如不要合并）在第 5 步传给新会话。

## 1. 找 PR

```bash
git status --long
git branch --show-current
git remote -v
```

有 merge、rebase、cherry-pick、revert、am 或 bisect 正在进行（`git status --long` 会提示）：告诉用户，停下。

按顺序找，取第一个找到的：

1. 参数里指定的 PR
2. 这次对话里开的，或者一直在改的 PR
3. 当前分支的 open PR：`gh pr list --head <当前分支> --state open --json number,url`。当前就在 base 分支上（怎么定见第 2 步）或 detached HEAD 时跳过这条：`--head` 只按分支名匹配，会把别人 fork 的 `main` 发来的、或者 `main` 发往 `production` 的 PR 当成这次的，接着把改动直接推到 `main`；分支名为空时会列出全部 open PR

同一条里有几个、看不出用户指哪个的，问用户。找到后取它的信息，完整链接记作 `<pr-url>`，之后的 `gh pr` 命令都用它指定 PR：

```bash
gh pr view <PR> --json number,url,state,title,body,headRefName,baseRefName,autoMergeRequest
```

参数里指定的 PR 不是 `OPEN`：告诉用户，停下。对话里的 PR 已经合并或关闭：不算找到，接着往下找。

都没找到就是还没有 PR，第 2、3 步会开一个。远程 `<remote>` 取 URL 指向 PR 所在仓库（还没有 PR 时是要开 PR 的仓库）的那个，通常是 `origin`。

## 2. 提交改动

**已有 PR，但当前检出的不是它的分支**（分支名不等于 `headRefName`，这次对话也不是在这里往它推送的）：不提交、不推送，直接到第 4 步。工作区有没提交的改动，在第 6 步汇报里说明它们不在 PR 里。

**还没有 PR**：先定 base，记作 `<base>`，按项目约定选，没约定用仓库的默认分支（`gh repo view --json defaultBranchRef`）。工作区没有改动，`git fetch <remote> refs/heads/<base>` 后 `git log --oneline FETCH_HEAD..HEAD` 也没有输出，说明没有要交接的改动：告诉用户，停下，不建分支。

当前就在 `<base>` 上，或者 `git branch --show-current` 没有输出（detached HEAD），先从当前提交新建分支再提交：`git switch -c <前缀><名字>`，名字按改动起，用简短的英文 kebab-case；`<前缀>` 在 Claude Code 里是 `claude/`，在 Codex 里是 `codex/`，项目另有约定的照项目的。在别的分支上就沿用它。

然后看没提交的改动：

```bash
git status --short --untracked-files=all
git diff HEAD
```

- 只提交属于这次任务的：对照这次对话改过哪些文件、为什么改。对话里没做过改动的（用户自己改好了才来调用），全部都算。
- 和任务不相干的留在原处，不 stash、不还原，第 6 步列给用户。
- 分不清属不属于的，或者像密钥、凭据、`.env`、大体积构建产物的未跟踪文件，列出来问用户。

项目有测试或校验命令、这些改动之后还没跑过的，先跑一遍，不通过就告诉用户，停下。用 `git add -- <文件>...` 明确列出文件，不用 `git add -A`、`git add .`；再 `git commit -m … -- <文件>...`（带上文件，暂存区里原有的不相干内容才不会一起提交），不加 `--amend`、`-a`、`--no-verify`，提交信息按项目约定写。

## 3. 推送，没有 PR 就开

先看会新进 PR 的提交（已有 PR 时 `<分支>` 是 `headRefName`，还没有时是 `<base>`）：

```bash
git fetch <remote> refs/heads/<分支>
git log --oneline FETCH_HEAD..HEAD
```

里面有不属于这次任务的提交（比如本地 base 上攒着没推的、从别的功能分支切出来带上的），列给用户，问要不要一起进这个 PR，得到答复再往下。这一步不能省：新会话收敛后会自动合并，夹带的提交会跟着进 base。

**已有 PR**：没有新提交就跳过推送。有就：

```bash
git push <remote> HEAD:refs/heads/<headRefName>
```

推送后对照整个 PR 现在的改动（`git fetch <remote> refs/heads/<baseRefName>` 后 `git diff FETCH_HEAD...HEAD`）核对标题和描述，有过时的就用 `gh pr edit <pr-url> [--title …] --body-file -` 在原处改写，不在末尾追加「更新」之类的段落，仍然准确的部分原样保留。

**还没有 PR**：没有任何提交（工作区的改动都不属于这次任务）就告诉用户，停下。有就推送、开 PR：

```bash
git push -u <remote> HEAD:refs/heads/<当前分支>
gh pr create --repo <owner>/<repo> --base <base> --head <当前分支> --title "<标题>" --body-file - <<'PR_BODY_EOF'
<描述>
PR_BODY_EOF
```

标题和描述按仓库已有 PR 的风格写，对应最终的改动。新会话和它开的 review 会话主要靠描述理解这个 PR，所以为什么做、有意这样做的取舍要写进去。开好后把链接记作 `<pr-url>`，`<base>` 就是 `baseRefName`。

推送只能用上面两种形式，不加 `--force`、`--force-with-lease` 或 `+` 前缀。被拒就把报错告诉用户，停下，不 pull、不强推。

## 4. 关掉 Auto-fix 和自动合并

不关的话，Auto-fix 会和新会话抢着改 PR 分支，自动合并会在没 review 完时就把 PR 合并。

- GitHub 上的自动合并，两端一样：`gh pr view <pr-url> --json autoMergeRequest` 不是 `null`，就 `gh pr merge <pr-url> --disable-auto`。
- 仅 Claude Code：用 `mcp__ccd_pr__get_status`（带上 PR 的 `url`）查当前会话。`auto_fix` 开着就用 `mcp__ccd_pr__set_monitor`（`auto_fix: false`，带上 `url`）关掉，`auto_merge` 开着就用 `mcp__ccd_pr__set_auto_merge`（`enabled: false`，带上 `url`）关掉。查不到这个 PR，说明它没绑定在当前会话，不用管。

没关掉的告诉用户，请用户关好后说一声，再做第 5 步。

## 5. 开新会话，提到顶层

新会话看不到这次聊天，要用的都写进去，占位符填成实际值：

- 标题：`PR #<number> review：<概括>`，60 字以内
- prompt：用户在另一个会话里调用了 `/devflow:handoff-pr`，要求对 `<pr-url>` 走完 `pr-review-loop` 的整个流程，包括收敛后自动合并清理。读 `${CLAUDE_PLUGIN_ROOT}/skills/pr-review-loop/SKILL.md`（变量没被替换成实际路径时，用本 `SKILL.md` 所在目录向上两级的绝对路径代替），从头到尾读全，一次读不全就分段读完，再照它走完整流程，调用参数只有 `<pr-url>`。这个 skill 只能由用户手动调用，所以直接读文件，不用 Skill 工具或 `$devflow:pr-review-loop`。（写的时候，调用参数里不要加别的字，新会话会当成新任务。）
- 背景（至少 80 个字符，太短会被拒绝）：
  - 这个 PR 做什么、为什么做
  - 聊天里定过的决定和约束、否掉的方案和理由，写具体内容，不要只写聊过什么话题；没有就写「无」。review 时不要推翻这些决定
  - 已经验证过什么、没验证什么
  - 传递清单（`pr-review-loop` 用的格式），两项，空的写「无」。用户的限制：用户说过的不合并、不删分支、不另开会话修旧问题之类，包括这次参数里写的，照录原话，优先于「收敛后自动合并清理」。在修的旧问题：已经有独立会话在修的，每条一句话，附会话标题

**Claude Code**：工具没加载的先用 ToolSearch 按名字加载。依次做两步：

1. `mcp__ccd_session__start_session`：`initiation: "user_asked"`、`context: "fresh"`、`use_worktree: true`、`source_branch: "<baseRefName>"`（本地没有这个分支就不填），`title`、`prompt`、`background` 用上面的内容。`permission_mode`、`wake_when_done` 不填。
2. 拿到会话 id 后马上用 `mcp__ccd_session_mgmt__detach_session` 把它提到顶层。失败了不用重开，在汇报里提醒用户：新会话做完之前不要归档当前会话，否则会把它一起归档。

**Codex**：用 `create_thread` 新建会话，参数按工具说明填，背景接在 prompt 后面。它建出来就是独立的，不用提到顶层。

没有这些工具（比如在终端里运行），或者开会话被拒绝：不重试，不改用 `own_initiative` 卡片（用户点卡片启动的会话提不到顶层），也不在当前会话里跑 review。告诉用户原因，给出新开会话后可以直接用的命令 `/devflow:pr-review-loop <pr-url>`（Codex 是 `$devflow:pr-review-loop <pr-url>`）。背景里有定过的决定或用户的限制的，一并列出来，请用户在那个会话里先发这些，再发命令。

## 6. 切回 base，汇报

新会话开成后，当前会话在主 checkout 里的，切回 base 分支：新会话在自己的目录里干活，合并后不会来切这里。下面几条都成立才 `git switch --no-overwrite-ignore <baseRefName>`：

- `git rev-parse --path-format=absolute --git-dir --git-common-dir` 输出的两行相同（在主 checkout 里，不是 linked worktree）
- 当前分支就是 `<headRefName>`
- 本地有 `refs/heads/<baseRefName>`
- `git status --porcelain --untracked-files=no` 没有输出

git 拒绝切换就跳过，不加 `--force`，不 stash。

最后用几句话汇报：

- PR 链接，是新开的还是原来就有的，这次提交、推送了什么
- 新会话的链接（Claude Code 用 `[标题](#<会话 id>)`），review 在那里进行，绑定 PR 等权限确认也要去那里点；收敛后会自动合并（用户说过不合并的照实写）
- 留在工作区没提交的改动，逐个列出
- 主 checkout 切回了 `<baseRefName>`（本地的 `<headRefName>` 还留着），或者没切的原因

提醒用户：之后要改这个 PR，去新会话里说。当前会话不再往这个 PR 的分支推送，免得和 review 抢着改。
