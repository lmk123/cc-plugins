---
name: pr-review-loop
description: 只在用户点名要走本流程，或当前会话是本流程为修旧问题、为接手已做完的任务开出的会话（prompt 里会写明要调用它）时使用，本流程的任务会话、review 会话不算；其他时候不要调用，任务做完后也不要提议用它，因为它会自动合并 PR、删远程分支。按计划完成任务（参数可以是 issue）并开 PR，或者直接拿已有的 PR，再一轮一轮 code review 并修复；任务已经在聊天里做完的，先把改动开成 PR，再交给顶层的新会话跑后面的流程；自己决定要不要换改法、开下一轮（最多五轮），收敛后自动合并 PR、清理分支和 worktree；review 发现值得修的旧问题，当场另开独立会话照同样的流程修；和 base 有冲突时自己解决；五轮还没收敛、CI 失败等情况才停下问你
argument-hint: "[任务描述 | issue / PR 编号或链接；任务已经在聊天里做完的可以不填，或写不要合并等补充要求]"
allowed-tools:
  - Bash(git status:*)
  - Bash(git log:*)
  - Bash(git show:*)
  - Bash(git diff:*)
  - Bash(git branch --show-current)
  - Bash(git fetch:*)
  - Bash(git rev-parse:*)
  - Bash(git merge-base --is-ancestor:*)
  - Bash(git worktree list:*)
  - Bash(git add:*)
  - Bash(git commit:*)
  - Bash(git ls-remote:*)
  - Bash(git remote -v)
  - Bash(gh pr view:*)
  - Bash(gh pr list:*)
  - Bash(gh pr checks:*)
  - Bash(gh issue view:*)
  - Bash(gh repo view:*)
  - mcp__ccd_session__start_session
---

# 完成任务 + 最多五轮 code review + 自动合并清理

调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）。助手自己调用时，当前会话是本流程为修旧问题、为接手已做完的任务开出的，参数就用 prompt 里写明的调用参数；用户点名要走本流程的，指的是已有的 issue 或 PR 就填它的编号或链接，后面带上用户说的补充要求（如「#42 不要合并」），不写别的字（会被第 0 步当成新任务），否则用用户的原话。先按第 0 步判断这件事归谁、做完没有，再判断参数是任务描述、issue 还是已有的 PR；那里问用户要做什么任务的，拿到的回答就当作参数。

本文件的绝对路径记作 `<skill-path>`：`${CLAUDE_PLUGIN_ROOT}/skills/pr-review-loop/SKILL.md`（变量没被替换成实际路径时，取你读本文件用的绝对路径）。第 0 步交接要用。

用户调用本技能、要求走这个流程，或者当前会话就是本流程为修旧问题开出的独立会话、任务做完后交接开出的会话（见第 0 步），都算授权（都不是、只是助手自己觉得合适就调用的，不算：停下，什么都不做，也不向用户提议跑它）：按计划做任务、开 PR（参数是已有的 PR 时没有这两项）、任务已经做完时提交推送这次的改动并开新会话接手、把 PR 绑定到当前会话、一轮一轮做 code review 并推送修复、把 base 合进 PR 分支解决冲突、需要时换改法（最多五轮 review），收敛后合并 PR 并清理，包括删 PR 的远程分支和本地分支；review 发现值得修的旧问题，当场另开独立会话，照同样的流程修。**这些都自己决定、直接执行，不再逐项问用户**；要等用户的只有任务的计划、第 4 步「停下找用户」列出的情况，以及各步里写明要告诉用户、问用户的地方。用户另外说过的限制优先。

**传递清单**：流程里开出的会话看不到用户的话，当前会话从头维护这份清单，有变化就更新，每次开 review 子会话、独立会话都在背景里带上整份。当前会话自己是修旧问题的独立会话，或者是交接开出的会话时，从背景里带来的那份开始。两项，空的写「无」：

- 用户的限制：用户说过的不合并、不删分支、不另开会话修旧问题之类，照录原话
- 在修的旧问题：已经有独立会话在修的，每条一句话，附会话标题

## 两端怎么分工

步骤、判断标准和总结两端一样，不同的是谁来做：

| | Claude Code | Codex |
| --- | --- | --- |
| 做任务、开 PR | 任务子会话 | 当前会话，在新建的 worktree 里 |
| 每轮 review | 新的 review 子会话 | 新的只读审查子代理 |
| 分级、修复、推送 | 同一个 review 子会话 | 当前会话，在审查目录里 |
| 开独立会话修旧问题 | 当前会话 | 当前会话 |
| 等结果 | 结束这一轮，等子会话回报后被唤醒 | 在当前会话里等结果出来再往下走 |

Claude Code 只能在桌面应用的 Code 标签页里用：要靠 `mcp__ccd_session__start_session` 开子会话、`mcp__ccd_pr__*` 绑定 PR。这些工具不存在（没加载的先用 ToolSearch 按名字加载，加载后仍然没有）就告诉用户，停下；第 0 步判断要交接的除外，照样开好 PR，再给出命令让用户自己开会话。

Codex 只用当前环境提供的工具，权限按当前设置执行。所有操作都显式指定工作目录，不重置、不占用用户的工作区。本流程新建的目录和分支都记下来，第 5 步清理以这份记录为准。流程中途用户要求调整 PR 的，等正在跑的审查结束，再按第 4 步「中途修改」做。

### 子会话的管理（仅 Claude Code）

整个流程里，当前会话负责调度和核对，不替用户回答子会话里的问题。PR 的代码只有第 4 步的中途修改、而且改动够小时由当前会话就地改（见第 4 步「就地修改」），其余都交给子会话。

**子会话名单**：这个流程里开过的每个子会话（任务会话、各轮 review 会话、第 4 步做中途修改的子会话），开出来就把会话 id、name、标题记进名单。第 5 步的归档、清理都以这份名单为准。当前会话就地修改不开会话，不进名单。修旧问题的独立会话（见第 3 步）也不进名单：它们各走各的流程，不等、不归档、不清理。PR 模式没有任务会话，名单从空开始。

**唤醒不一定会来**：子会话结束一轮时，应用通常会用 `<side-sessions-event>` 唤醒当前会话，但有时不会：比如那一轮是用户自己在子会话里推动的（回答问题、对计划提意见后它接着干完），或者已经连续被唤醒了很多次、中间没有用户消息。所以每次说「结束这一轮，等它回报」时，都顺带告诉用户：子会话做完后这里要是没有自动继续，回来说一声「继续」就行。之后不管是被唤醒还是用户来说「继续」，都先查清正在等的那个子会话的实际进度（`mcp__ccd_session_mgmt__get_session` 看状态，`mcp__ccd_session_mgmt__list_events` 看它最后的汇报，`mcp__ccd_pr__get_status` 看 PR），再按下面对应的步骤往下走。

**流程中途用户提的事**：每开一个会话，光系统提示、skill、工具就要几万 token，小事不值得为它开会话。

- 和 PR 有关的调整：
  - PR 还没开出来（任务会话在做）：把用户原话用 `SendMessage`（`to` 填任务会话的 id）转给任务会话，不开新会话。用户的话接着当前会话里的讨论（比如「按刚才说的改」）的，照第 1 步 `background` 的写法在消息里附上那段讨论的摘要，再附上第 1 步 prompt 里那条读会话记录的要求，要读的部分改成用户提出这项调整的那段讨论：任务会话看不到这段讨论，它 prompt 里那条要求（有的话）只让读调用命令之前的部分。
  - 某轮 review 正在跑：先记下，不要和它同时改 PR 分支。等这一轮回报、核对完，记下它的结果，跳过第 4 步的判断，直接按第 4 步「中途修改」做这项修改；推送后开的下一轮 review 会把这一轮的修复和这项修改一起看。
  - 其他时候（比如停下等用户、等 CI 时）：直接按第 4 步「中途修改」做。PR 已经合并的，要改就另开 PR，不往原来的 PR 分支推。
