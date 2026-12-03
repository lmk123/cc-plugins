---
name: improve-skill
description: 复盘当前对话里用过的 skill 在哪卡壳、绕了路，把通用的改进写回它的源头；插件 skill 开 PR，项目和用户 skill 原地改
argument-hint: "[可选：skill 名，和/或哪里卡住了]"
disable-model-invocation: true
allowed-tools:
  - Bash(git status:*)
  - Bash(git log:*)
  - Bash(git diff:*)
  - Bash(git show:*)
  - Bash(git rev-parse:*)
  - Bash(gh repo view:*)
  - Bash(gh pr list:*)
  - Bash(mktemp -d)
  - Bash(claude plugin validate:*)
---

# 按这次对话改进 skill

在当前对话里调用：要改进的 skill 就是这次对话前面用过的那个，卡在哪、绕了什么、最后怎么走通的，都在上下文里。

调用参数：`$ARGUMENTS`（可能为空）。里面可能有 skill 名、对卡壳之处的补充说明，都以它为准。

用户输入 `/devflow:improve-skill` 就是同意改这个 skill 的源文件；插件 skill 还同意在源仓库开分支、提交、推送并开 PR。**不合并 PR**，也不改本机已安装的插件缓存（`~/.claude/plugins/cache/…`）：缓存在插件更新时会被覆盖。

## 1. 确定要改哪个 skill

- 参数里点了名就用它。
- 否则看对话里用过哪些 skill：用户输入的斜杠命令、Skill 工具的调用。不算 `improve-skill` 自己。只用过一个就是它；用过多个，挑卡壳发生在其中的那个；分不清就把候选列给用户问。
- 一个都找不到（比如对话被压缩、看不到了）：问用户是哪个 skill，拿到再继续。

记下它的完整名字（插件 skill 带前缀，如 `devflow:ppr`）和这次对话里加载的那份内容。加载时对话里通常有一行 `Base directory for this skill: <路径>`，第 3 步要用。名字里有冒号不一定是插件 skill：项目和用户目录下子目录里的命令（如 `.claude/commands/frontend/foo.md`）也显示成 `frontend:foo`，是哪一类以 base directory 或第 3 步找到的文件路径为准。下文路径里的 `<name>`：skill 指它的目录名（`ppr`），命令指它相对 `commands/` 的路径、不带 `.md`（`frontend/foo`），插件的都先去掉插件前缀。用在分支名、补丁文件名里时，把 `<name>` 中的 `/`、`:` 换成 `-`（`frontend-foo`）。

## 2. 复盘：哪里卡壳、哪里绕路

从头过一遍这个 skill 执行的那段对话，找出这些信号：

- 用户纠正、打断、追问「为什么这样」，或者替你补信息、自己动手做了某一步
- 同一步重试多次，命令报错后换做法，靠试错猜参数、路径、工具名
- skill 写的命令、参数、工具、路径是错的或过时的
- skill 没覆盖到的情况（分支、边界、环境差异），只能临场发挥
- 指令含糊或前后矛盾，走了一段又回头
- 步骤顺序不对，后一步推翻了前一步
- 停下问了本不用问的，或者该停下确认的没停
- 免确认列表（`allowed-tools`）缺了 skill 本来就要跑的只读命令，反复弹权限确认
- 最后走通的路比 skill 写的更直接

每条记下：在哪一步、发生了什么、多花了什么、**最后是怎么走通的**。走通的做法是改法的主要依据。

然后逐条判断该不该改进 skill：

| 原因 | 处理 |
| --- | --- |
| skill 本身缺了、写错了、写含糊了 | 改 skill |
| skill 写清楚了，是执行时没照做 | 一般不改。只有指令埋得太深、容易被跳过时，才调整它的位置或措辞，不要加重复的强调 |
| 只在这个项目成立（目录结构、脚本名、项目约定） | 不进 skill，汇报时建议记到项目里（项目的 CLAUDE.md、rule 或项目 skill） |
| 偶发的环境问题（网络、凭据过期、服务故障） | 不改。只有这类故障常见、而 skill 完全没写怎么应对时才补 |
| 用户临时改了主意 | 不改 |

参数里用户说了卡在哪，以用户的说法为准；对话里看不出用户说的问题时，问用户细节，不要猜。

