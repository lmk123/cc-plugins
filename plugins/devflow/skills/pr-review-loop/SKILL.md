---
name: pr-review-loop
description: 开子会话按计划完成任务（参数可以是 issue）并开 PR，或者直接拿已有的 PR，再一轮一轮开子会话 code review 并修复（最多三轮，某一轮修了 bug、又不用换个办法时才开下一轮），然后总结各轮发现、建议是否再加一轮，最后经你确认后合并 PR、清理分支和 worktree
argument-hint: "<任务描述 | issue / PR 编号或链接>"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git log:*)
  - Bash(git show:*)
  - Bash(git fetch:*)
  - Bash(git rev-parse:*)
  - Bash(git merge-base --is-ancestor:*)
  - Bash(git worktree list:*)
  - Bash(git ls-remote:*)
  - Bash(git remote -v)
  - Bash(gh pr view:*)
  - Bash(gh pr list:*)
  - Bash(gh pr checks:*)
  - Bash(gh issue view:*)
  - Bash(gh repo view:*)
---

# 子会话完成任务 + 最多三轮 code review + 合并清理

这个 skill 只能在 Claude 桌面应用的 Code 标签页里用：要靠 `mcp__ccd_session__start_session` 开子会话、`mcp__ccd_pr__*` 绑定 PR。这些工具不存在（没加载的先用 ToolSearch 按名字加载，加载后仍然没有）就告诉用户，停下。

参数：`$ARGUMENTS`

参数为空时问用户要做什么任务，拿到的回答就当作参数。参数（包括这样问来的）先按第 0 步判断是任务描述、issue 还是已有的 PR。

用户输入这条命令就是要求：开子会话做任务、开 PR（参数是已有的 PR 时没有这两项）、把 PR 绑定到当前会话、再依次开子会话做 code review 并推送修复（最多三轮，按第 3 步的判断提前结束）。这些都不用再问。**合并 PR 和清理必须等用户在当前会话里看过总结、明确同意后才做**。

整个流程里，当前会话只负责调度和核对，不自己改代码，不替用户回答子会话里的问题。

**子会话名单**：这个流程里开过的每个子会话（任务会话、各轮 review 会话、第 4 步按用户要求修改的会话），开出来就把会话 id、name、标题记进名单。第 4 步的总结和第 5 步的归档、清理都以这份名单为准，不要只算任务会话和第 3 步自己开的那几轮 review 会话：用户在第 4 步要求加的轮次也在里面。PR 模式没有任务会话，名单从空开始。

**唤醒不一定会来**：子会话结束一轮时，应用通常会用 `<side-sessions-event>` 唤醒当前会话，但有时不会：比如那一轮是用户自己在子会话里推动的（回答问题、对计划提意见后它接着干完），或者已经连续被唤醒了很多次、中间没有用户消息。所以每次说「结束这一轮，等它回报」时，都顺带告诉用户：子会话做完后这里要是没有自动继续，回来说一声「继续」就行。之后不管是被唤醒还是用户来说「继续」，都先查清正在等的那个子会话的实际进度（`mcp__ccd_session_mgmt__get_session` 看状态，`mcp__ccd_session_mgmt__list_events` 看它最后的汇报，`mcp__ccd_pr__get_status` 看 PR），再按下面对应的步骤往下走。

## 0. 判断参数是任务描述、issue 还是 PR

参数去掉首尾空白后，**整个**是下面之一时按编号处理，否则一律当任务描述，直接到第 1 步：

- `42` 或 `#42`
- `<owner>/<repo>#42`
- 当前仓库的 issue / PR 链接：`https://<主机>/<owner>/<repo>/issues/<n>` 或 `…/pull/<n>`，后面可以带 `/files`、`#issuecomment-…` 之类

下面的 `<n>` 一律指不带 `#` 的纯数字，`Closes #<n>` 这类地方才不会拼出 `##42`。

先定下要查的仓库，记作 `<repo-ref>`：写成 `<owner>/<repo>`，主机不是 `github.com` 时写成 `<主机>/<owner>/<repo>`。本步里的 `<owner>/<repo>` 只指 owner 和仓库名，不带主机：

- 链接：取链接里的主机和 `<owner>/<repo>`，它必须和 `git remote -v` 里某个远程的 URL 对得上（不区分 SSH / HTTPS 写法，忽略末尾的 `.git`）。对不上就告诉用户这不是当前仓库的 issue / PR，停下。只有主机对不上、`<owner>/<repo>` 对得上时（比如远程用了 `~/.ssh/config` 里的主机别名，写成 `git@github-work:<owner>/<repo>.git`），问用户是不是同一个仓库，确认了再按链接里的主机往下做。
- `<owner>/<repo>#<n>`：在 `git remote -v` 里找 `<owner>/<repo>` 对得上的远程。远程是 HTTPS 写法，或主机就是 `github.com`，主机就取它的；SSH 写法且主机不是 `github.com` 时，光看 URL 分不出是 `~/.ssh/config` 里的主机别名还是真的 GitHub Enterprise 主机，问用户 issue / PR 在哪个主机上。找不到就告诉用户这不是当前仓库的 issue / PR，停下。
- 纯编号：`gh repo view --json nameWithOwner,url` 取 gh 认定的默认仓库（任务会话的 `gh pr create` 也会开到这个仓库）。报错（比如 fork 里还没设默认仓库）就把报错告诉用户，请用户改给完整链接，停下。拿到后告诉用户一句按哪个仓库的 #n 处理，fork 场景下用户能看出是不是自己要的那个。

链接里写的是 `/issues/` 还是 `/pull/` 不作数（GitHub 上 issue 和 PR 共用编号，PR 的 `/issues/<n>` 也能打开），一律按下面查。**必须先查 PR**：`gh issue view` 对 PR 号也会成功，把 PR 当成 issue 返回，先查 issue 就分不出来。

