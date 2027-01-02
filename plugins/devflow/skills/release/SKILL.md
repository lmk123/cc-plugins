---
name: release
description: 对比 main 和 production，列出 monorepo 里要发布的 app、顺序和方式；确认后合并发布，并让本地 production 与远程一致
argument-hint: "[可选：补充说明，例如只发到 main 的某个提交、分支名不是 main/production]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git branch --show-current)
  - Bash(git branch -vv)
  - Bash(git rev-parse:*)
  - Bash(git config --get:*)
  - Bash(git remote -v)
  - Bash(git fetch:*)
  - Bash(git log:*)
  - Bash(git diff:*)
  - Bash(git show:*)
  - Bash(git rev-list:*)
  - Bash(git merge-base:*)
  - Bash(git ls-files:*)
  - Bash(git worktree list:*)
  - Bash(gh run list:*)
  - Bash(gh run view:*)
  - Bash(gh run watch:*)
  - Bash(gh workflow list:*)
  - Bash(gh workflow view:*)
  - Bash(gh pr list:*)
  - Bash(gh pr view:*)
---

# 发布 monorepo

项目用两个长期分支：`main` 日常开发，`production` 对应线上。发布就是把 `main` 的改动带进 `production`，再让受影响的 app 按正确的顺序上线。

分两段走，中间必须停下等用户确认：

1. **出计划**（第 1–4 步）：只读，不改任何分支、不触发任何部署。
2. **执行**（第 5–7 步）：用户明确说可以发了才做。

调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）。里面如果写了别的分支名、只发到 `main` 的某个提交、或者对某个 app 的特别要求，以它为准。下文的 `main`、`production` 都指实际用的分支名，`<remote>` 指它们所在的远程（先看 `git config --get branch.production.remote`，没有就用 `origin`）。

耗时的命令放到后台跑，等它结束、检查过退出状态再继续。

## 1. 摸清现状

```bash
git status --short --branch
git worktree list
git fetch <remote> --prune
git branch -vv
```

先确认远程有 `production` 分支：`git rev-parse --verify --quiet refs/remotes/<remote>/production` 没有输出就告诉用户远程没有 `production` 分支，停下。

发布以**远程**的 `main` 为准，基准是**远程**的 `production`。先把这两头定成固定的 sha，后面所有的对比、合并都用它们，不再用会变的分支名：

- `<target>`：这次要发到的提交。参数里指定了 `main` 的某个提交，就先用 `git rev-parse --verify --quiet <那个提交>^{commit}` 解析成完整 sha（参数可能是短 sha、tag 或分支名，后面 `--match-head-commit` 只认完整 sha，分支名也会变；解析不出来就告诉用户，停下），再用 `git merge-base --is-ancestor <完整 sha> <remote>/main` 确认它在 `main` 上，不在就告诉用户，停下；没指定就用此刻的 `git rev-parse <remote>/main`。
- `<base>`：此刻的 `git rev-parse <remote>/production`。

然后检查：

- 本地 `main` 有没推送的提交：告诉用户这些提交不在这次发布范围内（列出来），不用停。
- 本地有 `production` 分支（`git rev-parse --verify --quiet refs/heads/production`），并且有远程没有的提交（`git rev-list --count <base>..production` 大于 0；不要只看 `git branch -vv`，本地分支没设 upstream 时它看不出来）：列出这些提交，告诉用户执行时要在本地 `production` 上合并，它们挡着就没法发，请用户先自己处理（推上去或挪到别的分支），处理完再发起发布。停下。如果这些提交正是上次发布推送被拒时留下的合并（提交信息、内容都对得上），告诉用户可以直接丢掉它们：`production` 没在任何 worktree 里检出时用 `git branch -f production <base>`，检出了就在那个工作区里 `git reset --keep <base>`。只是落后于远程没关系，执行时会先对齐。
- `production` 有、`main` 没有的提交（`git log --oneline <target>..<base>`，通常是线上热修）：记下来放进计划的「注意」里，合并会保留它们，但 `main` 还缺这些改动。
- `<base>` 已经包含 `<target>`（`git rev-list --count <base>..<target>` 为 0）：告诉用户没有要发布的东西，停下。（以往用 squash / rebase 发布的项目这个判断不准，见第 2 步。）

