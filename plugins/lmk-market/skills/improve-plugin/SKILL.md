---
name: improve-plugin
description: 复盘当前对话里用过的 cc-plugins 插件在哪卡壳、绕了路，把通用的改进写回 cc-plugins 仓库并开 PR
argument-hint: "[可选：插件名或 <插件>:<skill>，和/或哪里卡住了]"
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

# 把这次对话里插件的问题反馈成 PR

在当前对话里调用：要反馈的是这次对话前面用过的 cc-plugins 插件（`lmk123` 市场里的插件，lmk-market 自己也算），问题可能在它的 skill、命令、hook、脚本或参考文档里。卡在哪、绕了什么、最后怎么走通的，都在上下文里。

调用参数可以为空。Claude Code 取 `$ARGUMENTS`，Codex 取本次调用 `$lmk-market:improve-plugin` 时附带的文字。里面可能有插件名、`<插件>:<skill>`、对卡壳之处的补充说明，都以它为准。

用户主动调用本技能就是同意改插件的源文件。远程市场按第 3–5 步开分支、提交、推送并开 PR，本地源码只改工作区。**不合并 PR**，也不改本机已安装的插件缓存（Claude Code 的 `~/.claude/plugins/cache/` 或 Codex 的 `$CODEX_HOME/plugins/cache/`）：缓存在插件更新时会被覆盖。

## 1. 确定要改哪个插件、哪一部分

**Codex**：用 `codex plugin marketplace list --json` 取 `lmk123` 的 `root` 和 `marketplaceSource`。读 `<root>/.claude-plugin/marketplace.json` 的 `plugins`，用 `codex plugin list --marketplace lmk123 --available --json` 核对插件 ID 和安装版本。找不到市场或来源不明就请用户指定源码，别把安装缓存当源码。下文的调用记录包括 `$插件:技能` 和当前会话实际加载的 SKILL.md 路径。排除本次调用，hook 和 MCP 问题也核对对应配置。

**Claude Code**：读 `~/.claude/plugins/known_marketplaces.json` 里 `lmk123` 的 `installLocation`，再读它下面 `.claude-plugin/marketplace.json` 的 `plugins`，每项的 `name` 是插件名、`source` 是插件在仓库里的目录（如 `./plugins/devflow`）。没添加这个市场的（插件用 `--plugin-dir` 加载），看对话里 base directory 上级的 `.claude-plugin/plugin.json`：`repository` 是 `https://github.com/lmk123/cc-plugins` 的才是 cc-plugins 的插件，插件名取它的 `name`；问题出在命令、hook 上（加载时没有 base directory）的，按斜杠命令前缀或 hook 提示列出候选插件，问用户插件目录在哪，再读那里的 `.claude-plugin/plugin.json` 判断。

改过名的按现在的名字处理：插件 lmk-feedback 就是 lmk-market，它的 skill `lmk-feedback` 和 lmk-market 的 `feedback` 都是现在的 `improve-plugin`。参数、斜杠命令、Skill 调用里的旧名照此对应，旧插件的 `skills/lmk-feedback/SKILL.md`、旧版 lmk-market 的 `skills/feedback/SKILL.md` 在仓库里都是 `skills/improve-plugin/SKILL.md`。

- 参数里点了名就用它。
- 否则看对话里用过这些插件的什么：用户输入的斜杠命令、Skill 工具的调用（前缀是上面的插件名；不算这一次的 `/lmk-market:improve-plugin`，之前调用过、卡在里面的照样算）；hook 注入的提示（system reminder 里 `PostToolUse` 等 hook 的输出），对照各插件的 `hooks/hooks.json` 和它调用的脚本判断是哪个插件的。只用过一个就是它；用过多个，挑卡壳发生在其中的那个；分不清就把候选列给用户问。
- 一个都找不到（比如对话被压缩、看不到了）：问用户是哪个插件，拿到再继续。
- 卡壳的不是 cc-plugins 的插件（项目、用户、内置的 skill，或别的市场的插件）：告诉用户这里只给 cc-plugins 的插件开 PR，停下。