1. `gh pr view <n> --repo <repo-ref> --json number,url,state,title,body`：
   - 成功，`state` 是 `OPEN`：是开着的 PR，进入 **PR 模式**。把返回的 `url` 记作 `<pr-url>`，跳过第 1 步，直接从第 2 步开始。
   - 成功，`state` 是 `CLOSED` 或 `MERGED`：告诉用户这个 PR 已关闭 / 已合并（带上链接），停下。
   - 报错 `Could not resolve to a PullRequest with the number of <n>`：不是 PR，接着查第 2 条。
   - 其他报错（网络、认证、没有权限等）：把报错原样告诉用户，停下，不要往下猜。
2. `gh issue view <n> --repo <repo-ref> --json number,url,state,title,body`：
   - 成功：是 issue，进入 **issue 模式**，把返回的 `url` 记作 `<issue-url>`，按第 1 步开任务会话。`state` 是 `CLOSED` 时先告诉用户这个 issue 已关闭，问是否仍要做，用户说要做再开。
   - 报错 `Could not resolve to an issue or pull request with the number of <n>`：告诉用户 `<repo-ref>` 里没有 #n，停下。
   - 其他报错：同上，原样告诉用户，停下。

## 1. 开任务子会话

调用 `mcp__ccd_session__start_session`：

- `initiation: "user_asked"`、`context: "fresh"`、`use_worktree: true`、`permission_mode: "plan"`、`wake_when_done: true`
- `title`：概括任务，60 字以内（issue 模式用 issue 标题概括）
- `prompt`：任务原文（参数原文；参数是问来的就用用户的回答；issue 模式换成「完成 GitHub issue <issue-url>」，后面附上 issue 的标题和正文原文，并说明讨论需要时用 `gh issue view <issue-url> --comments` 看），加上下面这些要求：
  - 你在计划模式下启动。先调研、写计划，用 ExitPlanMode 交给用户审批；用户同意后再动手。
  - 做完后自己提交、推送当前分支，用 `gh pr create` 开 PR，标题和描述按仓库已有 PR 的风格写，描述要对应最终的改动。
  - （仅 issue 模式）用 `gh pr create --repo <repo-ref>` 把 PR 开到 issue 所在的仓库（不带 `--repo` 会开到 gh 的默认仓库，fork 里可能不是 issue 所在的那个，`Closes` 就不生效），PR 描述里写上 `Closes #<n>` 关联这个 issue。写进 prompt 时 `<issue-url>`、`<repo-ref>`、`<n>` 都填成实际值。
  - 不要开启 PR 的 Auto-fix 或自动合并，不要合并 PR。之后会有别的会话来做 code review。
  - 最后一句话写出 PR 链接。
- `background`：这个会话之外它看不到的东西：用户在当前会话里此前说过的、和任务相关的背景、约束、已做的决定。没有就写明「无额外背景，任务以 prompt 为准」，并说明它是 `/devflow:pr-review-loop` 流程的第一步：它开出 PR 后，会有新会话依次对这个 PR 做几轮 code review（默认最多三轮，按每轮结果可能提前结束）并往 PR 分支推送修复，最后由用户确认合并。`background` 至少要 80 个字符，太短会被 `start_session` 拒绝。

记下返回的会话 id 和 name（记进子会话名单）。告诉用户：任务会话已开（用 `[标题](#<会话 id>)` 链接），去那里审批计划；然后结束这一轮，等它回报。

## 2. 等 PR 出来，绑定到当前会话

**PR 模式**（第 0 步认出是开着的 PR）没有任务会话可等，不走下面的唤醒流程，按这个顺序做（找远程放在最前面，缺远程时还没碰过 PR 的任何设置）：

1. 先做本节末尾的记录 PR 信息、找远程。找不到远程就停下，这时还没碰过 PR 的任何设置。
2. 对 `<pr-url>` 做下面唤醒流程第 3 小步的绑定。绑定被拒或失败（比如 PR 所在仓库不是这个 checkout 的 origin、也没被用户的会话绑过，应用不认；或者用户在审批时拒绝）就把原因告诉用户，停下，不开 review：后面的 `get_status`、`set_monitor` 都要靠绑定。
3. 做唤醒流程的第 4、5 小步，但第 4 小步只查当前会话的 `auto_fix`、`auto_merge`。开第 1 轮 review 时顺带告诉用户一句：这个 PR 要是还在别的会话里开着 Auto-fix 或自动合并，请去那里关掉，免得和 review 抢着改，或者 review 没做完、用户没确认就被合并（当前会话查不到别的会话的设置）。
4. 已有的 PR 还可能早在 GitHub 上开了自动合并（网页上或 `gh pr merge --auto` 开的，各会话的 `auto_merge` 未必反映），review 推送后 CI 一过就会被合并：用 `gh pr view <pr-url> --json autoMergeRequest` 查，不是 `null` 就用 `gh pr merge <pr-url> --disable-auto` 关掉（会弹权限确认），关不掉就告诉用户，停下，不开 review。

任务会话每结束一轮，应用会用 `<side-sessions-event>` 唤醒当前会话。每次被唤醒：