## 2. 弄清这个项目怎么发布

先认 monorepo 结构：`pnpm-workspace.yaml`、根 `package.json` 的 `workspaces`、`turbo.json`、`nx.json`、`lerna.json`、`go.work`、`Cargo.toml` 的 `[workspace]` 等，得到每个 app / package 的目录，以及它们之间的内部依赖（看各自的 `package.json` 等依赖声明）。区分**可部署的 app** 和**只被别人引用的 package**。

再找每个 app **怎么发布**，按这个顺序找，找到明确说法就以它为准：

1. 项目自己写的说明：`AGENTS.md`、`.agents/skills/`、`CLAUDE.md`、`.claude/rules/`、`.claude/skills/` 里和发布、部署相关的内容，以及 README、`docs/` 里的发布文档。
2. CI 配置：`.github/workflows/` 等里面由 `production` 分支触发的工作流（`on.push.branches`、`paths` 过滤、`workflow_dispatch`、`needs` 依赖）。`paths` 决定了推送后哪些 app 会**自动**部署。
3. 平台配置和脚本：`vercel.json`、`netlify.toml`、`wrangler.toml`、`fly.toml`、`Dockerfile`、`k8s/`、`package.json` 里的 `deploy`/`release` 脚本等。连着 Git 的平台（Vercel、Netlify、Cloudflare Pages 等）通常是监听 `production` 分支自动部署。
4. 以前怎么发的：`git log --first-parent --format='%h %ad %s' --date=short -20 <remote>/production`，看历次发布是 merge commit（以及它的提交信息格式）、fast-forward、还是从 `main` 发 PR 合进 `production`。走 PR 的，再看 PR 是怎么合的：`gh pr list --base production --state merged --limit 5 --json number,mergeCommit`，对每个 PR 跑 `git rev-list --parents -n 1 <mergeCommit.oid>`：输出里除了它自己还有两个父提交，就是 merge commit 合并；只有一个父提交，就是 squash 或 rebase 合并。命令报错（本地没有这个提交，比如 `production` 后来被改写过）就算这个 PR 看不出来，不要当成 squash；几个 PR 都看不出来，就在计划里标「不确定」问用户。

**以往用 squash 或 rebase 合并的**，`production` 和 `main` 的历史不连通：`<base>..<target>` 会列出早就发过的提交，三个点 diff 的起点也停在很久以前的分叉点，热修列表同样不准。这种情况下：第 1 步「没有要发布的」改用 `git diff --quiet <base> <target>` 判断；第 3 步改用两个点的 diff；计划的「注意」里写明合并时可能因为已发布过的改动出现冲突，并建议用户以后改用 merge commit 合并。

每个 app 最终要落到一种方式：推送 `production` 后 CI 自动部署 / 平台自动部署 / 需要手动触发工作流 / 需要在本地跑命令。哪个 app 实在找不到依据，在计划里标「不确定」并问用户，不要猜。

## 3. 算出要发布哪些 app

```bash
git log --oneline <base>..<target>
git diff --stat <base>...<target>
git diff <base>...<target> -- <需要细看的文件>
```

用三个点的 diff：只看 `main` 带来的改动，不把 `production` 独有的热修算进来。改动多时先看 `--stat` 和提交列表，再挑有分量的文件细看，不要一次读完整个 diff。

第 2 步发现以往是 squash / rebase 合并的，提交列表不可信，改用两个点的 `git diff --stat <base> <target>` 和 `git diff <base> <target> -- <文件>`，以内容差异为准。两个点的 diff 会把 `production` 独有的热修显示成「被撤销」的改动，看到这类反向改动要认出来，不要当成要发布的东西。

逐个文件归到 app 上：

- **app 目录里的改动**：这个 app 要发。
- **共享 package 的改动**：顺着内部依赖找出所有（直接和间接）依赖它的 app，都要发。
- **根目录的改动**（锁文件、根 `package.json`、基础 `tsconfig`、构建配置等）：看具体改了什么。锁文件只动了某个 app 的依赖就只算那个 app；改了全局构建配置就可能全都要发。
- **只改了测试、文档、注释**：一般不用发，但如果 CI 的 `paths` 会因此触发部署，照实写出来。
- **CI / 部署配置本身的改动**：单独列出，它会影响这次发布怎么跑。