没有一条该改 skill 的：告诉用户各条为什么不改，停下。不要为了改而改。

## 3. 找到源头

按第 1 步的 base directory（没有就按名字去下面这些位置找）判断 skill 是哪一类：

- **项目 skill**：在当前仓库（根目录用 `git rev-parse --show-toplevel` 查）的 `.claude/skills/<name>/SKILL.md` 或 `.claude/commands/<name>.md`（monorepo 里也可能在子目录的 `.claude/` 下）。源头就是这个文件，原地改。
- **用户 skill**：在 `~/.claude/skills/<name>/` 或 `~/.claude/commands/`。原地改。
- **插件 skill**：base directory 形如 `~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/…`。插件里的命令（`commands/<name>.md`）加载时没有 base directory：在 `~/.claude/plugins/installed_plugins.json` 的 `plugins` 里找键以 `<plugin>@` 开头的安装记录，`@` 后面就是 `<marketplace>`（几个市场都有同名插件的，把候选列给用户问；同一个键有多条记录时挑 `projectPath` 是当前项目的，没有就挑用户级的），它的 `installPath` 就是 `…/cache/<marketplace>/<plugin>/<version>`，下面用 `<installPath>/commands/<name>.md` 这个文件代替 base directory。这只是安装时拷过来的副本，本机也不一定有源仓库的 checkout，所以除了下面说的本地市场，都把源仓库重新克隆下来改：
  1. 查源仓库地址：读 `~/.claude/plugins/known_marketplaces.json` 里 `<marketplace>` 的 `source`，`github` 类型取 `repo`（地址是 `https://github.com/<repo>.git`），`git` 类型取 `url`，有 `ref` 的一并记下。同时记下 `<owner>/<repo>`，第 5 步开 PR 用：`github` 类型就是 `repo`；`url` 从地址里取，`https://<主机>/<owner>/<repo>.git` 和 `git@<主机>:<owner>/<repo>.git` 两种写法都取主机后面那两段，去掉末尾的 `.git`。主机不是 `github.com` 的，记下源仓库不在 GitHub 上。
     - `directory` 类型（本地目录当市场）的 `path` 本身就是市场仓库在本机的 checkout，可能还有没推送的改动；指向本机一份 marketplace.json 文件的类型（如 `file`）同理，checkout 是这个文件所在的目录（`.claude-plugin/` 的上一级）。这两种都不克隆：照第 2 小步算出 skill 在这个 checkout 里的位置，原地改那个文件，按项目 skill 交付，跳过第 3、4 小步（第 2 小步发现插件在另一个仓库的除外，照常往下走）。
     - `url` 类型（远程一份 marketplace.json 的地址）不是 git 仓库，不能克隆它：只有第 2 小步查到插件的 `source` 是对象（插件在另一个仓库）时才接着往下走，否则按下面「以上都不是」处理。
  2. 确定 skill 在仓库里的位置：base directory 去掉 `…/cache/<marketplace>/<plugin>/<version>/` 这一截，剩下的（如 `skills/<name>`）是 skill 相对插件根目录的路径。插件根目录看这个市场的清单（`installLocation` 下的 `.claude-plugin/marketplace.json`）里 `<plugin>` 那一项的 `source`：是相对路径（如 `./plugins/devflow`；清单设了 `metadata.pluginRoot` 的先拼上它）就是市场仓库里的这个目录；是对象（`github`、`url` 等）说明插件在另一个仓库，源仓库地址和 `<owner>/<repo>` 换成它的（照第 1 小步的取法），`ref`、`sha` 也改用它的，插件根目录是那个仓库的根目录（对象里另指了子目录的就是那个子目录）。
  3. 克隆：先 `mktemp -d` 建临时目录并记下路径，再 `git clone --filter=blob:none <地址> <临时目录>/repo`。用部分克隆而不是 `--depth=1`：提交历史都在，第 4 步要看；文件内容用到才下载，克隆很快，但第 4 步查文件历史时会逐个下载旧版本，历史长时要等一会儿，不是卡住。克隆在当前工作目录之外，`cd` 过去不会保留到下一条命令，之后对它的 git 命令一律写成 `git -C <临时目录>/repo <子命令>`；这样写匹配不到免确认列表，会弹确认，是正常的。从这里起，不管在哪一步结束（交付完，或者用户放弃、发现不用改、改不了而提前停下），结束前都删掉这个临时目录；第 5 步存的补丁文件不在里面，不受影响。
     - 基准分支：没记下 `ref` 就用默认分支。记下了 `ref` 的，先 `git -C <临时目录>/repo ls-remote --heads origin refs/heads/<ref>` 确认它是分支，是就用它；查不到（是 tag 或提交），以及只钉了 `sha` 的，问用户 PR 要开到哪个分支。
     - 已有改进 PR：源仓库在 GitHub 上的，先 `gh pr list --repo <owner>/<repo> --state open --limit 100 --json number,url,headRefName,headRepositoryOwner`，找分支名以 `improve-skill/<name>` 开头的。有就列给用户，问是接着在它上面改，还是另开一个。接着改：`<分支>` 就是它的分支名；`headRepositoryOwner` 是 `<owner>` 的用 `git -C <临时目录>/repo switch -c <分支> origin/<分支>` 建出来，是别人的（PR 来自 fork）照第 5 步的写法加上 `fork` 远程，`git -C <临时目录>/repo fetch fork <分支>` 后从 `fork/<分支>` 建；跳过下一条。
     - 新分支：`git -C <临时目录>/repo ls-remote --heads origin refs/heads/improve-skill/<name>` 看远程有没有同名分支，没有就用 `improve-skill/<name>`，有就加后缀（如 `improve-skill/<name>-2`，再查一次）。定下的名字下文记作 `<分支>`，用 `git -C <临时目录>/repo switch -c <分支> origin/<基准分支>` 建出来。
  4. 拿克隆下来的 skill 文件和 base directory 下的同名文件（本机安装的副本）比对。不要拿对话里加载的那份比：加载时调用参数的占位符等已经换成了实际内容，一定对不上。不一样说明安装之后源头改过：第 2 步的问题可能已经修了，修了的不再改，汇报时提醒用户更新插件。要改的问题都已经修了的：不提交、不开 PR，删掉临时目录，直接到第 6 步汇报。