1. 用 `mcp__ccd_pr__get_status`（`session_id` 填任务会话的 id）查它绑定的 PR。查不到时再看它的分支（`mcp__ccd_session_mgmt__get_session` 里有）：`gh pr list --head <分支> --state open --json number,url`。
2. 还没有 PR：说明它停在等用户（审批计划、回答问题）或者还没做完。告诉用户一句它在等什么、去哪里处理，结束这一轮。不要替用户回答它。
3. 有 PR：调用 `mcp__ccd_pr__bind_pr` 绑定到当前会话。绑定后**不要**开启 Auto-fix 或自动合并：后面各轮 review 会往 PR 分支推送，Auto-fix 会和它们抢着改。
4. 确认它们确实关着：用 `mcp__ccd_pr__get_status` 分别查当前会话（`session_id` 不填）和任务会话，看 `auto_fix`、`auto_merge`。当前会话的 `auto_fix` 开着就用 `mcp__ccd_pr__set_monitor`（`auto_fix: false`，带上 PR 的 `url`）关掉；任一处 `auto_merge` 开着就用 `mcp__ccd_pr__set_auto_merge`（`enabled: false`，带上 PR 的 `url`）关掉。任务会话的 `auto_fix` 开着，当前会话关不了它：告诉用户去任务会话里把 Auto-fix 关掉，结束这一轮，等用户说关好了再开第 1 轮 review。
5. 同时看当前会话的 `auto_archive_on_close`：开着就用 `mcp__ccd_pr__set_monitor`（`auto_archive_on_close: false`）关掉。它开着的话，第 5 步一合并 PR，应用就会把当前会话归档，后面的清理都做不了。任务会话的 `auto_archive_on_close` 当前会话改不了，不用管，第 5 步会处理它被自动归档的情况。

PR 的完整链接记作 `<pr-url>`（`get_status` 或 `gh pr list` 的结果里有）。之后所有 `gh pr` 命令都用 `<pr-url>` 指定 PR，不要只写 PR 号：只写号时 gh 会到它认定的默认仓库里找，fork 场景下可能找到 fork 里同号的另一个 PR，后面读到的 head、合并的 PR 就都错了。

用 `gh pr view <pr-url> --json number,url,headRefName,headRefOid,headRepository,baseRefName` 记下 PR 的信息，再对照 `git remote -v` 找出两个远程：URL 指向 head 仓库（`headRepository`）的记作 `<head-remote>`，指向 PR 目标仓库（`url` 里的 `<owner>/<repo>`）的记作 `<base-remote>`。同仓库 PR 两者通常都是 `origin`。比对 URL 时不区分 SSH / HTTPS 写法，忽略末尾的 `.git`。任一个找不到：告诉用户缺哪个 `<owner>/<repo>` 的远程（PR 模式接手别人 fork 发来的 PR 时常见，用户 `git remote add` 加上后重新运行即可），停下，不要拿别的远程凑数。后面 fetch、push、`ls-remote` PR 分支和 base 分支都写全 `refs/heads/`：只写分支名时，远程有同名 tag 会先匹配到 tag（push 会因为同时匹配到分支和 tag 被拒，分支已删时 `push --delete` 会删掉 tag），`ls-remote` 还会按结尾匹配到 `<前缀>/<分支名>` 这样的别的分支。

## 3. code review（最多三轮）

一轮一轮来，**上一轮的子会话推送完、回报之后才开下一轮**：每轮都要在上一轮推上去的代码上 review。每轮开一个新会话，保证 review 不受前几轮上下文影响。

第 k 轮（k 从 1 数起，最多做到 3，要不要提前结束见下面「review 会话回报后」；用户在第 4 步要求加轮时接着往下数）调用 `mcp__ccd_session__start_session`：

- `initiation: "user_asked"`、`context: "fresh"`、`use_worktree: true`、`wake_when_done: true`；`permission_mode` 不填（继承当前会话）
- `source_branch`：PR 的 `headRefName`（本地有这个分支时才填，没有就不填）
- `title`：`PR #<number> 第 k 轮 code review`
- `prompt`：写清下面的步骤，PR 号、`<pr-url>`、`<head-remote>`、`headRefName`、`<base-remote>`、`baseRefName` 都填成实际值，prompt 里不留任何尖括号占位符：

  1. 先同步到 PR 远程分支的最新提交：确认 `git status --porcelain` 为空（新 worktree 应该是空的，不空就停下汇报），然后 `git fetch <head-remote> refs/heads/<headRefName>`、`git reset --hard FETCH_HEAD`。
  2. 用 Skill 工具调用 `code-review`，参数填 PR 号，review 这个 PR。不要带 `--comment`，不要往 PR 上发评论。
  3. 修复所有发现。某条发现核实后确定是误报，或者照改会弄坏别的东西，就不改，但要在汇报里写明理由。项目有测试或校验命令的，改完跑一遍。
  4. 有改动就提交（提交信息说明修了什么），然后 `git push <head-remote> HEAD:refs/heads/<headRefName>`。推送被拒就停下汇报，不要 pull、不要强推。没有任何改动就不用提交和推送。
  5. 看整个 PR 现在的改动（`git fetch <base-remote> refs/heads/<baseRefName>` 后 `git diff --stat FETCH_HEAD...HEAD`，挑有分量的文件细看），和 PR 当前的标题、描述（`gh pr view <pr-url> --json title,body`）逐条对照。有过时的地方就直接用 `gh pr edit <pr-url> [--title …] --body-file - <<'PR_BODY_EOF'` 改写：在原处改写过时的句子，让描述读起来就像对着最终改动写的；不要在末尾追加「更新」「后续改动」之类的段落，不要用删除线；仍然准确的部分（包括结构、关联 issue、署名行）原样保留。标题只在概括范围确实变了时才改。
  6. 不要合并 PR，不要开 Auto-fix，不要开新 PR。用 `gh pr` 命令时一律用 PR 链接指定 PR，不要只写 PR 号。
  7. 最后汇报：review 出几条发现，每条一句话，写明严重程度（会导致错误行为的 bug，还是小问题、风格；bug 出在 PR 没改过的代码里、原本就有的，标明「PR 之外的旧问题」）、在哪个文件的哪个函数或哪段逻辑、修了没有（没修的写理由，核实是误报的标明「误报」）；用 `git show` 对照 background 里列出的提交，确认问题是那些提交造成的（提交之前没有这个问题），是前几轮 review 修复的提交造成的标明「前几轮修复引入」，是按用户要求修改的提交造成的标明「按用户要求修改引入」，只是落在那些提交改过的行上、原本就有的都不算。再写推送的提交 SHA（没推就写「无改动」）、标题和描述改了没有。

