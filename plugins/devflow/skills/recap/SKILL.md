---
name: recap
description: 回想当前项目是干什么的、最近做了什么、还有什么没收尾、已经在规划什么，并给出下一步建议；只读，不改任何东西
argument-hint: "[可选：回看多久（如 7 天、上周以来），或只关心的方向]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git branch --show-current)
  - Bash(git log:*)
  - Bash(git diff:*)
  - Bash(git show:*)
  - Bash(git rev-parse:*)
  - Bash(git rev-list:*)
  - Bash(git for-each-ref:*)
  - Bash(git worktree list:*)
  - Bash(git stash list:*)
  - Bash(git remote -v)
  - Bash(git config --get:*)
  - Bash(git ls-files:*)
  - Bash(git fetch:*)
  - Bash(gh repo view:*)
  - Bash(gh pr list:*)
  - Bash(gh pr view:*)
  - Bash(gh issue list:*)
  - Bash(gh issue view:*)
  - Bash(gh release list:*)
  - Bash(ls:*)
  - Bash(jq:*)
  - Read(~/.claude/projects/**)
---

# 回想项目近况

用户隔了一段时间回到这个项目，忘了它是干什么的、最近做了什么、手上有什么没收尾、接下来要做什么。从 git、GitHub 和当前客户端的会话记录里收集线索，汇总成一屏能看完的回顾。

调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）。

## 0. 原则

- **全程只读**：不 checkout、不 stash、不 pull、不改文件、分支和 PR。汇报完就停，用户没开口前不要自己开始做下一步。
- **更新远程状态**：先 `git remote -v` 确定远程（优先 `origin`，记作 `<remote>`），再跑 `git fetch --quiet <remote>`。只能用这个形式：它只更新远程跟踪分支，不要加 `--prune`、refspec 或 `--force`。失败（离线、没权限）就用本地数据，汇报里注明「远程状态未更新」。没有任何远程时不 fetch、跳过 GitHub 来源，第 3 步的 base 分支用本地的 `main` 或 `master`。
- **时间范围**：参数里给了就照它算；没给默认最近 14 天，这段时间所有分支加起来的提交少于 10 个就改看最近 30 个提交（这时 `<起点>` 取第 30 个提交的日期：`git log --branches --remotes --format=%cd --date=short -n 30` 的最后一行）。下文的 `<起点>` 指范围开头的日期（`YYYY-MM-DD`），汇报里写明实际看的范围。传给 git 的 `--since`、`--before` 要写成 `"<起点> 00:00"`：只给日期时 git 会补上当前时刻，起点当天早于这个时刻的提交会被漏掉。参数里给了关心的方向（某个模块、某个功能），各步都只挑和它相关的。
- **来源不可用就跳过**：不是 git 仓库、没装 gh、gh 没登录、不是 GitHub 仓库、缺少会话工具，都跳过对应来源，在汇报末尾一句话注明少了哪些。
- **看仓库根**：当前目录是子目录时，用 `git rev-parse --show-toplevel` 找到仓库根，下文都以它为准；在 worktree 里时，`git rev-parse --path-format=absolute --git-common-dir` 的上一级是主 checkout。
- 命令输出很长时先看概要（`--stat`、`--oneline`、`--limit`），不要一次读进整份 diff 或整份会话记录。

## 1. 项目是干什么的

- 读 README 开头、仓库根的 AGENTS.md、CLAUDE.md（`.claude/rules/` 只看文件名）。
- 清单文件的 name、description：`package.json`、`pyproject.toml`、`Cargo.toml`、`go.mod` 等，有哪个看哪个。
- `gh repo view --json description,homepageUrl`
- monorepo（有 `pnpm-workspace.yaml`、`apps/`、`packages/` 之类）：简列各 app / 包各是什么，每个一句。

写成两三句：做什么、给谁用、主要技术栈。

## 2. 最近做了什么

```bash
git log --branches --remotes --since="<起点> 00:00" --date=short --format='%h %cd %an%d %s'
gh pr list --state merged --search "merged:>=<起点>" --limit 50 --json number,title,mergedAt,headRefName,url
gh issue list --state closed --search "closed:>=<起点>" --limit 30 --json number,title,closedAt,url
git for-each-ref --sort=-creatordate --count=5 --format='%(refname:short) %(creatordate:short)' refs/tags
gh release list --limit 5
```

- 按主题归并：一个 PR 和它的后续修复提交算一件事，一组相关的 PR 也可以合成一条。不要逐条贴提交。
- 有分量的 PR，需要时用 `gh pr view <号> --json title,body` 看描述确认它做了什么，不要只凭标题猜。
- 多人协作的仓库，用户自己（`git config --get user.name`）做的放前面，别人的挑重要的一句带过。

## 3. 还没收尾的

```bash
git status --short --branch
git stash list --date=relative
git rev-parse --abbrev-ref <remote>/HEAD
git for-each-ref --no-merged=<remote>/<base> --sort=-committerdate --format='%(refname:short) %(committerdate:short) %(upstream:short) %(upstream:track) %(subject)' refs/heads
git worktree list --porcelain
gh pr list --state open --limit 30 --json number,title,url,author,isDraft,headRefName,updatedAt,reviewDecision,mergeable,statusCheckRollup
```

- `git rev-parse --abbrev-ref <remote>/HEAD` 给出 base 分支（`<remote>/<base>`）；报错就用 `gh repo view --json defaultBranchRef`。
- **未提交改动**：说清楚改了哪些文件、大概在做什么（需要时 `git diff --stat`、`git diff <文件>` 看一眼）。
- **未合并的本地分支**：`--no-merged` 会把 squash 合并、rebase 合并过的也列出来，要排除掉：`%(upstream:track)` 为 `[gone]` 的（远程分支合并后已删）不算；再用 `gh pr list --state merged --limit 200 --json headRefName` 拿已合并 PR 的分支名（不限日期，范围之前合并的也要排除），名字对上的也不算；最后一次提交在时间范围外、又没有 open PR 的，归成一句「还有 N 个久没动的分支」，不逐个列。
- **worktree**：多于一个时，用一条命令看各自有没有未提交改动（这条会弹权限确认，属正常）：

  ```bash
  for p in <各 worktree 路径>; do echo "== $p"; git -C "$p" status --short --branch; done
  ```

- **open PR**：写出 draft、review 状态（`reviewDecision`）、CI（`statusCheckRollup` 里有没有失败的）、有没有冲突（`mergeable` 为 `CONFLICTING`）。别人请你 review 的（`gh pr list --search "review-requested:@me"`）单独标出来。

## 4. 已在规划的

- `gh issue list --state open --limit 50 --json number,title,labels,assignees,milestone,updatedAt,url`：指派给用户的、带 milestone 的、最近更新的放前面。
- 规划文档：用 Glob 或 `rg --files` 在仓库里找 `**/TODO*`、`**/ROADMAP*`、`**/BACKLOG*`、`docs/**/plan*`（排除 `node_modules` 之类的依赖目录），CHANGELOG 只看 Unreleased 段。
- 最近新加的 TODO / FIXME：只看这段时间新增的行，不要 grep 整份文件（最近改过的文件里的旧 TODO 不算新加的）：

  ```bash
  git diff -U0 --diff-filter=d <起点提交>..HEAD | grep -E '^(\+\+\+ |\+.*(TODO|FIXME|XXX))'
  ```

  `<起点提交>` 用 `git rev-list -1 --before="<起点> 00:00" HEAD`；没有输出说明仓库比范围还新，就用 Grep 或 `rg` 在整个仓库里找 `TODO|FIXME|XXX`。只挑看得出是待办的。

## 5. 项目会话

会话里常常记着没落到提交里的打算（「这个之后再做」「先开 PR，下一步改 X」）。

只查当前客户端的会话，两步都做不了就注明缺少这项来源。

### 会话列表

用当前客户端的会话工具列出会话，已归档的也要，挑工作目录在仓库根或第 3 步列出的 worktree 里（含子目录）、最近活动在时间范围内的，排除当前这次回顾：

- Claude Code（桌面应用）：`mcp__ccd_session_mgmt__list_sessions`（没加载的先用 ToolSearch 按名字加载），`include_archived: true`、`limit` 给大一点（比如 100），看 `title`、`state`、`branch`、`prNumber`，目录和时间看 `cwd`、`lastActivityAt`。命令行里没有这个工具，直接看下面的会话内容。
- Codex：`list_threads` 用 history 模式分页查当前主机的会话，未归档和已归档分开查，看标题和状态。

按状态用：

- 在等用户回复或批准的（Claude Code 里 `state` 为 `needs_input`）：放进「建议下一步」的最前面。
- 未归档、做完了用户还没看的（Claude Code 里 `state` 为 `unread`）：归到「还没收尾」。
- 已归档的：通常是做完的事，用来补全第 2 步。

### 会话内容

没有会话列表，或者标题和状态看不出会话说了什么时，只看用户输入和最近几条消息，不取工具输出，不整份读。

Codex：用 `read_thread` 读相关会话最近几条消息。

Claude Code：读本地的会话记录。它把会话存在 `~/.claude/projects/<编码后的路径>/*.jsonl`，编码规则是把绝对路径里所有非字母数字的字符（`/`、`.`、`_`、空格、中文等）都换成 `-`；`.claude/worktrees/<名字>` 下的 worktree 会话，目录名是主 checkout 编码后再接 `--claude-worktrees-<名字>`，所以用主 checkout 编码后的名字（记作 `<编码名>`）加 `*` 一起找，再用 grep 只留目录名正好是 `<编码名>`、或以 `<编码名>--claude-worktrees-` 开头的（其他同前缀的目录，如 `…-cc-plugins-old`，是别的项目），最后才截前 20 个：

```bash
ls -lt ~/.claude/projects/<编码名>*/*.jsonl | grep -E '/<编码名>(--claude-worktrees-[^/]*)?/' | head -20
```

- 第 3 步 `git worktree list` 里不在 `.claude/worktrees/` 下的 worktree（比如 `git worktree add ../<名字>` 建的），会话目录是它自己路径编码后的名字，按同样规则编码后用 `ls -lt ~/.claude/projects/<它的编码名>/*.jsonl` 一起找。
- 当前会话的记录 `${CLAUDE_SESSION_ID}.jsonl` 也在里面，去掉，它只是这次回顾本身。
- 一个都匹配不上（路径很长时目录名会被截断加哈希），就 `ls ~/.claude/projects` 按项目名找对应目录。

挑修改时间在范围内的（最多 15 个），用一条 jq 只抽每个会话的标题、第一条和最后一条用户输入，不要整份读：

```bash
jq -nRr 'def txt: (if type=="string" then . elif type=="array" then [.[]|select(.type=="text")|.text]|join("\n") else "" end) | gsub("<system-reminder>[\\s\\S]*?</system-reminder>";"") | gsub("^\\s+|\\s+$";""); reduce (inputs|fromjson?) as $l ({}; input_filename as $f | if $l.type=="custom-title" then .[$f].title=$l.customTitle elif ($l.type=="last-prompt" and $l.lastPrompt) then .[$f].lastp=$l.lastPrompt elif ($l.type=="user" and ($l.isSidechain|not) and ($l.isMeta|not)) then ($l.message.content|txt) as $t | if $t=="" then . else .[$f].first //= $t | .[$f].last=$t end else . end) | to_entries[] | "== \(.key)\ntitle: \(.value.title // "-")\nfirst: \((.value.first // "-")[0:300])\nlast: \((.value.lastp // .value.last // "-")[0:300])"' -- <上面挑出的 jsonl 绝对路径…>
```

- 用户输入前面可能夹着 `<system-reminder>` 块（桌面应用、由别的会话开启的会话都这样），上面已经去掉；工具结果和 skill 展开的内容（`isMeta`）不算用户输入。

- 文件名以 `-` 开头，路径要写绝对路径，并放在 `--` 后面。
- 按行读（`-R` + `fromjson?`）是因为别的会话正在写入时最后一行可能不完整，整份解析会让 jq 报错、所有会话都抽不出来。
- 这是内部格式，可能变。抽不出东西或 jq 报错就跳过这个来源，不要改成整份读。
- 某个会话看起来留了没做完的事、又需要细节时，再针对它用 jq 抽最后几条用户输入，仍然不要整份读。
- 同目录下有 `memory/MEMORY.md`（自动记忆）也读一下，里面可能记着项目状态。

## 6. 汇报

用中文，控制在一屏内，按下面五段写，标题照抄：

```markdown
## <项目名> 回顾（<实际看的范围>）

**这是什么**：两三句。

**最近做了**（新 → 旧）
- 12-03 做了什么（#25）

**还没收尾**
- 未提交改动、stash、未合并分支、worktree、open PR、等你回复的会话

**已在规划**
- open issue、规划文档、TODO、会话里说过之后要做的

**建议下一步**
1. 做什么 —— 依据：…
```

- 每条都带来源：PR 号或链接、分支名、文件路径、会话标题。没有依据的不写；从零散线索推出来的标「推测」。
- 某一段什么都没发现就写「没发现」，不要省掉这一段。
- 「建议下一步」1–3 条，优先级：有人在等你的（等你回复的会话、请你 review 的 PR、CI 挂了或有冲突的自己的 PR）> 做了一半的（未提交改动、未合并分支、draft PR）> 规划里排在前面的（指派给你的 issue、milestone 里的）。
- 不贴原始命令输出；用户想看哪条的细节再展开。
- 第 0 步里说要注明的（远程状态未更新、跳过了哪些来源），在末尾一句话带上。