- 和 PR 无关的事（问问题、查东西、改个别的文件这类几步就能做完的事）：直接在当前会话做，不调 `hand_off_to_session`、不提议新会话。改文件只在当前会话自己的工作区、原来的分支上改，不碰 PR 分支和子会话的 worktree；提不提交、推不推送听用户的。需要自己的分支或 PR、要先调研规划的独立任务，才照应用的规则提议新会话。

## 0. 判断这件事归谁、做完没有，参数是什么

### 归谁，做完没有

看参数和这次对话，不要只看 git 状态：工作区有改动不代表任务做完了。

先看**这次说的改动或 PR 现在归谁**（参数没指明是哪件事的，指对话里最近在做的那件）：

- 已经从当前会话交接出去了（照 `references/handoff.md` 第 5 步开成了新会话）：给出那个会话的链接，请用户去那里说，不再开一个，也不在当前会话里跑：两个会话会抢着改同一个 PR。
- 没有交接出去，这次调用之前本流程就已经在当前会话里跑着它，PR 还没合并（任务会话还在做、PR 还没开出来的也算）：从停下的地方接着走，停下时等用户决定的事重新问，不把再次调用当成同意。
- 都不是（包括参数说的是另一件事）：再看**参数说的是什么**：

| 参数 | 怎么走 |
| --- | --- |
| 编号或链接，后面可以带补充要求（「#42 不要合并」） | 照下面「参数是什么」判断，要不要交接在那里写明 |
| 一件还没做的事 | 当新任务，直接到第 1 步，不管工作区有没有改动 |
| 为空、只有补充要求（「不要合并」），或者指刚做完的改动（「把刚才的改动 review 一下」） | 照下面三条看对话 |
| 分不清是新任务，还是指已有的改动 | 问用户 |

- 对话里做了改动，要求的都做了，也没有等用户回答的问题：算做完，交接
- 只做了一部分：列出还差什么，问用户是先在这里做完再交接，还是就按现在的改动交接
- 对话里没做过改动：工作区或当前分支上有没进 base 的改动，就列出来问是不是要处理这些，是就交接；没有就问用户要做什么任务

**交接**：用一句话告诉用户任务已经做完，会开好 PR、交给新会话 review，然后读 `<skill-path>` 同目录下的 `references/handoff.md`，照着做。用户说了「就在当前会话跑」，或者当前会话是本流程开出来的（prompt 里会写明），不交接：改说在这里跑，同样照 `references/handoff.md` 做，只做那里为这种情况写明的几步。

### 参数是什么

参数去掉补充要求（只管流程怎么走的，比如「不要合并」「就在当前会话跑」，照着做，其中的限制记进传递清单）和首尾空白后，**整个**是下面之一时按编号处理，否则一律当任务描述，直接到第 1 步：

- `42` 或 `#42`
- `<owner>/<repo>#42`
- 当前仓库的 issue / PR 链接：`https://github.com/<owner>/<repo>/issues/<n>` 或 `…/pull/<n>`，后面可以带 `/files`、`#issuecomment-…` 之类

下面的 `<n>` 一律指不带 `#` 的纯数字，`Closes #<n>` 这类地方才不会拼出 `##42`。

先定下要查的仓库 `<owner>/<repo>`，记作 `<repo-ref>`：

- 链接、`<owner>/<repo>#<n>`：取里面的 `<owner>/<repo>`，它必须和 `git remote -v` 里某个远程的 URL 对得上（不区分 SSH / HTTPS 写法，忽略末尾的 `.git`），对不上就告诉用户这不是当前仓库的 issue / PR，停下。
- 纯编号：`gh repo view --json nameWithOwner` 取 gh 的默认仓库，报错就把报错告诉用户，请用户改给完整链接，停下。

链接里写的是 `/issues/` 还是 `/pull/` 不作数（GitHub 上 issue 和 PR 共用编号，PR 的 `/issues/<n>` 也能打开），一律按下面查。**必须先查 PR**：`gh issue view` 对 PR 号也会成功，把 PR 当成 issue 返回，先查 issue 就分不出来。

1. `gh pr view <n> --repo <repo-ref> --json number,url,state,title,body`：
   - 成功，`state` 是 `OPEN`：是开着的 PR。它是这次对话里开的、或者一直在改的，并且当前会话不是本流程开出来的，就照上面「交接」做；否则进入 **PR 模式**：把返回的 `url` 记作 `<pr-url>`，跳过第 1 步，直接从第 2 步开始。
   - 成功，`state` 是 `CLOSED` 或 `MERGED`：告诉用户这个 PR 已关闭 / 已合并（带上链接），停下。
   - 报错 `Could not resolve to a PullRequest with the number of <n>`：不是 PR，接着查第 2 条。
   - 其他报错（网络、认证、没有权限等）：把报错原样告诉用户，停下，不要往下猜。
2. `gh issue view <n> --repo <repo-ref> --json number,url,state,title,body`：
   - 成功：是 issue，把返回的 `url` 记作 `<issue-url>`。这次对话里已经在做它的，照上面三条看做完没有，要交接的照「交接」做，PR 描述里写上 `Closes #<n>`；否则进入 **issue 模式**，到第 1 步做任务。`state` 是 `CLOSED` 时先告诉用户这个 issue 已关闭，问是否仍要做，用户说要做再继续。
   - 报错 `Could not resolve to an issue or pull request with the number of <n>`：告诉用户 `<repo-ref>` 里没有 #n，停下。
   - 其他报错：同上，原样告诉用户，停下。

## 1. 做任务、开 PR

任务要求，两端一样：

- 先调研、写计划，用户同意后再动手。
- 做完后提交、推送，用 `gh pr create` 开 PR，标题和描述按仓库已有 PR 的风格写，描述要对应最终的改动。
- （仅 issue 模式）用 `gh pr create --repo <repo-ref>` 把 PR 开到 issue 所在的仓库，PR 描述里写上 `Closes #<n>` 关联这个 issue。
- 不要开启 PR 的 Auto-fix 或自动合并，不要合并 PR。之后会做 code review。

### Codex：在当前会话里做

先结合当前对话调研，把计划列给用户，等用户同意再改。普通任务用 `gh repo view --json nameWithOwner` 确定 `<repo-ref>`，issue 沿用第 0 步的。base 按项目约定选，没约定用目标仓库的默认分支。用 `git remote -v` 确定对应的远程，取最新 base，在独立目录里做任务（新目录可用 `mktemp -d` 返回的目录下的 `worktree`）：

```bash
git fetch <remote> refs/heads/<base>
git worktree add -b codex/<任务名> "<新目录>" FETCH_HEAD
```

实现、验证、提交后，`git push -u <remote> HEAD:refs/heads/codex/<任务名>`，再用 `gh pr create --repo <repo-ref> --base <base> --head codex/<任务名>` 开 PR，标题和正文用参数指定。推送失败就保留现场并汇报。

### Claude Code：开任务子会话

调用 `mcp__ccd_session__start_session`：