记下插件名 `<plugin>`、问题所在的文件（相对插件根目录，如 `skills/push-pr/SKILL.md`、`hooks/hooks.json`、`scripts/comment-hook.mjs`），和这次对话里加载的那份内容。skill 加载时对话里通常有一行 `Base directory for this skill: <路径>`，第 3 步要用。下文的 `<name>`：问题集中在一个 skill 或命令时是它的名字去掉插件前缀（`push-pr`），涉及多个部分时为空。分支名、补丁文件名里写成 `<plugin>-<name>`（如 `devflow-push-pr`），`<name>` 为空时只写 `<plugin>`，下文记作 `<slug>`。

## 2. 复盘：哪里卡壳、哪里绕路

从头过一遍这个插件参与的那段对话，找出这些信号：

- 用户纠正、打断、追问「为什么这样」，或者替你补信息、自己动手做了某一步
- 同一步重试多次，命令报错后换做法，靠试错猜参数、路径、工具名
- skill 写的命令、参数、工具、路径是错的或过时的
- skill 没覆盖到的情况（分支、边界、环境差异），只能临场发挥
- 指令含糊或前后矛盾，走了一段又回头
- 步骤顺序不对，后一步推翻了前一步
- 停下问了本不用问的，或者该停下确认的没停
- 免确认列表（`allowed-tools`）缺了 skill 本来就要跑的只读命令，反复弹权限确认
- hook 在不该提醒时提醒、该提醒时没提醒，提示看不懂或给错了建议；脚本报错或输出不对
- 最后走通的路比插件写的更直接

每条记下：在哪一步、发生了什么、多花了什么、**最后是怎么走通的**。走通的做法是改法的主要依据。

然后逐条判断该不该改插件：

| 原因 | 处理 |
| --- | --- |
| 插件本身缺了、写错了、写含糊了 | 改插件 |
| 插件写清楚了，是执行时没照做 | 一般不改。只有指令埋得太深、容易被跳过时，才调整它的位置或措辞，不要加重复的强调 |
| 只在这个项目成立（目录结构、脚本名、项目约定） | 不进插件，汇报时建议记到项目里（项目的 AGENTS.md、CLAUDE.md、rule 或项目 skill） |
| 偶发的环境问题（网络、凭据过期、服务故障） | 不改。只有这类故障常见、而插件完全没写怎么应对时才补 |
| 用户临时改了主意 | 不改 |

参数里用户说了卡在哪，以用户的说法为准；对话里看不出用户说的问题时，问用户细节，不要猜。

没有一条该改插件的：告诉用户各条为什么不改，停下。不要为了改而改。

## 3. 找到源头

**Codex**：只按第 1 步市场的 `marketplaceSource` 判定，插件条目里的 `source.path` 即使是本地路径也可能属于 Git 快照。

- `sourceType` 为 `local` 时，核对 `root` 是用户 checkout，按下面「本地市场」在 `<root>/<source>` 原地改，不提交。不要编辑 Codex 管理的市场快照或插件缓存。
- Git 市场用 `marketplaceSource.source` 里的仓库和可用的 ref，核对仓库地址（含 fork），从下方「其他」的克隆步骤继续。第 3 小步的安装副本取实际加载路径的插件根，或 `$CODEX_HOME/plugins/cache/lmk123/<plugin>/<已装版本>/`（默认 `CODEX_HOME=~/.codex`）。找不到副本时用源文件核实问题，注明无法比对。不要读取 Claude 的市场或安装记录。

**Claude Code** 按插件的加载方式判断在哪改：