- **本地插件目录**：base directory 不在 `~/.claude/plugins/cache/` 下，但它或某一级上级目录里有 `.claude-plugin/plugin.json`（用 `--plugin-dir` 加载的插件就是这样，base directory 就是插件源码），那一级就是插件根目录。源头就是 base directory 下的文件，原地改，按项目 skill 交付。插件命令没有 base directory、`installed_plugins.json` 里又找不到安装记录的，问用户插件目录在哪。
- **以上都不是**（内置 skill、组织下发或托管的 skill、来源是 npm 等包的插件），或者拿不到源仓库地址：这里改不了。告诉用户，附上第 2 步的每条问题和建议的改法，停下。

无论哪一类，都**以源头现在的文件为准**来改，不要拿对话里加载的那份覆盖回去。

## 4. 改

先读源仓库的说明（README、CLAUDE.md、贡献说明）和这个 skill 的全文，再动手。

要改动、删掉的句子，先查它为什么这么写：源头在 git 仓库里的（下面的 git 命令都在源头所在的仓库里跑：克隆的写成 `git -C <临时目录>/repo …`，本地市场写成 `git -C <checkout> …`，本地插件目录写成 `git -C <插件根目录> …`），先找到这句现在的行号（Read 显示的行号即可），再用 `git log -L <起始行>,<结束行>:<skill 文件> -s --format='%h %s'` 列出动过这几行的提交（不用 `/正则/` 形式：句子里常有 `(`、`*`、`$`，会报错或对到别处），找不到相关提交就用 `git log --oneline -- <skill 文件>` 看整个文件的历史，再 `git show <提交>` 读提交信息和当时的改动。看起来多余的限制（不放进免确认列表的命令、多出来的确认、绕一步的写法）常常是有意的，弄清原因再决定改不改；原因仍然成立，就换一种不破坏它的改法。