再逐个读这次带上线的 PR 的说明和评论，找作者写的**上线要求**。有些步骤从 diff 里看不出来，比如部署后去后台审核一条数据、先改某个平台的配置、跑一次性脚本、等定时任务跑完再核对：

```bash
git rev-list <base>..<target>
gh pr list --state merged --limit 100 --json number,title,url,mergedAt,mergeCommit
gh pr view <PR 号> --json title,body,comments
```

`mergeCommit.oid` 在 `git rev-list` 结果里的就是这次带上线的 PR；列出的 PR 里最早的 `mergedAt` 仍晚于上次发布的，把 `--limit` 调大再查。以往用 squash / rebase 发布的，提交列表不可信，改取上次发布之后合并的 PR。没走 PR 直接提交的，看 `git log` 里的提交信息正文。每个 PR 都要读，不能只看标题，也不能因为 diff 里没有迁移、新配置就跳过；读不到的（比如 `gh` 没登录），在计划里写明哪些没读。

每条上线要求记下：做什么、在哪个 app 部署之前还是之后、由你做还是要用户做、怎样算完成。要求里提到的对象（一条待审数据、一个配置项）能只读查到的，现在就查它的状态：已经做过的不再列；和 PR 里写的不一样的，把差别写进计划的「注意」让用户决定。

## 4. 定顺序，交出计划

顺序看 diff 里的真实依赖，不按目录名排：

- **数据库迁移、schema 变更**先行，并弄清迁移是部署时自动跑还是要手动跑。删列、改名这类会让线上旧代码出错的不要一律先行，照下一条接口变更的思路排。
- **接口变更**：新增字段、新增接口时先发提供方再发调用方；删除或改名时先发调用方（让它不再依赖旧接口）再发提供方。真正不兼容、两边谁先谁后都会出问题的，明确告诉用户。
- **要发到包仓库的 package**（npm 等）先于通过版本号引用它的 app。
- **新的环境变量、密钥、第三方配置**（diff 里新出现的 `process.env.X`、`import.meta.env.X`、配置项）要在部署前配好，列出来提醒用户。
- **PR 里写的上线要求**按它要求的先后排进顺序，和部署一样各占一步，不要只在「注意」里提一句。
- **手动步骤**（手动跑的迁移、要配的环境变量、手动发包、PR 里写的上线要求等，不管由你做还是用户做）要在某个 app 部署前做、而这个 app 是推送后自动部署的，排在推送之前：推送完再做就晚了。只能在 `production` 上触发工作流来跑的（比如迁移工作流）排不到推送之前：那时跑的还是旧代码，会显示成功却没有迁移。这种照下面「无法控制先后」的情况处理，给出办法让用户选（比如这次改在本地跑，或者先单独发一个只带迁移的提交）。
- 彼此无关的 app 写明可以同时发。

如果推送 `production` 会让好几个 app 的部署同时自动触发，而它们之间又有先后要求，要在计划里指出「推送后会同时触发，无法控制先后」，给出可行的办法（比如等某个工作流跑完再手动触发另一个），让用户选。

然后把计划交给用户，**到这里停下，等用户确认**。格式参考：

```markdown
## 发布计划：production ← main（<target 的短 sha>，共 N 个提交）

### 需要发布（按顺序）
1. **api 的数据库迁移**（推送前做）— 原因；方式：在本地跑 `<迁移命令>`；由我做 / 需要你做；完成标准：新表已经建好
2. **api** — 原因（改了什么，一句话）；方式：推送后 `deploy-api.yml` 自动部署
3. **web** — 原因；方式：`deploy-web.yml` 需手动触发，等 api 部署完成后再触发
   （可以和 2 同时发的写在同一条里）

### PR 里写的上线要求
- **web 部署后**：在后台开启新品类（#123 要求）；由我做 / 需要你做；完成标准：页面上能看到这个品类
- （都没有就写「N 个 PR 都读过，没有额外要求」）

### 有改动但不用发布
- **admin** — 只改了测试

### 注意
- 迁移、新环境变量、不兼容的接口、production 独有的热修、标「不确定」的 app 等

### 你确认后我会做
1. 本地 production 先对齐 <remote>/production
2. 先做完排在推送前的手动步骤（迁移、配置、上线要求等，有的话），再用 <沿用以往的方式> 把 <target 的短 sha> 合进 production，推送
3. 按上面的顺序部署、完成其余的手动步骤，并盯着结果
4. 核对本地 production 和 <remote>/production 一致
```