- **本地插件目录**：base directory 不在 `~/.claude/plugins/cache/` 下，但它或某一级上级目录里有 `.claude-plugin/plugin.json`（用 `--plugin-dir` 加载的插件就是这样），那一级就是插件根目录。原地改，不提交。插件里的命令、hook 没有 base directory，用第 1 步问到的插件目录；第 1 步没问过、`~/.claude/plugins/installed_plugins.json` 里又找不到 `<plugin>@lmk123` 的，问用户插件目录在哪。
- **本地市场**：`known_marketplaces.json` 里 `lmk123` 的 `source` 是 `directory` 类型，它的 `path` 就是 cc-plugins 在本机的 checkout；指向本机一份 marketplace.json 文件的类型（如 `file`）同理，checkout 是这个文件所在的目录（`.claude-plugin/` 的上一级）。checkout 里可能有没推送的改动，在 `<checkout>/<source>` 下原地改，不提交。
- **其他**（`github` 等远程市场，最常见）：已安装的只是拷过来的副本，本机也不一定有 cc-plugins 的 checkout，所以把仓库重新克隆下来改：
  1. 定仓库：`source` 是 `github` 类型的，`<owner>/<repo>` 取它的 `repo`（用户添加的可能是 fork，PR 就开到这个仓库）；`git` 类型的 `url` 主机是 `github.com` 的，从 `url` 里取，`https://github.com/<owner>/<repo>.git` 和 `git@github.com:<owner>/<repo>.git` 两种写法都取主机后面那两段，去掉末尾的 `.git`；其他情况用 `lmk123/cc-plugins`。`<owner>/<repo>` 是从 `source` 里取到的，`source` 里有 `ref` 的一并记下；用 `lmk123/cc-plugins` 的不用 `source` 里的 `ref`。地址是 `https://github.com/<owner>/<repo>.git`。
  2. 克隆：先 `mktemp -d` 建临时目录并记下路径，再 `git clone --filter=blob:none <地址> <临时目录>/repo`。用部分克隆而不是 `--depth=1`：提交历史都在，第 4 步要看；文件内容用到才下载，克隆很快，但第 4 步查文件历史时会逐个下载旧版本，历史长时要等一会儿，不是卡住。克隆在当前工作目录之外，`cd` 过去不会保留到下一条命令，之后对它的 git 命令一律写成 `git -C <临时目录>/repo <子命令>`；这样写匹配不到免确认列表，会弹确认，是正常的。从这里起，不管在哪一步结束（交付完，或者用户放弃、发现不用改、改不了而提前停下），结束前都删掉这个临时目录；第 5 步存的补丁文件不在里面，不受影响。插件根目录按克隆下来的 `.claude-plugin/marketplace.json` 里 `<plugin>` 的 `source` 算。
     - 基准分支：没记下 `ref` 就用默认分支。记下了 `ref` 的，先 `git -C <临时目录>/repo ls-remote --heads origin refs/heads/<ref>` 确认它是分支，是就用它；查不到（是 tag 或提交），问用户 PR 要开到哪个分支。
     - 已有反馈 PR：`gh pr list --repo <owner>/<repo> --state open --limit 100 --json number,url,headRefName,headRepositoryOwner,headRepository`，找分支名是 `feedback/<plugin>` 或以 `feedback/<plugin>-` 开头的（lmk-market 的还要算改名前的 `feedback/lmk-feedback` 和 `feedback/lmk-feedback-…`）；同时以另一个更长的插件名 `feedback/<其他插件>` 开头的（如插件 `lean` 遇到 `feedback/lean-context-…`）算那个插件的，不算。有就列给用户，问是接着在它上面改，还是另开一个。接着改：`<分支>` 就是它的分支名；`headRepositoryOwner.login` 是 `<owner>` 的用 `git -C <临时目录>/repo switch -c <分支> origin/<分支>` 建出来，`<PR 远程>` 是 `origin`；是别人的（PR 来自 fork）就 `git -C <临时目录>/repo remote add pr-head https://github.com/<headRepositoryOwner.login>/<headRepository.name>.git`（fork 可能改过名，仓库名以 `headRepository.name` 为准），`git -C <临时目录>/repo fetch pr-head <分支>` 后从 `pr-head/<分支>` 建，`<PR 远程>` 是 `pr-head`；跳过下一条。
     - 新分支：`git -C <临时目录>/repo ls-remote --heads origin refs/heads/feedback/<slug>` 看远程有没有同名分支，没有就用 `feedback/<slug>`，有就加后缀（如 `feedback/<slug>-2`，再查一次）。定下的名字下文记作 `<分支>`，用 `git -C <临时目录>/repo switch -c <分支> origin/<基准分支>` 建出来。
  3. 拿基准分支上的文件（`git -C <临时目录>/repo show origin/<基准分支>:<文件在仓库里的路径>`）和本机安装的副本比对。不要读工作区：接着已有 PR 改时工作区是 PR 分支，PR 里还没合并的改动会被当成源头已经改过。Claude Code 的副本在 `installed_plugins.json` 的 `plugins` 里键为 `<plugin>@lmk123` 的记录的 `installPath` 下（同一个键有多条记录时挑 `projectPath` 是当前项目的，没有就挑用户级的；skill 的 base directory 就是 `<installPath>/skills/<name>`）。不要拿对话里加载的那份比：加载时调用参数的占位符等已经换成了实际内容，一定对不上。不一样说明安装之后源头改过：第 2 步的问题可能已经修了，修了的不再改，汇报时提醒用户更新插件。要改的问题都已经修了的：不提交、不开 PR，删掉临时目录，直接到第 6 步汇报。