- `background`：说明这是 `/devflow:pr-review-loop` 流程的第 k 轮 review（默认最多三轮，按每轮结果可能提前结束，之后由用户决定要不要加轮），PR 是做什么的（一两句话；PR 模式按 PR 的标题和描述概括），前几轮各修了什么、推送的提交 SHA，第 4 步按用户要求修改的会话改了什么、推送的提交 SHA 也写上，并注明是按用户要求修改的（第 1 轮写「无」）。至少 80 个字符。

开完把它记进子会话名单，告诉用户第 k 轮已开，结束这一轮等它回报。

**review 会话回报后**：

- 回报只会带来它最终汇报的前 400 字左右。用 `mcp__ccd_session_mgmt__list_events` 读它完整的最终汇报，再 `git fetch <head-remote> refs/heads/<headRefName>`，对它说推了的每个提交 SHA 跑 `git merge-base --is-ancestor <SHA> FETCH_HEAD`，核对它们确实在远程分支上（比对的是 `FETCH_HEAD`，不是当前会话自己的 HEAD）。
- 它停下来问用户问题，或者推送被拒：把情况告诉用户，结束这一轮，等用户处理完再继续，不要跳过这一轮。
- 正常完成：记下这一轮的结果（每条发现的严重程度、文件、出在哪个函数或哪段逻辑、修了没有、是否 PR 之外的旧问题、是否前几轮修复引入或按用户要求修改引入、是否误报，下面的判断和第 4 步要用），再决定开不开下一轮：拿到这一轮为止的各轮，按第 4 步「review 收敛情况和建议」里给建议的顺序判断，是「再来一轮 review」（这一轮修了会导致错误行为的 bug）且这不是第 3 轮，就开下一轮；其余情况都到第 4 步，即「可以合并」（这一轮没有这类 bug，只有小问题、风格、误报或没修的 PR 之外的旧问题，修了小问题也一样）、「换个办法」，或者第 3 轮已经做完。前两种提前结束，不做满三轮：没有 bug 时再开一轮多半只挑细节，「换个办法」时再开一轮多半还是一轮修一点。用户在第 4 步要求加的轮次做完后，不做这个判断，直接到第 4 步。

如果应用拒绝在被唤醒的这一轮里开新会话（结果里会说），就改用 `initiation: "own_initiative"` 提出同样的会话卡片，请用户点一下启动。其他参数照旧，但要去掉 `wake_when_done`：它不能和 `own_initiative` 一起用，带上会被拒绝。用户点卡片启动的会话，结束一轮时应用不一定会唤醒当前会话。所以提出卡片后就结束这一轮，并告诉用户：点卡片启动它，等它做完后回到这里说一声「继续」。

## 4. 总结，等用户确认

第 3 步的 review 结束后（提前结束或做满三轮，以及用户要求加的轮次做完后），在当前会话里给用户一份总结：

- PR 链接、最终标题；PR 做了什么（几句话）
- PR 现在的 head：`gh pr view <pr-url> --json headRefOid`，记作 `<confirmed-oid>`，在总结里写出它的短 SHA。用户确认的就是合并这个提交
- 每一轮：发现几条（会导致错误行为的 bug 几条、其中 PR 之外的旧问题几条、前几轮修复引入几条、按用户要求修改引入几条，小问题和风格几条、误报几条）、修了什么、没修的和理由、有没有改标题或描述
- 第 3 步没做满三轮的：写明在第几轮后、因为什么提前结束。是因为没有会导致错误行为的 bug 提前结束、之后用户也还没要求加过轮次的，再提醒一句：PR 改动大时可以选再来一轮 review，让新会话再独立看一遍。因为「换个办法」提前结束的不加这句，它和「先别加轮」的建议矛盾
- 按用户要求修改的会话（有的话）：改了什么、推送的提交 SHA，以及这些提交之后有没有再 review 过
- **review 收敛情况和建议**。每轮都有新发现很常见，光看「还有发现」判断不了要不要继续，要把各轮放在一起看，下面三点各用一两句话回答（只做了一轮时，趋势和热点无从比较，写「只做了 1 轮」即可）。下面说的「bug」都只算 PR 改动带来的，PR 之外的旧问题单独提，不影响收敛判断（修它们的提交例外，见建议第 2 条）：
  - 趋势：每轮的发现数、尤其是会导致错误行为的 bug 数，是不是在往下走；最后一轮还有没有这类 bug
  - 来源：后面几轮的发现主要是前几轮修复引入的（修一处带出一处）、按用户要求修改引入的、一直就在但前几轮没看到的，还是越挑越细的小问题；误报占多少
  - 热点：最后一轮找到的会导致错误行为的 bug，有没有和前面某一轮的出在同一个函数、同一段逻辑或同一类问题（比如并发、边界条件、错误处理）上。只算这类 bug，按用户要求修改引入的（出自新改动）、小问题、风格、误报都不算；只是落在同一个文件里不算（PR 只改一两个文件时，每轮的发现都在同一个文件里）

  然后给一个明确的建议，附一句依据。趋势和来源只用来写依据、帮用户判断，不参与下面的选择。最后一轮 review 之后又推了按用户要求修改的提交时，直接建议**再来一轮 review**：这些改动还没人 review 过，前几轮的结论也未必还成立（用户可能正是按第 1 条改了设计）。否则按下面的顺序逐条判断，取第一个成立的：
  1. **先别加轮，换个办法**：有上面说的热点；或者最后一轮有确认是真 bug、却没修的（比如照改会弄坏别的东西）。再 review 多半还是一轮修一点，问题可能在设计或 PR 范围上。写清是哪一处，再自己拿出改法，不要只让用户亲自去看、自己想办法：先 `git fetch <head-remote> refs/heads/<headRefName>`（`<confirmed-oid>` 是总结时现查的，上一轮核对之后又有推送时，本地还没有这个提交），再用 `git show <confirmed-oid>:<文件路径>` 读那块代码（当前会话的工作区不在 PR head 上，本地就算有 PR 分支也不会跟着各轮推送更新），对照各轮在那里的发现（包括没修的），给出一个具体的改法，写明改哪个函数、改成什么结构（比如把几处各自打补丁的判断合成一处）、能一并解决哪几轮的哪些发现、代价和风险；问题在 PR 范围上的，写明拆成哪几个 PR、各含哪些改动
  2. **再来一轮 review**：最后一轮还修了会导致错误行为的 bug（PR 之外的旧问题也算：修它的提交同样是没 review 过的新代码）
  3. **可以合并**：以上都不成立，即最后一轮没有会导致错误行为的 bug，剩下的是小问题、风格、误报或没修的 PR 之外的旧问题