- 每处改动都对应第 2 步的一条问题。不顺手做无关的重写、重排、润色。
- **改在问题发生的那一步**，写成在别的项目也成立的规则：去掉这次项目的名字、路径、具体数值，换成判断条件。写完自问一句：换一个项目用，这句话还对吗？
- **写最后走通的具体做法**：命令、参数、判断条件、遇到某种输出怎么办。不要只写「注意 X」「小心 Y」。
- 写现在该怎么做，不写经过：不出现「之前遇到过」「新增」「修复了」之类的话。
- 跟原文的语言、结构、口吻、列表写法保持一致。能改一句就不加一段，能在原有列表里加一条就不新开一节。
- 改 `allowed-tools` 时只加只读命令，或者调用这个 skill 时用户就已经同意的操作。免确认列表按前缀匹配：`Bash(git push:*)` 会连 `--force` 一起放行，这类有破坏性的命令宁可每次弹确认。
- 改了 `description`、`argument-hint` 或用法的，同步 README 等引用它的地方；源仓库要求升版本号、写 changelog 的照做。
- 源仓库是公开的或不属于当前项目时，改动和后面的提交、PR 里都不能出现这次项目的名字、路径、代码片段、密钥等信息。
- 改完从头通读一遍整个 skill：前后有没有矛盾，步骤编号和「见第 N 步」的引用对不对。源仓库有校验命令的（如 `claude plugin validate`）跑一遍。

## 5. 交付

- **项目 skill、用户 skill**：改完即可，不提交，让用户在 diff 里看。
- **插件 skill**：提交，推送 `<分支>`，用 `gh pr create --repo <owner>/<repo> --base <基准分支> --head <分支>` 开 PR（克隆不在当前目录，gh 要靠 `--repo` 找仓库）。提交信息按 `git -C <临时目录>/repo log --oneline -10` 的风格写，PR 标题和描述照最近合并的 PR 写（`gh pr list --repo <owner>/<repo> --state merged --limit 5 --json title,body`）。描述逐条写「问题 → 改法」，不写这次项目的细节。
  - 第 3 步选了接着已有 PR 改的：`git -C <临时目录>/repo push <origin 或 fork> <分支>` 推到那个 PR 分支所在的远程，PR 跟着更新，不再 `gh pr create`；再用 `gh pr edit <PR 号> --repo <owner>/<repo> --body-file <文件>` 把新的「问题 → 改法」补进描述。
  - 源仓库不在 GitHub 上（第 3 步记下了，或 `gh repo view <owner>/<repo>` 报错）：推送 `<分支>` 后告诉用户分支名和基准分支，让用户在那个平台上开合并请求。
  - 推送被拒（没有推送权限，第三方插件通常如此）、源仓库在 GitHub 上：fork 会在用户账号下建一个仓库，先问用户要不要 fork 后开 PR。同意就 `gh repo fork <owner>/<repo> --clone=false`，从输出里取 fork 的 `<fork 所有者>/<fork 仓库>`（已经 fork 过的会提示已存在，照样取），`git -C <临时目录>/repo remote add fork https://github.com/<fork 所有者>/<fork 仓库>.git`，`git -C <临时目录>/repo push -u fork <分支>`（fork 里已有同名分支、推送被拒的，照第 3 步加后缀，用 `git -C <临时目录>/repo branch -m` 改名后再推），再 `gh pr create --repo <owner>/<repo> --base <基准分支> --head <fork 所有者>:<分支>`。
  - 源仓库不在 GitHub 上又推送被拒，或用户不要 fork、fork 失败，就不推，用 `git -C <临时目录>/repo format-patch origin/<基准分支>..HEAD --stdout > <补丁文件>` 把提交连同提交信息存成补丁（用户可以直接 `git am`），补丁文件放在临时目录之外、用户以后还找得到的地方（如 `~/improve-skill-<name>.patch`；已有同名文件的加后缀，如 `~/improve-skill-<name>-2.patch`，不要覆盖），告诉用户完整路径。
  - 交付完删掉第 3 步建的临时目录。

## 6. 汇报

用几句话告诉用户：

- 改了哪个 skill，改动在哪（PR 链接，或原地改的文件路径）
- 每条问题和对应的改法，各一句
- 没改的问题各一句理由；属于项目特有的，建议记到项目哪里
- 插件 skill（包括本地市场里原地改的）：要 `claude plugin marketplace update <marketplace>` 并在 `/plugin` 里更新插件才生效，开了 PR 的等合并后再做；当前会话里加载的还是旧版本。本地插件目录里改的，重新启动 Claude Code（照样带上 `--plugin-dir`）后生效