- `initiation: "user_asked"`、`context: "fresh"`、`use_worktree: true`、`permission_mode: "plan"`、`wake_when_done: true`
- `title`：概括任务，60 字以内（issue 模式用 issue 标题概括）
- `prompt`：任务原文（参数原文；参数是问来的就用用户的回答；issue 模式换成「完成 GitHub issue <issue-url>」，后面附上 issue 的标题和正文原文，并说明讨论需要时用 `gh issue view <issue-url> --comments` 看），加上上面的任务要求（`<issue-url>`、`<repo-ref>`、`<n>` 都填成实际值，code review 写明由别的会话来做），再加上下面这些：
  - 你在计划模式下启动，计划用 ExitPlanMode 交给用户审批。自己提交、推送当前分支。
  - 最后一句话写出 PR 链接。
  - （仅当用户在调用这条命令之前，已经在当前会话里聊过这个任务）这个任务是从会话 `<当前会话 id>` 里发起的，用户在那里先讨论过需求，background 是那段讨论的摘要。任务原文是用户最后的说法，和讨论冲突时（比如讨论里说要做 A 和 B，任务原文只说做 A）以任务原文为准；讨论原文用来补全和澄清任务原文，background 摘要和讨论原文对不上时以讨论原文为准，里面的调研结论可以再核实。任务原文或 background 里有说不清的地方（指代前面讨论的说法、范围、取舍），先读那段讨论的原文，不要自己猜：用 ToolSearch 加载 `mcp__ccd_session_mgmt__list_events`，读那个会话调用 `/devflow:pr-review-loop` 之前的部分。每次调用都要用户批准，所以 `limit` 给大一点，一次读够，少用 `before_uuid` 翻页。读到的只有文字，看不到工具调用的结果。写进 prompt 时 `<当前会话 id>` 填成 `mcp__ccd_session_mgmt__get_session`（`session_id: "self"`）返回的 `sessionId`。
- `background`：这个会话之外它看不到的东西。`fresh` 子会话只看得到 `prompt` 和 `background`，用户在调用命令之前和当前会话聊过的内容，要靠这里传过去；写漏了，子会话就理解不准用户要什么。把那段讨论里和任务相关的写成摘要，每项写内容本身，不要只写聊过什么话题：
  - 先写需求：参数里指代前面讨论的说法（「刚才说的方案」之类）具体指什么；用户要什么、为什么要、范围到哪；已定的决定和约束、用户说过的偏好；否掉的方案和理由
  - 再写调研结论：已得出的结论，查过的文件和位置、各自的发现

  调用命令之前确实没聊过，才写明「无额外背景，任务以 prompt 为准」。不管有没有，都说明它是 `/devflow:pr-review-loop` 流程的第一步：它开出 PR 后，会有新会话依次对这个 PR 做几轮 code review（最多五轮，按每轮结果可能提前结束）并往 PR 分支推送修复，收敛后由发起会话自动合并。`background` 至少要 80 个字符，太短会被 `start_session` 拒绝。

被自动模式拦下的，照第 4 步「被拦下的操作」当场问用户。

记下返回的会话 id 和 name（记进子会话名单）。告诉用户：任务会话已开（用 `[标题](#<会话 id>)` 链接），去那里审批计划；然后结束这一轮，等它回报。

## 2. 确认 PR，绑定到当前会话

### 记录 PR 信息

PR 的完整链接记作 `<pr-url>`（`get_status` 或 `gh pr list` 的结果里有），之后所有 `gh pr` 命令都用它指定 PR。

用 `gh pr view <pr-url> --json number,url,headRefName,headRefOid,baseRefName,isCrossRepository` 记下 PR 的信息。`isCrossRepository` 是 `true`（head 在 fork 里）：告诉用户这个流程只处理同一个仓库里的 PR，停下。远程用 `git remote -v` 里 URL 指向 PR 所在仓库（`url` 里的 `<owner>/<repo>`，不区分 SSH / HTTPS 写法）的那个，记作 `<remote>`，通常是 `origin`。后面 fetch、push、`ls-remote` 的分支一律写全 `refs/heads/`。

### 绑定，确认没开自动处理

绑定后**不要**开启 Auto-fix 或自动合并：后面各轮 review 会往 PR 分支推送，Auto-fix 会和它们抢着改；自动合并会在 review 收敛前就合并。

**Codex**：桌面端有 `attach_pull_request` 就用完整的 PR 链接关联当前会话。用 `gh pr view <pr-url> --json autoMergeRequest` 查到已开启自动合并的，先让用户关闭。

**Claude Code，PR 模式**（第 0 步认出是开着的 PR）没有任务会话可等，不走下面的唤醒流程，按这个顺序做：

1. 先记录 PR 信息、找远程，要停下的这时还没碰过 PR 的任何设置。
2. 对 `<pr-url>` 做下面唤醒流程第 3 小步的绑定。绑定被拒或失败就把原因告诉用户，停下，不开 review：后面的 `get_status`、`set_monitor` 都要靠绑定。
3. 做唤醒流程的第 4、5 小步，但第 4 小步只查当前会话的 `auto_fix`、`auto_merge`。开第 1 轮 review 时顺带告诉用户一句：这个 PR 要是还在别的会话里开着 Auto-fix 或自动合并（包括在 GitHub 网页上开的自动合并），请关掉，免得和 review 抢着改，或者没 review 完就被合并（当前会话查不到）。

**Claude Code，任务会话做完**：任务会话每结束一轮，应用会用 `<side-sessions-event>` 唤醒当前会话。每次被唤醒：

1. 用 `mcp__ccd_pr__get_status`（`session_id` 填任务会话的 id）查它绑定的 PR。查不到时再看它的分支（`mcp__ccd_session_mgmt__get_session` 里有）：`gh pr list --head <分支> --state open --json number,url`。
2. 还没有 PR：说明它停在等用户（审批计划、回答问题）或者还没做完。告诉用户一句它在等什么、去哪里处理，结束这一轮。不要替用户回答它。
3. 有 PR：记录 PR 信息，再调用 `mcp__ccd_pr__bind_pr` 绑定到当前会话。
4. 确认它们确实关着：用 `mcp__ccd_pr__get_status` 分别查当前会话（`session_id` 不填）和任务会话，看 `auto_fix`、`auto_merge`。当前会话的 `auto_fix` 开着就用 `mcp__ccd_pr__set_monitor`（`auto_fix: false`，带上 PR 的 `url`）关掉；任一处 `auto_merge` 开着就用 `mcp__ccd_pr__set_auto_merge`（`enabled: false`，带上 PR 的 `url`）关掉。任务会话的 `auto_fix` 开着，当前会话关不了它：告诉用户去任务会话里把 Auto-fix 关掉，结束这一轮，等用户说关好了再开第 1 轮 review。
5. 同时看当前会话的 `auto_archive_on_close`：开着就用 `mcp__ccd_pr__set_monitor`（`auto_archive_on_close: false`）关掉。它开着的话，第 5 步一合并 PR，应用就会把当前会话归档，后面的清理都做不了。任务会话的 `auto_archive_on_close` 当前会话改不了，不用管，第 5 步会处理它被自动归档的情况。

## 3. code review（最多五轮）

一轮一轮来，**上一轮推送完、结果核对过之后才开下一轮**：每轮都要在上一轮推上去的代码上 review。每轮换一个新的审查者，保证 review 不受前几轮上下文影响。轮次记作 k，从 1 数起，中途修改后开的轮次、用户要求加的轮次都接着往下数。**总轮数上限是 5**，用来防止一直改下去；只有用户要求修改或加轮，或者收敛后要加一轮解决冲突（见第 4 步「合并条件」），而 k 已经到上限时，才把上限改成 k+1。做完一轮后往下怎么走见第 4 步。

### 每轮做什么