- CI 状态（`mcp__ccd_pr__get_status`，必要时 `gh pr checks <pr-url>`）、能否合并；CI 失败或有冲突要标出来。PR 还是草稿（`gh pr view <pr-url> --json isDraft`，PR 模式接手的 PR 可能是）也要标出来：草稿合并不了，请用户先在 PR 页面标为 Ready for review 再确认
- 确认后将要做的事，逐项列出：
  - 用哪种方式合并：`gh repo view <owner>/<repo> --json mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed` 看 PR 目标仓库允许什么（`<owner>/<repo>` 取 PR `url` 里的，不要省略：省略时 gh 查的是它认定的默认仓库，fork 场景下可能是 fork；主机不是 `github.com` 时写成 `<主机>/<owner>/<repo>`，否则 gh 会去默认主机上查），优先用 merge commit，不允许再依次用 squash、rebase
  - 要归档的子会话（子会话名单里的全部会话）。归档后还留在磁盘上的 worktree：detached HEAD 不在 PR 里的（应用保留了也一样），不删，列给用户；其余应用因为有未提交改动保留下来的，经应用弹卡片让用户再确认一次后删掉（里面被 git 忽略的文件，如 `.env`、依赖目录、构建产物，也会一起永久删掉）；其余有未提交改动的（应用没保留，或查不到应用保留了哪些），不删，连同改动列给用户；其余干净的不手动删，交给应用复用或回收，应用没收走的会留在磁盘上，要用户自己删
  - 要删除的本地分支（各子会话的分支，名字用 `mcp__ccd_session_mgmt__get_session` 查；还被 worktree 检出的、有不在 PR 里的提交的先不删，列给用户）、要删除的远程分支 `<head-remote>/<headRefName>`：两种模式都先按第 5 步第 5 小步的第 2 到 5 条查一遍，会跳过的写「不删」和原因，会删的写出完整的分支名，用户确认时说了不删就不删。PR 模式下这个分支不是本流程建的，也一样算在「确认合并并清理」里，不单独问
  - 把本地 `<baseRefName>` 快进到 `<base-remote>` 上的最新提交：只在本地有这个分支、能快进、它最多被一个 worktree 检出、且那个 worktree 没有已跟踪文件的改动时做，否则跳过并说明原因。它被检出时（写出检出它的目录，通常是主 checkout），那个目录里的文件会跟着更新

然后问用户是确认合并并清理、再来一轮 review，还是要求修改；建议是「换个办法」且给的是改设计的改法时，把「按建议的改法修改」作为第一个选项。**用户明确同意合并之前什么都不做**。用户要再来一轮 review 的，照第 3 步开第 k+1 轮（k 接着前面的轮次往下数，`background` 照样带上前面所有轮次的修复，以及按用户要求修改的会话推送的提交），它回报并核对通过后，重新给这份总结，收敛情况和建议都把新一轮算进去，重新取 `<confirmed-oid>`。用户要求再改的，按要求处理：需要改代码就再开一个子会话（记进子会话名单），参数照第 3 步，`title` 写 `PR #<number> 按用户要求修改`；`prompt` 沿用第 3 步的第 1、4、5、6 步，把第 2、3 步换成用户要求的修改（原话照录；用户选的是按建议的改法修改的，照录总结里那段改法全文，`background` 里再写上改法涉及的各轮发现：文件、内容、修了没有、没修的理由），不跑 `code-review`，但第 3 步里「项目有测试或校验命令的，改完跑一遍」要留着，第 7 步改为汇报改了什么、推送的提交 SHA、标题和描述改了没有。它回报后照第 3 步「review 会话回报后」那一节核对：读完整汇报，确认它推的提交 SHA 都在远程分支上；停下来问问题或推送被拒的，告诉用户，等用户处理完再继续。核对通过后重新给总结（重新取 `<confirmed-oid>`）。

## 5. 合并并清理

用户确认后：