用户要改顺序或方式，按他说的调整后重新给出计划，再等确认。用户只想发其中一部分 app 时要说清楚：合并会把 `<target>` 之前的全部改动带进 `production`，被跳过的 app 代码也会进去，如果它是推送后自动部署的，照样会上线；能做的是只发到 `main` 的某个更早的提交（换一个 `<target>` 重新出计划），或者让用户先自己在 `main` 上处理。

## 5. 合并并推送

用户确认后，先重新 `git fetch <remote> --prune`：

- `<remote>/production` 不再是 `<base>`：把变化告诉用户，更新 `<base>`，先重做第 1 步里依赖 `<base>` 的检查（本地 `production` 是否多出提交、`production` 独有的提交、`<base>` 是否已经包含 `<target>`，比如别人已经抢先发过了），该停就停；再重新走第 3、4 步，再等确认。
- `<remote>/main` 比 `<target>` 多了提交：列出这些新提交，告诉用户它们不在这次发布里，照样只合并 `<target>`，不用停（走 PR 的见下面）。

下面的 `git switch`、`git merge`、`git push`、`gh pr create`、`gh pr merge`、`gh workflow run`、`gh api` 都没放进 allowed-tools，执行时会请求权限，这是有意的（`gh api` 带上 `-f`、`-X` 就成了写请求，按前缀放行会连写请求一起放过）。

**选一个地方操作 `production`**（用 `git worktree list` 判断）：

- `production` 已经在某个 worktree 里检出：就在那里操作，前提是它没有未提交的改动。只读引用的命令（`git rev-list`、`git rev-parse`、`git log` 等）各个 worktree 共用同一份引用，直接在当前目录跑就行；只有看工作区状态和改动分支的命令（`status`、`merge`、`push`）要用 `git -C <那个路径>`，这种形式不在 allowed-tools 里，会请求权限，这是预期的。
- 没有检出：当前工作区没有未提交的改动，就先记下当前位置：`git branch --show-current` 的结果记作 `<原分支>`；结果为空说明是 detached HEAD，改记 `git rev-parse HEAD`，之后「切回 `<原分支>`」都用 `git switch --detach <那个 sha>`。再切过去：本地有 `production` 分支就 `git switch production`，没有就 `git switch -c production --track <remote>/production`（不要依赖 `git switch` 自动从远程建分支，有多个远程时它会失败或跟踪错远程）。全部做完再切回来。
- 有未提交的改动挡着：告诉用户，停下。不要替用户 stash 或丢弃改动。

**先确认，再对齐**。本地 `production` 不能有远程没有的提交，否则下面的对齐什么也不做，这些提交会跟着推上去：

```bash
git rev-list --count <base>..production
```

结果必须为 0，不为 0 就按「执行阶段中途停下时」收尾，把这些提交列给用户。为 0 再对齐：

```bash
git merge --ff-only <base>
```

对齐之后，先把计划里排在推送之前的手动步骤（迁移、配置、上线要求等）做完，做法见第 6 步。此时工作区里还是旧代码，要用到这次带上线的代码的（新迁移、新脚本），先在这个工作区 `git switch --detach <target>` 再跑，否则可能什么都没执行却显示成功；跑完（失败也一样）`git switch production` 切回来。没做完就停下，不合并、不推送、不建 PR：这时 `production` 还没动过，下次发布会重新列出这些步骤。

然后按第 2 步看到的以往方式合并（计划里写的是哪种就用哪种），合并的对象一律是 `<target>`，不是 `<remote>/main`：