1. 先同步到 PR 远程分支的最新提交，在独立的 worktree 里 review：
   - Claude Code（子会话自己的 worktree）：确认 `git status --porcelain` 为空（新 worktree 应该是空的，不空就停下汇报），然后 `git fetch <remote> refs/heads/<headRefName>`，用 `git rev-parse HEAD FETCH_HEAD` 比较：两行相同就已经是最新的，不用再同步（多数情况是这样）；不同才 `git switch --detach FETCH_HEAD`。不要用 `git reset --hard`，自动模式会拦。
   - Codex（审查目录）：用 `gh pr view <pr-url> --json state,headRefOid,headRefName,baseRefName` 取当前信息，只处理 `OPEN` 的。分别 `git fetch <remote> refs/heads/<baseRefName>`、`git fetch <remote> refs/heads/<headRefName>`，每次立即用 `git rev-parse FETCH_HEAD` 记下 SHA（`<base-sha>`、`<head-sha>`），`<head-sha>` 和 PR 的 `headRefOid` 对不上就重新核对。第 1 轮用 `git worktree add --detach "<新目录>" <head-sha>` 建审查目录，后面的轮次在这个目录里 `git switch --detach <head-sha>`，有未提交的改动就先停下说明。

   同步后看和 base 有没有冲突，有就先解决再 review，不用问用户：
   - `git fetch <remote> refs/heads/<baseRefName>`，`git merge-tree --write-tree --name-only HEAD FETCH_HEAD`：退出码 0 是没有冲突，不合并 base，直接做第 2 小步；1 是有冲突，输出里列出冲突的文件；其他是命令出错，照实汇报。
   - 有冲突就 `git merge --no-edit FETCH_HEAD`（不用 rebase：改写历史后要强推，前几轮记下的提交 SHA 也会对不上）。逐个文件看两边各改了什么、为什么改（`git log -p HEAD...MERGE_HEAD -- <文件>`），两边的意图都保留，不要整个文件取一边；lockfile 和生成的文件用项目的命令重新生成。没报冲突、但用到了对方改过的函数、字段、文案的地方也要看，合起来不对的一并改好。
   - 没有剩下的冲突标记，项目的测试或校验命令跑过，再 `git add <改过的文件>`、`git commit --no-edit`，照第 4 小步的命令推送，推送成功再 review，被拒就不用白 review 一遍。Codex 推送后把 `<base-sha>`、`<head-sha>` 换成合并用的 base 提交和推送的提交。
   - 两边的改动互相矛盾，只能留一个，留哪个都会改变用户要的功能或推翻用户定过的决定：`git merge --abort`，停下汇报是哪几处、各是什么意图、建议留哪个。
2. review 这个 PR，不要往 PR 上发评论：
   - Claude Code：用 Skill 工具调用 `code-review`，参数填 `<remote>/<baseRefName>...HEAD --include-pre-existing`，不要带 `--comment`、`--include-nits`。不要填 PR 号：那样它会用 `gh pr diff` 从 GitHub 取 diff，看两遍就取两遍，而第 1 小步同步后本地已经有完整的 diff。它提到有小问题没列出来的，不用追问。
   - Codex：开一个新的只读审查子代理，给它审查目录、任务、前几轮的修复、接受的风险、没修的小问题和报过的旧问题，让它检查 `git diff <base-sha>...HEAD` 及相关的上下文、测试，PR 之外的旧问题单独标出，小问题和风格不用报。没有子代理时在审查目录跑 `codex review --base <base-sha>`。两者都不可用，就由当前会话审查，并明确告诉用户。审查失败不算通过。
3. 先给每条发现分级，再修。只在某种特定情况下才出错的发现（修法通常是补一条预检、跳过条件或例外说明），按下面取第一个成立的；项目自己定了这类取舍标准的（AGENTS.md、CLAUDE.md、`.claude/rules/` 等），分级以项目的为准，修不修仍按下文：
   - git、GitHub 或所用的工具、应用本来就会拒绝并报错：「接受的风险」，不修，失败时照实汇报就行
   - 这种情况在项目的实际用法里罕见：「接受的风险」，不修
   - 只是缺预检或说明，后果能察觉、能恢复：小问题，不修。正常使用就会碰到、功能用不了或结果不对的不算这一档，是 bug
   - 其余（包括后果不可逆或悄悄发生、用户察觉不到的）：会导致错误行为的 bug

   只修 PR 带来的、会导致错误行为的 bug（原本就有、被 PR 改得更严重的也算 PR 带来的）。小问题和风格不修：修了也不会再开一轮，改动没人 review 就合并了。PR 之外的旧问题不在这个 PR 里修，免得 PR 越改越大，但要先核实是不是真的，再自己判断值不值得修，不要原样丢给用户：照上面分级是 bug、修的代价和后果相称的，值得修；是接受的风险、小问题，或者代价明显大过后果的（比如要大改设计，后果却很轻），不值得修。值得修的写进汇报，这一轮结束后由发起流程的会话另开会话修，review 会话自己不开。某条 bug 核实后确定是误报，或者照改会弄坏别的东西，就不改，但要在汇报里写明理由。项目有测试或校验命令的，改完跑一遍。
4. 有改动就提交（提交信息说明修了什么），然后 `git push <remote> HEAD:refs/heads/<headRefName>`。推送被拒就停下汇报，不要 pull、不要强推。没有任何改动就不用提交和推送。
5. 看整个 PR 现在的改动（`git fetch <remote> refs/heads/<baseRefName>` 后 `git diff --stat FETCH_HEAD...HEAD`，挑有分量的文件细看），和 PR 当前的标题、描述（`gh pr view <pr-url> --json title,body`）逐条对照。有过时的地方就直接用 `gh pr edit <pr-url> [--title …] --body-file - <<'PR_BODY_EOF'` 改写：在原处改写过时的句子，让描述读起来就像对着最终改动写的；不要在末尾追加「更新」「后续改动」之类的段落，不要用删除线；仍然准确的部分（包括结构、关联 issue、署名行）原样保留。标题只在概括范围确实变了时才改。
6. 不要合并 PR，不要开 Auto-fix 或自动合并，不要自己开新 PR（旧问题的 PR 由独立会话开）。用 `gh pr` 命令时一律用 PR 链接指定 PR，不要只写 PR 号。
7. 最后汇报（Codex 是当前会话自己记下来）：review 出几条发现，每条一句话，写明分级（会导致错误行为的 bug、接受的风险，还是小问题、风格；原本就有、也没被 PR 改得更严重的，不管哪一级都标明「PR 之外的旧问题」，并写明后果、值不值得修和理由，值得修的再写什么情况下出错、建议的修法，写到不看这次 review 也能照着修的程度）和分级理由（接受的风险写明是工具会拒绝还是实际用法里罕见；只在特定情况下出错、却标成 bug 的，写明后果是什么、为什么实际会发生）、在哪个文件的哪个函数或哪段逻辑、修了没有（没修的写理由，核实是误报的标明「误报」）；用 `git show` 对照前几轮修复和中途修改（两轮之间按用户要求或为了换改法做的修改）的提交，确认问题是那些提交造成的（提交之前没有这个问题），是前几轮 review 修复的提交造成的标明「前几轮修复引入」，是中途修改或解决冲突的合并提交造成的标明「中途修改引入」，只是落在那些提交改过的行上、原本就有的都不算。再写第 1 小步同步到的提交 SHA、有没有解决冲突（有的话写合并提交的 SHA、哪些文件、各自怎么取舍）、推送的提交 SHA（没推就写「无改动」）、标题和描述改了没有。

### 开独立会话修旧问题

一轮结束、结果核对过后，有值得修的 PR 之外的旧问题就当场由当前会话开，不问用户，也不等 PR 合并。不交给 review 子会话开：那里没有用户说过的话，容易被自动模式拦下。以传递清单为准：已在修的不重复开；用户的限制里有不另开会话的不开，只写进总结。

怎么分：改动小的合成一个会话，改动大的各一个。修法明确、大致一两个文件几十行以内、不用先调研或定设计、不改变用户要的功能，都成立才算改动小。

每个会话的内容，占位符都填成实际值：

- 标题：`修旧问题：<概括>`，60 字以内
- prompt：用户在另一个会话里调用了 `/devflow:pr-review-loop`，你是这个流程 review `<pr-url>` 时为修旧问题开出的独立会话。调用 `devflow:pr-review-loop` skill（Claude Code 用 Skill 工具，Codex 用 `$devflow:pr-review-loop`），把下面的任务全文原样当作参数，照它走完整流程。任务全文写：
  - 要修的每条旧问题：在哪个文件的哪个函数或哪段逻辑、什么情况下出错、后果、建议的修法
  - PR 的 base 是 `<baseRefName>`；只修列出的问题；PR 描述里带上 `<pr-url>`，说明这些问题是 review 它时发现的、原本就有