0. 合并前先做两件事。一是用 `mcp__ccd_pr__get_status` 再看一次当前会话的 `auto_archive_on_close`，开着就照第 2 步关掉，关不掉就告诉用户，停下，不要合并。二是用 `mcp__ccd_session_mgmt__get_session` 记下名单里每个会话的分支和 worktree 路径：有任务会话时它也绑着这个 PR，一合并就可能被应用自动归档，归档后可能查不到。
1. 合并的提交是第 4 步总结里写出的 `<confirmed-oid>`（「2. 等 PR 出来」那一节记下的 `headRefOid` 是各轮 review 推送之前的，已经过时，不能用）。先再查一次 `gh pr view <pr-url> --json headRefOid`：和 `<confirmed-oid>` 不一样，说明用户看过总结后又有新提交推上来，不要合并，告诉用户，重新给第 4 步的总结。一样就 `git fetch <head-remote> refs/heads/<headRefName>` 把它取到本地，然后合并：`gh pr merge <pr-url> --merge --match-head-commit <confirmed-oid>`（或第 4 步定下的 `--squash` / `--rebase`）。`--match-head-commit` 保证合并期间 head 又变了时 GitHub 会拒绝，不会合进用户没看过的提交；被拒就照上面的「不一样」处理。**不要**加 `--delete-branch`：PR 分支可能正被任务会话或用户自己的 worktree 检出，gh 删本地分支会失败。合并后用 `gh pr view <pr-url> --json state` 确认是 `MERGED`。不是 `MERGED` 时都停下，不做后面的清理：`gh pr merge` 报了错，就把报错告诉用户；没报错却仍是 `OPEN`，通常是仓库开了 merge queue，PR 只是进了合并队列（`mcp__ccd_pr__get_status` 可以看它在不在队列里、为什么离开队列），告诉用户 PR 还没真正合并，等它合并后回来说一声「继续」，那时确认 `MERGED` 再从第 2 小步往下做；它被移出队列没合并的，告诉用户原因，重新给第 4 步的总结。
2. 归档子会话：对名单里的会话逐个调用 `mcp__ccd_session_mgmt__archive_session`，`reason` 写「PR #<number> 已合并」。合并后已经被应用自动归档的会话（`get_session` 显示已归档，或归档调用说它已归档）也算归档成功，照常走下面的清理。某个会话还在运行、被固定或正开着而归档失败的，记下来，最后告诉用户。分支和 worktree 路径用第 0 小步记下的。
3. 处理残留 worktree：**只处理归档成功的会话**。归档失败的会话还活着，它的 worktree 和分支（第 4 小步）一律不动，只在最后的汇报里列出来，说明原因，请用户处理完再说。对归档成功的会话，用 `git worktree list --porcelain` 看它们的 worktree 是否还在。还在的，这个流程只删应用因为有未提交改动保留下来的那种，而且要经应用弹卡片让用户再确认；其余的一律不手动删：应用不提供「某个路径在不在复用池里、有没有分给新会话」，手动删可能和应用抢，甚至删掉别的会话正在用的目录。对每个还在的 worktree 按下面的顺序看，取第一个成立的（下面的 `status --short` 都指 `git -C <path> status --short --untracked-files=normal`。`--untracked-files=normal` 不能省：用户配置了 `status.showUntrackedFiles=no` 时，省掉它就看不到未跟踪文件，列给用户的改动会漏掉它们，只有未跟踪文件的 worktree 也会被第 4 条当成干净的）：
   1. detached HEAD 不在 PR 里：它那一项标着 `detached` 的，用 `git merge-base --is-ancestor <它的 HEAD> <confirmed-oid>` 确认 HEAD 已在 PR 里。不成立就说明 detached HEAD 上可能有不在任何分支上的提交，删掉 worktree 后再也找不回来：不删，留给用户。这一条对每个还在的 worktree 都要查，排在最前面：应用保留了它，或者 `get_storage_usage` 用不了时也一样。
   2. 应用保留了它：用 `mcp__ccd_host__get_storage_usage`（`refresh: true`；没加载的先用 ToolSearch 按名字加载）看 `code.worktrees`，`kept_after_archive` 里有这个会话、这个 worktree 的那一行的，是应用因为有未提交改动保留下来的（一行对应一个保留的 worktree，会话开在几个文件夹上时会有几行，只对上会话不够；行里的文件夹是会话打开的文件夹，即这个 worktree 所属的仓库目录，不一定是 worktree 自己的路径，按会话 id 加这个仓库目录对上那一行，不要拿 worktree 路径去比）。不管 `status --short` 有没有输出，都先在对话里列出会话、worktree 路径和 `status --short` 的输出（卡片上只有改动数，用户要靠这份清单判断改动还要不要），再调用 `mcp__ccd_host__discard_kept_worktree`（`session_id` 填它的会话 id，`folder` 填那一行的文件夹：不填会删掉这个会话保留的全部 worktree，连第 1 条留给用户的也一起删；没加载的先用 ToolSearch 按名字加载）。应用会弹卡片让用户再确认一次。用户在卡片上拒绝、应用拒绝或 `discard_kept_worktree` 加载不到的，留给用户。`get_storage_usage` 加载不到，或当前会话跑在 SSH / WSL 上（它只统计本机）时，没法知道应用保留了哪些，这一条一律不成立，接着看第 3 条。
   3. 有未提交改动：`status --short` 有输出（应用没保留它，或者没法知道应用保留了哪些），或者命令报错（比如目录已经不在）：不删，留给用户。
   4. 其余的：干净，HEAD 在原分支上或已确认在 PR 里。不删，交给应用复用或回收，不算没清理成功。

   留给用户的：worktree 留着，把路径、原因和 `status --short` 的输出（报错的写报错）列在汇报里，请用户自己处理，并提醒一句：应用可能已经把这个路径分给了新会话（复用池里的目录沿用原路径；比如任务会话合并时就被自动归档，到这一步已经过了一阵），那时里面的改动和提交是新会话的，处理前先在应用里确认没有会话在用它，它现在检出的分支已经不是第 0 小步记下的那个时尤其要确认。**不要**改用 `git worktree remove`（包括 `--force`、`-f -f`）、`git worktree unlock` 删掉或绕过去。交给应用的：汇报里列出路径，说明应用会复用或回收、没收走的要用户自己删，附上核对用的命令 `git worktree list`：已经切成 `detached` 的多半在应用的复用池里，不用管；过一阵还在原分支上、应用里也没有会话在用的，才是应用没收走的残留。这两种 worktree 还在原分支上的，分支由第 4 小步跳过并列出。
   经 `discard_kept_worktree` 删掉的 worktree 里被 git 忽略的文件（依赖目录、构建产物、`.env` 等）也一起删掉了，汇报时提一句。