- 以往是 merge commit：`git merge --no-ff <target> -m "<照以往提交信息的格式写>"`。
- 以往是 fast-forward：`git merge --ff-only <target>`。因为 `production` 有独有提交而做不了 fast-forward 时，停下问用户。
- 以往是 PR：PR 的 head 只能是分支，会带上分支上的所有提交。
  - `<remote>/main` 仍然等于 `<target>`：`gh pr create --base production --head main`。
  - 不等于（`main` 多了新提交，或参数指定了更早的提交）：告诉用户，征得同意后推一个指向 `<target>` 的临时分支做 head：`git push <remote> <target>:refs/heads/release/<target 的短 sha>`，再 `gh pr create --base production --head release/<target 的短 sha>`。用户不同意就停下。

  创建前先查有没有已经开着的同一对分支的 PR：`gh pr list --base production --head <head 分支> --state open --json number,url,title,headRefOid`。有的话把它列给用户，停下等用户决定；用户同意沿用它，就不再创建，直接用它的 PR 号往下走（合并时照样带 `--match-head-commit <target>`，它的 head 不是 `<target>` 就会合并失败）。

  新建的 PR 标题、描述照以往的格式写，然后 `gh pr merge <PR 号> --<以往的合并方式> --match-head-commit <target>`，不加 `--auto`：head 在这期间被推了新提交时合并会失败，而不是把新提交带进去。要求审核、检查没过或 head 对不上而合并不了时，把 PR 链接告诉用户，停下。

  命令成功返回不等于已经合并：仓库开了合并队列（merge queue）时，它只是把 PR 排进队列。接着用 `gh pr view <PR 号> --json state,mergeCommit` 确认 `state` 是 `MERGED`，并以 `mergeCommit.oid` 作为「合并后的 sha」；不是 `MERGED` 就告诉用户 PR 还在队列里（给出链接），放到后台隔一会儿再用同一条命令查，直到变成 `MERGED` 再往下走。变成 `CLOSED`，或者等了很久（比如半小时）还没合并，就按「执行阶段中途停下时」收尾，并告诉用户：等它合并后要自己按计划部署，因为到时 `production` 已经包含 `<target>`，重新发起发布只会得到「没有要发布的东西」。确认合并后 `git fetch <remote>`，本地再 `git merge --ff-only <remote>/production`。用了临时分支的，在汇报里提醒用户删掉它。

有冲突就停下，告诉用户冲突在哪些文件，不要自己解决，也不要 `--abort`。

不是走 PR 的话，推送：

```bash
git push <remote> production
```

推送只能是这个形式，不加 `--force`。被拒说明远程在这期间又变了：把报错告诉用户，停下。

## 6. 按顺序部署

按计划的顺序逐个处理，前一个确认成功（或者计划里写明可以并行）才进行下一个：

- **推送后自动部署的**：用 `gh run list --branch production --commit <合并后的 sha>` 找到对应的工作流运行。刚推送完 GitHub 可能还没建好运行，列表为空不代表没有自动部署：隔十几秒再查，最多等两三分钟（放到后台等，不要阻塞前台）。一直查不到就告诉用户，**不要**因此改成手动触发，免得同一个 app 部署两次。找到后 `gh run watch <id> --exit-status` 等它结束；时间可能很长，放到后台跑，结束了再看结果。平台自带的部署（Vercel 等）在 GitHub Actions 里看不到，用 `gh api repos/{owner}/{repo}/commits/<sha>/check-runs` 和 `gh api repos/{owner}/{repo}/commits/<sha>/status` 看它的状态（`{owner}/{repo}` 原样写，gh 会自己替换；这两条会请求权限，见第 5 步）；看不到就告诉用户去平台上确认。
- **需要手动触发工作流的**：`--ref production` 跑的是触发那一刻的分支最新提交，所以触发前先 `git fetch <remote>`，确认 `git rev-parse <remote>/production` 仍是合并后的 sha；变了就告诉用户 `production` 上多了哪些提交，停下。确认后 `gh workflow run <workflow> --ref production [-f 参数]`。新的运行同样要过一会儿才查得到：用 `gh run list --workflow <workflow> --branch production --event workflow_dispatch --commit <合并后的 sha> --json databaseId,headSha,createdAt,url` 找触发之后新出现的那次，查不到就像上面一样隔一会儿再查，不要重复触发。触发之后同时冒出不止一次（别人也在触发），分不清哪次是自己的，就把这几次都列给用户，不要随便认一个。找到后像上面一样等它结束。
- **在本地跑命令的**：在检出 `production` 的那个工作区里，照项目说明跑（需要先装依赖、构建的照做）。
- **手动步骤**（迁移、配置、PR 里写的上线要求等）：排在推送之前的在第 5 步做，这里不重复；其余的排到它时再做。只做计划里列出、用户确认过的。动手前再查一次要操作的对象，和计划里写的不一样就告诉用户，等他决定。做完按完成标准核对；要等定时任务之类才看得到结果的，放到后台等，等不到就在汇报里写明还差什么、什么时候能看到。需要用户做的，轮到时告诉用户具体怎么做，后面依赖它的步骤等他做完再继续。