- 背景：
  - 它是 `/devflow:pr-review-loop` review `<pr-url>` 时，为修旧问题开出的独立会话。照 skill 走完整流程，包括计划由用户审批、收敛后自动合并清理
  - 传递清单，加上这一轮同时开的其他会话在修的旧问题。写明清单里用户的限制对它同样有效，优先于「收敛后自动合并清理」；它自己的各轮 review 不为清单里的旧问题再开会话

**Claude Code**：工具没加载的先用 ToolSearch 按名字加载。每个会话依次做两步：

1. `mcp__ccd_session__start_session`：`initiation: "user_asked"`、`context: "fresh"`、`use_worktree: true`、`source_branch: "<baseRefName>"`（不填会从这个 PR 的分支切出来，带上还没合并的改动），`title`、`prompt`、`background` 用上面的内容。`permission_mode`、`wake_when_done` 不填。
2. 拿到会话 id 后马上用 `mcp__ccd_session_mgmt__detach_session` 把它提到顶层。不提的话，用户归档当前会话时，会把停在等审批的它一起归档，用户察觉不到。提到顶层失败的不用重开，在总结里提醒用户：它做完之前不要归档当前会话。

开会话被自动模式拦下，或者应用拒绝在被唤醒的这一轮里开：照第 4 步「被拦下的操作」处理，不要改用 `own_initiative` 卡片：用户点卡片启动的会话提不到顶层。

**Codex**：用 `create_thread` 新建会话，参数按工具说明填，背景接在 prompt 后面。它建出来就是独立的，不用提到顶层。没有这个工具就算没开成。

其他原因没开成的不重试。没开成的都不在当前会话里修，由第 4 步的总结列给用户。

### 开 review 子会话（仅 Claude Code）

第 k 轮调用 `mcp__ccd_session__start_session`：

- `initiation: "user_asked"`、`context: "fresh"`、`use_worktree: true`、`wake_when_done: true`；`permission_mode` 不填（继承当前会话）
- `source_branch`：PR 的 `headRefName`（本地有这个分支时才填，没有就不填）
- `title`：`PR #<number> 第 k 轮 code review`
- `prompt`：照录上面「每轮做什么」的 7 个小步，只留 Claude Code 的做法；第 7 小步里要对照的提交写明在 background 里。`<pr-url>`、`<remote>`、`headRefName`、`baseRefName` 都填成实际值，prompt 里不留任何尖括号占位符
- `background`：说明这是 `/devflow:pr-review-loop` 流程的第 k 轮 review（最多五轮，用户可以加轮，按每轮结果可能提前结束），PR 是做什么的（一两句话；PR 模式按 PR 的标题和描述概括；当前会话的背景（交接开出的会话）或用户在当前会话里说过的话里，有这个 PR 定过的决定、否掉的方案和理由的，再照录），前几轮各修了什么、推送的提交 SHA，第 4 步的中途修改（子会话或当前会话就地改的）改了什么、为什么改、推送的提交 SHA 也写上，并注明是中途修改（第 1 轮写「无」）。前几轮解决冲突的合并提交 SHA 和取舍也写上；这一轮是为解决冲突加开的，写明这一点。前几轮标成接受的风险、小问题的发现和理由，报过的 PR 之外的旧问题、值不值得修的判断也写上，包括没开成会话的。注明同样的情况不用再报，除非能说明那次分级不对。带上传递清单。至少 80 个字符。

开完把它记进子会话名单，告诉用户第 k 轮已开，结束这一轮等它回报。被自动模式拦下的，照第 4 步「被拦下的操作」当场问用户。

如果应用拒绝在被唤醒的这一轮里开新会话（结果里会说），就改用 `initiation: "own_initiative"` 提出同样的会话卡片，请用户点一下启动。其他参数照旧，但要去掉 `wake_when_done`：它不能和 `own_initiative` 一起用，带上会被拒绝。用户点卡片启动的会话，结束一轮时应用不一定会唤醒当前会话。所以提出卡片后就结束这一轮，并告诉用户：点卡片启动它，等它做完后回到这里说一声「继续」。

### 一轮结束后

- 核对推送：`git fetch <remote> refs/heads/<headRefName>`，对这一轮推了的每个提交 SHA 跑 `git merge-base --is-ancestor <SHA> FETCH_HEAD`，核对它们确实在远程分支上（比对的是 `FETCH_HEAD`，不是当前会话自己的 HEAD）。
  - Claude Code：子会话的回报只会带来最终汇报的前 400 字左右，先用 `mcp__ccd_session_mgmt__list_events` 读它完整的最终汇报，再核对。
  - 远程 head（`git rev-parse FETCH_HEAD`）应该就是这一轮最后推送的提交，没推的就是这一轮同步到的提交，对得上就记作 `<reviewed-oid>`。对不上说明多了不是本流程推的提交，还没人 review 过：记下这一轮的结果，按第 4 步「停下找用户」处理。
- 停下来等用户回答问题，推送被拒，或者冲突的两边只能留一个：把情况告诉用户，等用户处理完再继续，不要跳过这一轮。
- 正常完成：记下这一轮的结果（每条发现的分级和理由、文件、出在哪个函数或哪段逻辑、修了没有、是否 PR 之外的旧问题（是的话连同后果、什么情况下出错、值不值得修和理由、建议的修法）、是否前几轮修复引入或中途修改引入、是否误报，下一轮的 `background` 和第 4 步要用）。有值得修的 PR 之外的旧问题，照上面「开独立会话修旧问题」开会话，开成的把在修的旧问题补进传递清单，告诉用户各修什么，附上链接（Claude Code 用 `[标题](#<会话 id>)`），请用户去那里审批计划。然后到第 4 步决定下一步。

## 4. 判断下一步，直接执行

每轮 review 核对完，按下面得出结论，用一两句话告诉用户这一轮的结果、结论和依据，然后直接执行，不等用户答复。

### 得出结论

下面说的「bug」都只算 PR 改动带来的、会导致错误行为的，接受的风险不算。按顺序逐条判断，取第一个成立的：

1. **换个办法**：最后一轮找到的 bug，和前面某一轮的出在同一个函数、同一段逻辑或同一类问题（比如并发、边界条件、错误处理）上；或者最后一轮有确认是真 bug、却没修的（比如照改会弄坏别的东西）。再 review 多半还是一轮修一点，问题可能在设计或 PR 范围上。比较出在哪里时，中途修改引入的（出自新改动）不算；只是落在同一个文件里也不算（PR 只改一两个文件时，每轮的发现都在同一个文件里）
2. **再来一轮 review**：最后一轮修了会导致错误行为的 bug
3. **可以合并**：以上都不成立，即最后一轮没有会导致错误行为的 bug，剩下的是小问题、风格、接受的风险、误报或 PR 之外的旧问题。再开一轮多半只挑细节。有没有旧问题、值不值得修，都不影响合并，也不因此多开一轮：值得修的已经交给独立会话，不等它们

| 结论 | 没到上限 | 已到上限 |
| --- | --- | --- |
| 换个办法 | 定出改法，照「中途修改」改完推送，开第 k+1 轮 | 定出改法但不动手（改了也没有轮次 review），停下找用户 |
| 再来一轮 review | 照第 3 步开第 k+1 轮 | 停下找用户 |
| 可以合并 | 合并条件都满足就直接做第 5 步；和 base 有冲突就照「合并条件」第 1 条加一轮；其他条件不满足就停下找用户 | 同左 |

### 定改法