无论哪一种，都**以源头现在的文件为准**来改，不要拿对话里加载的那份覆盖回去。

## 4. 改

先读仓库根目录和插件目录下的 README、AGENTS.md（旧版仓库没有 AGENTS.md 时读 CLAUDE.md），以及要改的文件全文，再动手。仓库不在当前工作目录下时，也要自己读这些规则。

要改动、删掉的句子或代码，先查它为什么这么写（下面的 git 命令都在源头所在的仓库里跑：克隆的写成 `git -C <临时目录>/repo …`，本地市场写成 `git -C <checkout> …`，本地插件目录写成 `git -C <插件根目录> …`）：先找到它现在的行号（Read 或 `nl -ba` 显示的行号即可），再用 `git log -L <起始行>,<结束行>:<文件> -s --format='%h %s'` 列出动过这几行的提交（不用 `/正则/` 形式：句子里常有 `(`、`*`、`$`，会报错或对到别处），找不到相关提交就用 `git log --oneline -- <文件>` 看整个文件的历史，再 `git show <提交>` 读提交信息和当时的改动。看起来多余的限制（不放进免确认列表的命令、多出来的确认、绕一步的写法）常常是有意的，弄清原因再决定改不改；原因仍然成立，就换一种不破坏它的改法。

- 每处改动都对应第 2 步的一条问题。不顺手做无关的重写、重排、润色。
- **改在问题发生的那一步**，写成在别的项目也成立的规则：去掉这次项目的名字、路径、具体数值，换成判断条件。写完自问一句：换一个项目用，这句话还对吗？
- **写最后走通的具体做法**：命令、参数、判断条件、遇到某种输出怎么办。不要只写「注意 X」「小心 Y」。
- 写现在该怎么做，不写经过：不出现「之前遇到过」「新增」「修复了」之类的话。
- 跟原文的语言、结构、口吻、列表写法保持一致。能改一句就不加一段，能在原有列表里加一条就不新开一节。
- 改 `allowed-tools` 时只加只读命令，或者调用这个 skill 时用户就已经同意的操作。免确认列表按前缀匹配：`Bash(git push:*)` 会连 `--force` 一起放行，这类有破坏性的命令宁可每次弹确认。
- 改了脚本的，补上或改好对应的测试；插件有测试的（如 `tests/` 目录），用 `node --test <插件根目录>/tests/*.test.mjs` 跑一遍（`--test` 后面要写测试文件，传目录会报 `Cannot find module`）。
- 改了 skill 的 `description`、`argument-hint` 或用法的，同步插件 README 等引用它的地方，以及同目录 `agents/openai.yaml` 里的 `short_description`；改了插件 `plugin.json` 的 `description` 的，同步插件 README、根目录 README，以及根目录 `.claude-plugin/marketplace.json` 里这个插件的 `description`。
- 升版本号：插件的 `.claude-plugin/plugin.json` 和根目录 `.claude-plugin/marketplace.json` 里这个插件的 `version` 一起升，修正升补丁号，新增或改变行为升次版本号。不升的话，装了插件的人更新不到这次改动。接着已有 PR 改的，那个 PR 已经升过就不再升。
- cc-plugins 是公开仓库：改动和后面的提交、PR 里都不能出现这次项目的名字、路径、代码片段、密钥等信息。
- 改完从头通读一遍改过的文件：前后有没有矛盾，步骤编号和「见第 N 步」的引用对不对。有 Claude CLI 时再跑 `claude plugin validate <仓库根目录>` 和 `claude plugin validate <插件根目录>`，都写绝对路径：仓库根目录在克隆的是 `<临时目录>/repo`，本地市场是 `<checkout>`，本地插件目录用 `git -C <插件根目录> rev-parse --show-toplevel` 查。当前工作目录不是这个仓库，写 `.` 会校验到别的目录。
- 在 Codex 中另用全新的临时目录作 `CODEX_HOME`，只在这个环境里运行 `codex plugin marketplace add "<仓库根目录>"`、`codex plugin add <plugin>@lmk123 --json` 和 `codex plugin list --marketplace lmk123 --json`，核对修改后的安装副本和版本。不要把测试市场加进用户配置。没装 Claude CLI 时注明跳过 Claude 校验。保留 Claude 的 frontmatter，手动调用的技能同步检查 `agents/openai.yaml` 里的 `policy.allow_implicit_invocation: false`。