任何一步失败：停下，把失败的 app、日志里的关键报错（`gh run view <id> --log-failed`）告诉用户，后面的 app 不再继续发。不要自己回滚、重跑或改代码修复，让用户决定。

## 7. 确认本地 production 与远程一致

```bash
git fetch <remote>
git rev-parse production <remote>/production
```

两个 sha 必须相同。不同就用 `git merge --ff-only <remote>/production` 补齐；补不齐（本地多出提交）就告诉用户，不要强行重置。之前切过分支的，切回 `<原分支>`。

## 执行阶段中途停下时

第 5、6 步里任何一处「停下」，在把情况告诉用户之前先收尾，不要把用户留在不知情的状态里：

- 合并有冲突、还在合并中：保持原样（不 `--abort`、不切分支），明确告诉用户哪个工作区正停在 `production` 的合并中，原来的分支是 `<原分支>`，解决或放弃合并后可以切回去。
- 其他情况（对齐前发现本地多出提交、推送被拒、PR 合不了、部署失败等）：之前 `git switch` 过的，确认工作区干净后切回 `<原分支>`；然后照第 7 步核对本地 `production` 和 `<remote>/production`，把结果一起告诉用户。
- 逐条列给用户哪些还没做完。改动一旦进了远程 `production`（包括发布 PR 之后才被合并），下次发布就不会自动带上这次没发的 app，计划里也不会再列出这次没做的手动步骤：
  - 计划里有手动步骤（迁移、配置、PR 里写的上线要求等）的，不管停在哪里：哪些做完了、哪些没做，没做的要用户记着补做。
  - 改动已经进了远程 `production`，或者发布 PR 之后还可能被合并，并且有 app 没确认发布成功的：列出部署失败的、已触发但还没确认结果的和还没发的 app（发布 PR 还没合并时，写明哪些会在合并后自动部署，这些也算没确认结果的）。没确认结果的请用户先看结果，成功了就不用管；其余的（包括后来才失败的）要用户修好后单独补发，或者下次发起发布时在参数里写明带上（`main` 没有新提交时重新发起只会得到「没有要发布的东西」，只能单独补发）。
- 推送被拒时，本地 `production` 上还留着这次没推上去的合并（第 5 步已确认对齐前没有别的本地提交，所以 `<base>..production` 里只有这次合进来的东西）。它不撤掉，下次发布在第 1 步就会被挡住。告诉用户这一点，问要不要撤掉；同意了才做：`production` 还检出在某个工作区里就在那里 `git reset --keep <base>`，已经没有任何工作区检出它就 `git branch -f production <base>`。撤完再照第 7 步核对一次（本地会落后于远程，下次发布时会先对齐）。

## 8. 汇报

几句话说清：合进 `production` 的是 `main` 的哪个提交（`<target>`）、用了什么方式；每个 app 的发布结果（成功 / 失败 / 跳过，带上工作流运行的链接）；每个手动步骤（包括 PR 里的上线要求）做完没有；本地 `production` 和远程已一致（给出 sha）；还需要用户自己跟进的事（比如把 `production` 独有的热修合回 `main`、去平台上确认部署、删掉发布用的临时分支）。

这次发布方式如果有一部分是问用户才知道的（第 2 步标了「不确定」的），提醒用户把它写进项目的发布文档或项目规则（如 `CLAUDE.md` 只导入 `AGENTS.md`，就写到后者），下次就不用再问。