结论是「换个办法」时，自己拿出改法，不要让用户去想：用 `git show <reviewed-oid>:<文件路径>` 读那块代码（当前会话的工作区不在 PR head 上，本地就算有 PR 分支也不会跟着各轮推送更新），对照各轮在那里的发现（包括没修的），给出一个具体的改法，写明改哪个函数、改成什么结构（比如把几处各自打补丁的判断合成一处）、能一并解决哪几轮的哪些发现、代价和风险。那里之前已经换过改法的，先说明上次为什么没解决，不要在它上面接着打补丁。

改法只能动实现和设计。要拆 PR 的，或者会改变用户要的功能、推翻用户定过的决定的，写明拆成哪几个 PR、各含哪些改动，或者改变了什么，停下找用户。

### 合并条件

1. `gh pr view <pr-url> --json state,headRefOid,isDraft,mergeable`：`headRefOid` 等于 `<reviewed-oid>`，不是草稿，`mergeable` 是 `MERGEABLE`（`UNKNOWN` 是 GitHub 还没算完，过几秒再查）。`CONFLICTING` 是和 base 有冲突：不停下问用户，直接照第 3 步开第 k+1 轮，由它的第 1 小步解决冲突并 review 结果，告诉用户一句为什么加这一轮。`state` 已经是 `MERGED`（用户自己合并了）的，`mergeable` 会一直是 `UNKNOWN`，不再查，直接做第 5 步，跳过其中的合并命令。
2. `gh pr checks <pr-url>` 全部通过或跳过。
   - 还在跑：等它跑完（调用本技能就包含了等 CI 的要求），再从第 1 条查起。Claude Code 用后台命令跑 `gh pr checks <pr-url> --watch`，结束这一轮，等命令退出后被唤醒；Codex 在当前会话里等。等的时候用户提了修改或要求再来一轮的，这次等待作废，CI 跑完也不合并：下一轮 review 完再重新判断。
   - 报 `no checks reported`：没有这个 PR 会触发的 CI（项目没配，或者被 workflow 的 `paths` 等条件过滤掉了）就算通过；有的话多半是刚推送、还没登记，过一会儿再查。

### 停下找用户

只有下面这些情况停下，先给总结，写明停在哪一条、需要用户决定什么、你的建议：

- 到上限还没收敛
- 改法要拆 PR，或者会改变用户要的功能、推翻用户定过的决定；或者照改法改不下去
- 冲突的两边只能留一个，留哪个都会改变用户要的功能或推翻用户定过的决定
- 合并条件不满足：CI 失败、是草稿（PR 模式接手的 PR 可能是）、PR 上有不是本流程推的提交
- 第 5 步合并被 GitHub 拒绝（因为有冲突的除外，照「合并条件」第 1 条加一轮），或者传递清单里用户说过不合并

用户答复后：

- 定了冲突留哪一边：照第 3 步重新开一轮，把用户的决定写进 `background`，由第 1 小步照着解决
- 要再来一轮、要修改（包括修 CI）：再来一轮的照第 3 步开第 k+1 轮，要修改的照「中途修改」做，做完照样按本步判断，收敛了就自动合并
- 自己处理好了（重跑了 CI、标成了 Ready for review 等）：重新查合并条件；PR 上有新提交的，先开第 k+1 轮（算用户要求加轮）
- 明确要求就这样合并：用户同意的是总结里写的 PR head，把它记作 `<reviewed-oid>`（不要重新取，之后推上来的提交用户没看过），直接做第 5 步

### 总结

停下找用户时，以及第 5 步做完后，在当前会话里给用户一份总结：

- PR 链接、最终标题；PR 做了什么（几句话）；合并的提交（`<reviewed-oid>`）的短 SHA，停下时写 PR 现在的 head（`gh pr view <pr-url> --json headRefOid`），有没 review 过的提交就标出来
- 每一轮：发现几条（会导致错误行为的 bug 几条、其中前几轮修复引入几条、中途修改引入几条，PR 之外的旧问题几条，接受的风险几条，小问题和风格几条、误报几条）、修了什么、没修的和理由、有没有改标题或描述，以及这一轮之后的结论和依据。接受的风险逐条写一句：什么情况、依据（工具会拒绝，还是实际用法里罕见），用户不同意哪条可以再让它修（PR 已合并的，另开 PR 修）
- PR 之外的旧问题（有的话）：各轮报的合在一起去重，分三组，除了被拦下的（见下面「被拦下的操作」），都不问用户。各轮判断不一致的，自己看代码定一个，不丢给用户
  - 已开独立会话修的：每个会话给链接，写修哪几条，提醒用户计划要去那里审批
  - 值得修、没开成会话的：逐条写什么问题、在哪个文件的哪个函数或哪段逻辑、后果、建议的修法、没开成的原因。被拦下、还没问过用户的，写明同意后由当前会话开；其他的附一条可以直接用的命令 `/devflow:pr-review-loop <任务描述>`（Codex 是 `$devflow:pr-review-loop <任务描述>`），任务描述写全问题、位置和修法，不靠这个会话也看得懂
  - 不值得修的：每条一句话写什么问题、为什么不值得修
- 中途修改（有的话）：按用户要求还是换改法、改了什么、推送的提交 SHA
- 解决过的冲突（有的话）：在第几轮、哪些文件、两边各改了什么、怎么取舍、合并提交的 SHA
- 收敛情况（只做了一轮的不用写），一两句话：会导致错误行为的 bug 数是不是在往下走；后面几轮的发现主要是前几轮修复或中途修改引入的、一直就在但前几轮没看到的，还是越挑越细的小问题
- 停下时另外写：CI 状态、能否合并；定出了改法的写上改法全文
- （仅 Claude Code）开会话或归档被自动模式拦过的，照下面「被拦下的操作」提醒用户加允许规则

### 被拦下的操作（仅 Claude Code）

开会话、归档子会话，可能被自动模式拦下（返回里有 `denied by the Claude Code auto mode classifier`），当前会话里没有用户说过的话时（比如交接开出的会话）尤其常见。开会话还可能被应用以「这一轮是被唤醒的」为由拒绝。用户在当前会话里同意后再做，一般就能过。

被拦下时先记下是哪个操作、参数和理由。不马上重试，也不改写内容、换工具或换会话去做同一件事。什么时候问用户，看不做它流程能不能往下走：

- 任务会话、review 会话、做中途修改的子会话没开成，流程就停在这里：当场照下面的写法问，结束这一轮；用户同意后按原来的内容再开一次，开成了接着往下走。
- 开修旧问题的会话、归档子会话不影响后面的步骤：流程照常往下走，第 5 步做完、给总结时一起问用户一次；中途停下找用户时，总结里只列出来，不另外问，免得和要用户决定的事混在一起；用户说过不合并、流程到这里就结束的，在这次总结里问。

问的写法：

- 正文里说明这几项是被拦下的、理由是什么，逐项写同意后会做什么。开修旧问题的会话写标题、修哪几条，以及它会走完整流程：计划由用户审批，收敛后自动合并 PR、删 PR 分支（用户限制过的照实写）；开其他会话的写标题、它做什么，以及 PR 收敛后会自动合并；归档的写会话标题，以及归档会停掉它、清理它的 worktree。
- 问题只有一个：要不要做被拦下的这几项。有 `mcp__ccd_turn__wrap_up` 的用它的 `ask` 和 `actions` 给出按钮（比如「照做」「先不做」），没有就用 `AskUserQuestion`。
- 用户同意后，按原来的内容各再做一次：开修旧问题的会话照第 3 步「开独立会话修旧问题」的两步做，归档成功的接着照第 5 步第 3、4 小步处理它的 worktree 和分支。只同意一部分的，只做那部分。
- 还是被拦的不再试：开修旧问题的会话给出总结里说的那条命令，开其他会话的停下，请用户加下面的规则后回来说一声「继续」，归档的请用户自己在侧边栏归档。