4. 删本地分支：只处理归档成功的会话的分支。每个分支先用 `git rev-parse --verify --quiet refs/heads/<分支>` 看还在不在，不在了就跳过。还在的依次确认两件事：一是 `git worktree list --porcelain` 里已经没有哪一项是 `branch refs/heads/<分支>`（第 3 小步留给用户或交给应用的 worktree 还在原分支上时会检出它）；二是 `git merge-base --is-ancestor <分支> <confirmed-oid>` 成立，即它的提交都已在 PR 里。都满足才 `git branch -D <分支>`（squash / rebase 合并后 `-d` 会拒绝，所以用 `-D`）。还被检出的跳过，列给用户，写明检出它的路径，请用户等那个 worktree 删掉或不再检出它后自己删，删前先 `git merge-base --is-ancestor <分支> <confirmed-oid>` 确认（把实际的分支名和 SHA 填进命令再给用户）；有不在 PR 里的提交的，说明它有没进 PR 的提交，列给用户，问过再删。只把这一步实际跳过、还在的分支写进给用户的指引，已经删掉的不要再让用户删。
5. 删远程分支：两种模式一样，用户确认合并并清理就包括这一步，不再单独问（用户确认时说了不删的、第 4 步总结里写了「不删」的除外）。下面五条两种模式都要依次看，主要是为 PR 模式设的底线：那时这个分支不是本流程建的，可能是 `develop` 这类长期分支或别人 fork 里的分支。任一条成立，或者查它的命令报错、查不清，就跳过这一小步，在汇报里写明原因（`<head-repo>` 是 PR 的 `headRepository.nameWithOwner`，主机不是 `github.com` 时写成 `<主机>/<owner>/<repo>`；`<PR 目标仓库>` 的写法同第 4 步查合并方式时的 `<owner>/<repo>`）：
   1. `git ls-remote --heads <head-remote> refs/heads/<headRefName>` 没有输出：仓库开了合并后自动删分支，已经删了。有输出但 SHA 不是 `<confirmed-oid>`：合并后又有人往这个分支推了提交，删了会丢。
   2. `gh repo view <head-repo> --json defaultBranchRef,viewerPermission,parent` 里 `defaultBranchRef.name` 就是 `<headRefName>`：它是 head 仓库的默认分支（比如 `main` 合进 `production` 的 PR，或别人 fork 的 `main` 发来的 PR），GitHub 也会拒绝删。
   3. 同一条命令的 `viewerPermission` 不是 `ADMIN`、`MAINTAIN`、`WRITE`：对 head 仓库没有写权限，是别人 fork 里的分支，归作者管，PR 允许维护者推送也不删。
   4. `gh pr list --repo <head-repo> --base <headRefName> --state all --json number,state,url` 有结果：它当过别的 PR 的 base。其中有 open 的（叠起来的 PR，或者有 PR 指向它的长期分支），删掉后 GitHub 会把那些 PR 的 base 改成本 PR 的 base（文档写的合并后删 head 分支的行为；`git push --delete` 删的没写明，也可能直接关掉），它们就不再合进原来的分支；只有已合并、已关闭的，也说明它是 `develop` 这类集成分支。
   5. `gh pr list --repo <PR 目标仓库> --head <headRefName> --state open --json number,url` 有本 PR 以外的结果：还有别的 open PR 用它当 head（比如同一个修复分支既发到 `main` 又发到 `release/1.2` 做 backport），删掉 GitHub 会把这些 PR 一起关掉。用它当 head 的 PR 也可能开在 `<head-repo>` 自己或它的上游里（比如 PR 开在 fork 内部，同一个分支又往上游发了 PR），所以再用 `--repo <head-repo>`、`--repo <上游>` 各查一次，和已经查过的仓库相同的不再查：`<上游>` 取第 2 条命令里的 `parent`，写成 `<parent.owner.login>/<parent.name>`（主机同 `<head-repo>`），是 `null` 就没有上游、不用查。只看有没有本 PR 以外的结果（所以默认最多返回 30 条也不影响），不按 owner 筛：别的 fork 里同名分支的 PR 也会命中，结果只是不删。

   从没当过 PR 的 base、也没设保护的长期分支（比如直接往 `develop` 推、只从它往 `main` 发 PR 的仓库）这几条认不出，有意不再加检查去认（按 head 查历史上的 PR 会碰上截断、漏查 fork）：受保护的分支 GitHub 一般会拒绝删（分支保护开了允许删除、或规则集让你绕过时不会），第 4 步总结写出了完整分支名、用户可以说不删，删错了还有汇报里的恢复命令。

   都不成立才 `git push --force-with-lease=refs/heads/<headRefName>:<confirmed-oid> <head-remote> --delete refs/heads/<headRefName>`，然后 `git fetch --prune <head-remote>`。lease 保证查完到删之间又有提交推上来时 git 会拒绝（报 `stale info`）。被拒（lease 不符、受保护分支或规则集不许删、没有权限等）就跳过，照实汇报，不去掉 lease、不加 `--force`、不换别的办法重试。