## 5. 交付

- **本地插件目录、本地市场**：改完即可，不提交，让用户在 diff 里看。
- **克隆的**：提交，推送 `<分支>`，用 `gh pr create --repo <owner>/<repo> --base <基准分支> --head <分支>` 开 PR（克隆不在当前目录，gh 要靠 `--repo` 找仓库）。提交信息按 `git -C <临时目录>/repo log --oneline -10` 的风格写，PR 标题和描述照最近合并的 PR 写（`gh pr list --repo <owner>/<repo> --state merged --limit 5 --json title,body`）。描述逐条写「问题 → 改法」，不写这次项目的细节。
  - 第 3 步选了接着已有 PR 改的：`git -C <临时目录>/repo push <PR 远程> <分支>` 推到那个 PR 分支所在的远程，PR 跟着更新，不再 `gh pr create`；再用 `gh pr edit <PR 号> --repo <owner>/<repo> --body-file <文件>` 把新的「问题 → 改法」补进描述。推送被拒（PR 在别人的 fork 上，通常没有权限）就接不上了：问用户要不要另开一个 PR，要就照第 3 步「新分支」定个新名字，`git -C <临时目录>/repo branch -m <新名字>` 改名，按下面推送被拒的写法 fork 后开新 PR，描述里注明基于哪个 PR；不要就照最后一条存补丁。
  - 推送被拒（没有推送权限）：fork 会在用户账号下建一个仓库，先问用户要不要 fork 后开 PR。同意就 `gh repo fork <owner>/<repo> --clone=false`，从输出里取 fork 的 `<fork 所有者>/<fork 仓库>`（已经 fork 过的会提示已存在，照样取），`git -C <临时目录>/repo remote add fork https://github.com/<fork 所有者>/<fork 仓库>.git`，`git -C <临时目录>/repo push -u fork <分支>`（fork 里已有同名分支、推送被拒的，照第 3 步加后缀，用 `git -C <临时目录>/repo branch -m` 改名后再推），再 `gh pr create --repo <owner>/<repo> --base <基准分支> --head <fork 所有者>:<分支>`。
  - 用户不要 fork 或 fork 失败，就不推，用 `git -C <临时目录>/repo format-patch origin/<基准分支>..HEAD --stdout > <补丁文件>` 把提交连同提交信息存成补丁（用户可以直接 `git am`；接着已有 PR 改的，范围换成 `<PR 远程>/<分支>..HEAD`，只导出这次的提交，告诉用户补丁要应用在那个 PR 的分支上），补丁文件放在临时目录之外、用户以后还找得到的地方（如 `~/feedback-<slug>.patch`；已有同名文件的加后缀，如 `~/feedback-<slug>-2.patch`，不要覆盖），告诉用户完整路径。
  - 交付完删掉第 3 步建的临时目录。

## 6. 汇报

用几句话告诉用户，生效方式只写当前客户端的：

- 改了哪个插件的哪些文件，改动在哪（PR 链接，或原地改的文件路径）
- 每条问题和对应的改法，各一句
- 没改的问题各一句理由；属于项目特有的，建议记到项目哪里
- 生效方式（Codex）：远程 PR 创建或更新后，有 `attach_pull_request` 时关联完整链接。等合并后运行 `codex plugin marketplace upgrade lmk123`，用户级和当前项目启用的插件会一起更新，不用再 `codex plugin add`。只在项目里启用的插件要在那个项目里运行这条命令；市场已在别处更新过的不会再补，改为在项目里运行 `codex plugin add <plugin>@lmk123`，再从用户配置删掉它写入的 `[plugins."<plugin>@lmk123"]`，否则会对所有项目启用。本地市场跳过刷新，用 `codex plugin add <plugin>@lmk123` 更新已启用的插件。更新后新开会话。改了 hook 或它调用的脚本的，提醒用户在 `/hooks` 或桌面端的 Hooks 设置里重新信任，信任前不会运行。禁用的不要自动启用。
- 生效方式（Claude Code）：开了 PR 的等合并后 `claude plugin marketplace update lmk123` 并在 `/plugin` 里更新插件；本地市场里原地改的直接更新市场和插件；本地插件目录里改的，重新启动 Claude Code（照样带上 `--plugin-dir`）。当前会话里加载的还是旧版本