**提醒用户加允许规则**：这次流程里开会话或归档被自动模式拦过，哪怕用户同意后已经做成，问用户时和第 4 步的总结里都提醒一次（已经加了的不再提醒）：在下面任一级设置的 `permissions.allow` 里加上 `mcp__ccd_session__start_session` 和 `mcp__ccd_session_mgmt__archive_session`（两条都加，不管这次拦的是哪个），以后就不再被拦。代价是在那一级的范围里，自动模式不再检查这两个操作。用户说要加再替用户加，说了加在哪一级就加在哪一级；加之前先读那个文件，并进已有的内容。

| 级别 | 文件 | 生效范围 |
| --- | --- | --- |
| 本地级 | 主 checkout 根目录的 `.claude/settings.local.json` | 自己在这个仓库的所有会话，包括各个 worktree 里的；不要加在 worktree 自己的目录里 |
| 项目级 | 主 checkout 根目录的 `.claude/settings.json` | 这个仓库的所有人。桌面应用的 worktree 会话读的也是主 checkout 这份，加上后自己的会话就生效，不要加在 worktree 自己的目录里；提交并进 base 分支，别人才有 |
| 用户级 | `~/.claude/settings.json` | 自己在所有项目的会话 |

### 中途修改

两种情况：用户要求再改的，和结论是「换个办法」、照定出的改法改的。用户的要求不用改代码的（比如只是问问题）直接回答。要改代码的：

- Codex：当前会话在审查目录里改。先照第 3 步「每轮做什么」第 1 小步同步到最新的 head，再做下面「就地修改」的第 3–5 小步。推送被拒、用户处理完后要重做的，也从同步开始，不涉及切回。
- Claude Code：先判断由当前会话就地改还是开子会话，见下。

改完推送后，都接着做「修改推送后」。

**就地改还是开子会话**（仅 Claude Code）：用户明说了用哪种的照用户的；否则下面几条都成立才就地改，有一条不成立就开子会话：

- 用户说清了改什么，不用先调研、定设计或给计划审批；改动集中在少数几处（大致一两个文件、几十行以内）。换改法要改设计的，一般不算
- 当前会话在 linked worktree 里：`git rev-parse --path-format=absolute --git-dir --git-common-dir` 输出的两行不同（不加 `--path-format=absolute` 时，主 checkout 的子目录里两行写法不同，会误判）。主 checkout 可能正被用户自己用着，不在那里切换
- `git status --porcelain` 没有输出
- 没有子会话正在往 PR 分支推送（review 还在跑的，按开头「流程中途用户提的事」等它回报）

**就地修改**，命令只能用下面写出的形式：

1. `git rev-parse --abbrev-ref HEAD`、`git rev-parse HEAD` 记下当前会话原来所在的分支和提交。
2. `git fetch <remote> refs/heads/<headRefName>`，然后 `git switch --detach FETCH_HEAD`。用 detached HEAD，不切到 PR 分支：PR 分支可能正被任务会话的 worktree 检出，git 会拒绝。
3. 按用户的要求或定出的改法改。项目有测试或校验命令的，改完跑一遍。`git add <改过的文件>`，`git commit`，提交信息说明改了什么。
4. `git push <remote> HEAD:refs/heads/<headRefName>`。推送被拒就停下，把情况和提交 SHA 告诉用户，不要 pull、不要强推，也先不切回：切回后这个提交就只能从 reflog 里找了。用户处理完回来后：要接着改的，从第 2 小步起在远程最新的提交上重做这项修改；放弃的，直接做第 6 小步切回。两种都会离开这个提交，离开前再把它的 SHA 告诉用户一次。
5. 照第 3 步「每轮做什么」的第 5 小步，对照 PR 现在的改动同步 PR 标题和描述。
6. 切回原来的位置：第 1 小步记下的是分支名就 `git switch <分支>`，是 `HEAD`（原来就是 detached）就 `git switch --detach <原提交>`。之后当前会话的工作区照旧不在 PR head 上，第 5 步也照旧不动它。

`git switch`、`git push` 有意不放进免确认列表，执行时会弹权限确认。

推送成功后，记下这次改了什么、推送的提交 SHA，注明是当前会话就地改的，接着照下面「修改推送后」处理。

**开子会话修改**（仅 Claude Code）：再开一个子会话（记进子会话名单），参数照第 3 步，`title` 写 `PR #<number> 中途修改`；`prompt` 沿用第 3 步「每轮做什么」的第 1、4、5、6 小步，把第 2、3 小步换成要做的修改（用户要求的原话照录；换改法的照录改法全文，`background` 里再写上改法涉及的各轮发现：文件、内容、修了没有、没修的理由，并在 `prompt` 里写明照改法改不下去时停下汇报原因，不要自己换别的改法；用户的要求接着当前会话里的讨论，比如「按刚才说的改」，`background` 里照第 1 步写上那段讨论的摘要，`prompt` 里附上第 1 步那条读会话记录的要求，要读的部分改成用户提出这次修改的那段讨论。就地修改时当前会话本来就看得到讨论，不用这些），不跑 `code-review`，但第 3 步里「项目有测试或校验命令的，改完跑一遍」要留着，第 7 小步改为汇报改了什么、推送的提交 SHA、标题和描述改了没有。它回报后照第 3 步「一轮结束后」那一节核对：读完整汇报，确认它推的提交 SHA 都在远程分支上；停下来问问题或推送被拒的，告诉用户，等用户处理完再继续。

**修改推送后**（就地修改推送成功，或子会话修改核对通过）：这些提交还没人 review 过，直接照第 3 步开第 k+1 轮，告诉用户已开。

## 5. 合并并清理

第 4 步的合并条件都满足，或者用户明确要求合并后，直接做，不再问，也不等修旧问题的独立会话：

0. （仅 Claude Code）合并前用 `mcp__ccd_session_mgmt__get_session` 记下名单里每个会话的分支和 worktree 路径：有任务会话时它也绑着这个 PR，一合并就可能被应用自动归档，归档后可能查不到。
1. 合并的是最后核对过的 `<reviewed-oid>`（第 2 步记下的 `headRefOid` 是各轮 review 推送之前的，不能用）。先 `git fetch <remote> refs/heads/<headRefName>` 把它取到本地（后面核对分支要用），再 `gh pr merge <pr-url> --merge --match-head-commit <reviewed-oid>`，仓库不允许 merge commit 被拒时依次换 `--squash`、`--rebase`。PR 的 head 已经不是 `<reviewed-oid>`（核对后又有新提交推上来），或者保护规则不允许时，GitHub 会拒绝合并：按第 4 步「停下找用户」处理。**不要**加 `--delete-branch`：PR 分支可能正被本流程或用户自己的 worktree 检出，gh 删本地分支会失败。合并后用 `gh pr view <pr-url> --json state` 确认是 `MERGED`，不是就把情况告诉用户，停下，不做后面的清理。
2. 归档子会话（仅 Claude Code）：对名单里的会话逐个调用 `mcp__ccd_session_mgmt__archive_session`，`reason` 写「PR #<number> 已合并」。合并后已经被应用自动归档的会话（`get_session` 显示已归档，或归档调用说它已归档）也算归档成功。被自动模式拦下的，照第 4 步「被拦下的操作」处理；还在运行、被固定或正开着而归档失败的，记下来，最后告诉用户。没归档成功的，worktree 和分支都不动。分支和 worktree 路径用第 0 小步记下的。
3. 处理 worktree：
   - Codex：只处理本流程手动新建、已不再使用的（任务的 worktree 和审查目录）。HEAD 在 `<reviewed-oid>` 里（`git merge-base --is-ancestor`）、`git -C "<路径>" status --porcelain --ignored --untracked-files=normal` 没有输出，才从原 checkout 执行 `git worktree remove "<路径>"`。有改动、有被忽略的文件或仍有会话在用的，保留并列进汇报。不强删，不动桌面应用管理的目录。
   - Claude Code：残留的 worktree 由应用管理，不手动删：删了找不回来，也可能删掉应用已经分给别的会话的目录，**不要**用 `git worktree remove`。用 `git worktree list --porcelain` 看归档成功的会话的 worktree 还在不在：还在原分支上的，或者 `git -C <path> status --short` 有输出的，把路径和输出列进汇报，请用户先在应用里确认没有会话在用它，再自己处理；已经是 `detached`、又没有改动的，不用管：多半进了应用的复用池，也可能是子会话同步时自己切的。