6. 更新本地 base 分支：
   1. `git rev-parse --verify --quiet refs/heads/<baseRefName>` 没有输出，说明本地没有这个分支，跳过，不要新建。
   2. `git fetch <base-remote> refs/heads/<baseRefName>`，再 `git rev-parse FETCH_HEAD`，结果记作 `<base-new-oid>`。源端要写全 `refs/heads/`：只写分支名时，远程有同名 tag 会先匹配到 tag。后面一律用这个 SHA，不要到别的 worktree 里用 `FETCH_HEAD`：`FETCH_HEAD` 是每个 worktree 各自的，当前会话 fetch 后，别的 worktree 里的 `FETCH_HEAD` 还是它自己上次 fetch 的结果，甚至不存在。
   3. `git rev-parse refs/heads/<baseRefName>` 和 `<base-new-oid>` 相同就已是最新，跳过。不同就 `git merge-base --is-ancestor refs/heads/<baseRefName> <base-new-oid>`：不成立说明本地 base 不在远程的历史里（本地有没推到远程的提交，或者远程 base 被强推改写过），不能快进，跳过。
   4. 在 `git worktree list --porcelain` 里找 `branch refs/heads/<baseRefName>` 的项（可能是主 checkout，也可能是别的 worktree，包括当前会话自己所在的目录）：
      - 多于一项（用 `git worktree add -f` 之类让同一分支被多处检出）：跳过。只在一处快进，其余几处的工作区会落在分支后面，看起来像有一堆撤销新提交的改动。
      - 恰好一项：它的路径记作 `<path>`。`git -C <path> status --porcelain --untracked-files=no` 报错（比如目录已不存在）就跳过；有输出，说明有已跟踪文件的改动，也跳过。命令成功且没有输出才 `git -C <path> merge --ff-only --no-overwrite-ignore <base-new-oid>`。`--no-overwrite-ignore` 不能省：merge 默认会直接覆盖被 git 忽略的文件，新提交开始跟踪某个本地被忽略的文件（如 `.env`）时，用户自己的版本会被悄悄换掉。被拒（比如有未跟踪或被忽略的文件会被覆盖）就跳过。
      - 没有：`git fetch <base-remote> refs/heads/<baseRefName>:refs/heads/<baseRefName>` 直接更新分支引用。不能快进时 git 会拒绝，被拒就跳过。这次 fetch 拿到的可能比 `<base-new-oid>` 更新。分支正在某个目录里 rebase 或 bisect 时，那一项只显示 `detached`，也会落到这里，git 会报 `refusing to fetch into branch … checked out at <目录>` 拒绝：这种情况跳过时照实说明分支正在那个目录里 rebase / bisect，不要说成不能快进，请用户结束 rebase / bisect 后再自己快进。
   5. 快进成功后，用 `git rev-parse --short refs/heads/<baseRefName>` 取实际结果写进汇报，不要直接写 `<base-new-oid>`。

   绝不能动到用户手上的工作：不 stash、不 reset、不 checkout / switch 切分支，不用 `--force`、`+` 开头的 refspec 或 `--update-head-ok`，不 merge 非快进的提交。任何一步失败都只是跳过，不换别的办法绕过去。跳过的在汇报里写明原因，以及用户自己该怎么处理（比如处理完改动后在检出它的目录里 `git pull --ff-only <base-remote> refs/heads/<baseRefName>`，写全远程和分支，不依赖上游配置，分支同样写全 `refs/heads/`，否则远程有同名 tag 时会拉到 tag 并误报已是最新；不能快进的，先用 `git log --oneline <base-new-oid>..refs/heads/<baseRefName>` 看本地多出的提交，自己判断是本地有没推的提交还是远程被改写，再决定推送、rebase 还是对齐远程）。

只清理这个流程里产生的东西，外加这个 PR 的远程分支（按第 5 小步的条件删）：不动当前会话自己的 worktree 和分支（base 分支例外：它检出在当前会话所在目录时，同样按第 6 小步快进），不动 PR 模式下用户本地原有的 PR 分支（它不在子会话名单里），不动主 checkout 里未提交的改动；base 分支只做第 6 小步那种安全的快进（base 检出在主 checkout 时，快进会更新那里的文件），其余情况照旧不动。

`gh pr merge`、`git branch -D`、`git push … --delete` 有意不放进免确认列表，执行时会弹权限确认。免确认列表按前缀匹配，放进去后 `gh pr merge --admin`、`git branch -D <base 分支>` 这类命令也会直接放行。同样的原因，`git -C <path> …` 开头的命令也一条都不放进去（`git -C` 前缀会放行任意 git 命令），第 6 小步的 `git -C <path> merge --ff-only` 执行时同样会弹权限确认。例外是第 6 小步里 base 没被检出时更新分支引用的那条 `git fetch`：它被 `Bash(git fetch:*)` 放行，不会弹确认。这可以接受，因为不带 `+` 时它只能快进，git 也会拒绝更新被检出的分支；但前缀匹配同样会放行 `+` 开头的 refspec、`--update-head-ok` 这类强制写法，所以这条命令只能用上面写出的形式。用户在总结后的确认只批准了总结里列出的那几项，每条破坏性命令都要再经过一次权限确认，这是有意的。命令只能用上面写出的形式：合并不加 `--admin`，本地只删第 0 小步记下的子会话分支，远程只用第 5 小步带 lease 的那条命令删 `<headRefName>`。

最后用两三句话汇报：PR 已用哪种方式合并、归档了哪些会话、删了哪些本地分支 / 远程分支（远程分支没删的写明是第 5 小步哪种情况）、经 `discard_kept_worktree` 删了哪些 worktree（提一句里面被 git 忽略的文件也一起删了），本地 `<baseRefName>` 快进到了哪个提交（短 SHA）或为什么跳过、用户该怎么处理，以及哪些没清理成功、为什么。下面几项另外逐个列出，不受两三句话的限制：第 3 小步留给用户的 worktree（路径、原因、`status --short` 的输出）；交给应用的 worktree（路径，附核对命令 `git worktree list`）；第 4 小步跳过、还在的分支（原因；还被检出的附上第 4 小步写的删法）；PR 模式下第 5 小步删掉的远程分支，附上恢复命令 `git push <head-remote> <confirmed-oid>:refs/heads/<headRefName>`（填成实际值），删错了可以照它推回去；本地已经没有这个提交时（squash / rebase 合并后被 gc 清掉，或换了个 clone），先 `git fetch <base-remote> refs/pull/<number>/head`。