4. 删本地分支：只处理本流程新建的，Claude Code 是归档成功的会话的分支，Codex 是任务的 `codex/<任务名>`、并且它的 worktree 已经移除。接手已有 PR 时本地原有的 `<headRefName>` 留到第 7 小步删。`git rev-parse --verify --quiet refs/heads/<分支>` 没有输出的已经不在，跳过。`git merge-base --is-ancestor <分支> <reviewed-oid>` 成立（提交都已在 PR 里），或者换成和 `refs/remotes/<remote>/<baseRefName>` 比成立（review 子会话从 base 开出来、用 detached HEAD 同步的，分支还停在 base 上），才 `git branch -D <分支>`（squash / rebase 合并后 `-d` 会拒绝，所以用 `-D`）；都不成立的说明有没进 PR 的提交，列给用户，问过再删。分支还被某个 worktree 检出时 git 会拒绝删：跳过，列给用户，写明检出它的路径，请用户等那个 worktree 不再用它后自己删。
5. 删远程分支：两种模式一样，不单独问（传递清单里用户说过不删的除外）。下面任一条成立，或者查它的命令报错、查不清，就跳过这一小步，在汇报里写明原因：
   1. `git ls-remote --heads <remote> refs/heads/<headRefName>` 没有输出：仓库开了合并后自动删分支，已经删了。
   2. `gh pr list --repo <owner>/<repo> --base <headRefName> --state all --json number` 有结果（`<owner>/<repo>` 取 PR `url` 里的）：它当过别的 PR 的 base（叠起来的 PR，或 `develop` 这类集成分支），删掉后 GitHub 会改掉或者关掉那些 PR。

   默认分支、保护规则不许删的分支、没有写权限的分支，GitHub 自己会拒绝删，按下面被拒跳过就行；从没当过 base 的长期分支、还有别的 open PR 用它当 head 的分支，是有意接受的风险，不再加检查去认：兜底靠汇报里的恢复命令。

   都不成立才 `git push --force-with-lease=refs/heads/<headRefName>:<reviewed-oid> <remote> --delete refs/heads/<headRefName>`，然后 `git fetch --prune <remote>`。lease 保证合并后又有人推了提交时 git 会拒绝（报 `stale info`），那些提交不会丢。被拒（lease 不符、受保护分支或规则集不许删、没有权限等）就跳过，照实汇报，不去掉 lease、不加 `--force`、不换别的办法重试。
6. 更新本地 base 分支：本地没有 `refs/heads/<baseRefName>`（`git rev-parse --verify --quiet` 没有输出）就跳过，不新建。否则 `git fetch <remote> refs/heads/<baseRefName>`，`git rev-parse FETCH_HEAD` 记作 `<base-new-oid>`，再在 `git worktree list --porcelain` 里找 `branch refs/heads/<baseRefName>` 的那一项：
   - 有：它的路径记作 `<path>`。`git -C <path> status --porcelain --untracked-files=no` 没有输出（没有已跟踪文件的改动）才 `git -C <path> merge --ff-only --no-overwrite-ignore <base-new-oid>`，有输出就跳过。
   - 没有：`git fetch <remote> refs/heads/<baseRefName>:refs/heads/<baseRefName>` 直接更新分支引用。

   不能快进时 git 会拒绝；被拒、报错都只是跳过，不换别的办法绕过去，在汇报里写明原因，以及用户自己怎么处理（在检出它的目录里 `git pull --ff-only <remote> refs/heads/<baseRefName>`）。这一小步不 stash、不 reset、不切分支，不用 `--force`、`+` 开头的 refspec 或 `--update-head-ok`。快进成功的，用 `git rev-parse --short refs/heads/<baseRefName>` 取实际结果写进汇报。
7. 主 checkout 切回 base 分支，删本地的 `<headRefName>`：合并后这个分支已经没用了，直接做，不问用户，也不留给用户自己做（传递清单里用户说过不删分支的只切不删）；主 checkout 里跑着开发服务也照做。主 checkout 是 `git worktree list --porcelain` 列出的第一项，路径记作 `<main-path>`，当前会话在 linked worktree 里时同样处理它。
   - 先切：下面几条都成立才 `git -C "<main-path>" switch --no-overwrite-ignore <baseRefName>`，第 6 小步没能快进也照样切：
     - `git -C "<main-path>" rev-parse --abbrev-ref HEAD` 输出的就是 `<headRefName>`。停在别的分支上的不切
     - 本地有 `refs/heads/<baseRefName>`
     - `git -C "<main-path>" status --porcelain --untracked-files=no` 没有输出。有没提交的改动时不切，免得把改动带到 base 分支上

     git 拒绝切换（比如 base 分支正被别的 worktree 检出、未跟踪的文件会被覆盖）就跳过，不加 `--force`、`--ignore-other-worktrees`，不 stash。
   - 再删（主 checkout 原本就没停在 `<headRefName>` 上的也删）：`git rev-parse --verify --quiet refs/heads/<headRefName>` 没有输出的已经不在，跳过；第 5 小步因为它当过别的 PR 的 base 而保留远程分支的，本地也保留。`git merge-base --is-ancestor refs/heads/<headRefName> <reviewed-oid>` 成立才 `git branch -D <headRefName>`；不成立的说明上面有没进 PR 的提交（比如流程中途在当前会话里提交的小改动），不删，用 `git log --oneline <reviewed-oid>..refs/heads/<headRefName>` 列进汇报。还被某个 worktree 检出时 git 会拒绝删：跳过，在汇报里写明检出它的路径。

只清理这个流程里产生的东西，外加这个 PR 的远程分支和本地分支：不动当前会话自己的 worktree 和分支（base 分支检出在这里时同样按第 6 小步快进，主 checkout 停在 PR 分支上时按第 7 小步切回 base 分支），不动主 checkout 里未提交的改动。

`gh pr merge`、`git branch -D`、`git push … --delete`、`git switch` 和 `git -C …` 有意不放进免确认列表，执行时会弹权限确认。命令只能用上面写出的形式：合并不加 `--admin`，本地只删第 4、7 小步允许的分支，远程只用第 5 小步带 lease 的那条命令删 `<headRefName>`。

最后给用户第 4 步的总结，再用两三句话汇报合并和清理：PR 已用哪种方式合并、归档了哪些会话或移除了哪些 worktree、删了哪些本地分支 / 远程分支（没删的写明原因）、本地 `<baseRefName>` 快进到了哪个提交（短 SHA；它被检出时写出检出它的目录，那里的文件跟着更新了）或为什么跳过、主 checkout 从 `<headRefName>` 切回了 `<baseRefName>` 或停在 `<headRefName>` 上却没切的原因、本地 `<headRefName>` 没删的原因（上面有没进 PR 的提交就列出来），以及哪些没清理成功、为什么。另外逐个列出：第 3 小步保留或列给用户的 worktree（路径、`status` 的输出）；第 4 小步跳过、还在的分支和原因；删掉的远程分支附上恢复命令 `git push <remote> <reviewed-oid>:refs/heads/<headRefName>`（填成实际值），删错了可以照它推回去，被 GitHub 一起关掉的 PR 推回后可以在 PR 页面 Reopen；本地已经没有这个提交时（squash / rebase 合并后被 gc 清掉，或换了个 clone），先 `git fetch <remote> refs/pull/<number>/head`。
