# devflow

开发流程技能合集，支持 Claude Code 和 Codex。除 `pr-review-loop` 外仅在用户主动调用时执行；`pr-review-loop` 开出来修旧问题的独立会话、接手已做完任务的会话，会自己调用它走完流程，不用你再调用，其他会话里助手只在你点名时才用它。

## 安装

先添加市场（已添加过可跳过），再安装，然后新开会话：

| | Claude Code | Codex |
| --- | --- | --- |
| 添加市场 | `claude plugin marketplace add https://github.com/lmk123/cc-plugins.git` | `codex plugin marketplace add lmk123/cc-plugins` |
| 安装 | `claude plugin install devflow@lmk123` | `codex plugin add devflow@lmk123` |

调用时参数紧跟 skill 名，例如 `/devflow:recap 最近 7 天`，在 Codex 里是 `$devflow:recap 最近 7 天`。只想试用时可先用只读的 `explain`。执行命令时的权限确认按各自客户端的设置来，skill 里的 `allowed-tools` 只对 Claude Code 生效。

## 两端的差异

流程都一样，只有这几处不同：

- `move-to-worktree` 默认建的分支和目录：Claude Code 是 `claude/<名字>` 和 `.claude/worktrees/<名字>`，Codex 是 `codex/<名字>` 和 `.worktrees/codex/<名字>`。
- `prune-claude` 在两端都默认清理 `claude` 前缀，清理 Codex 的分支要在参数里写 `codex`。
- `recap` 和 `prune-claude` 只看得到当前客户端的会话。没有会话工具时会说明缺少的来源。
- `pr-review-loop` 在 Claude Code 里需要桌面应用，做任务和每轮审查都开新的子会话。Codex 由当前会话在独立工作树里做任务和修复，每轮审查用新的审查子代理或 `codex review`，都不可用时由当前会话审查并说明。修旧问题的独立会话、接手已做完任务的会话，Claude Code 是先开子会话再提到顶层，Codex 是用 `create_thread` 新建。Claude Code 里开会话或归档子会话被自动模式拦下时，会给一个按钮问你，你同意后再做一次：任务会话、review 会话开不成，流程走不下去，当场就问；开修旧问题的会话和归档等流程走完再一起问，旧问题的会话还是开不成的给出可以直接用的命令。

`pr-review-loop` 只能在调用它的那一轮里免确认开会话，之后各轮开 review 会话、归档子会话仍可能被自动模式拦下。被拦过的，流程会提醒你加允许规则。想一直放行，在下面任一级设置里加（已有 `permissions.allow` 的，把这两条并进去）：只在这个仓库、只对自己生效的加在主 checkout 的 `.claude/settings.local.json`；对仓库所有人生效的加在主 checkout 的 `.claude/settings.json` 并提交；自己的所有项目都生效的加在 `~/.claude/settings.json`。

```json
{
  "permissions": {
    "allow": [
      "mcp__ccd_session__start_session",
      "mcp__ccd_session_mgmt__archive_session"
    ]
  }
}
```

代价是在那一级的范围里，自动模式不再检查这两个工具。

## Skills

| Claude Code | Codex | 作用 |
| --- | --- | --- |
| `/devflow:push-pr` | `$devflow:push-pr` | 把当前分支推送到它所属 PR 的远程分支，再检查 PR 标题和描述是否还符合整个 PR 的改动，过时就直接改写 |
| `/devflow:push-base [分支]` | `$devflow:push-base [分支]` | 不开 PR，把当前改动（含未提交的）提交并直接推到远程的 base 分支，默认取远程默认分支（通常是 `main`）；当前在别的分支上时，推的是这个分支的提交，推完切到 base 分支并更新它，原分支保留；远程有新提交时，要推的提交里没有 merge 提交就自动 rebase，否则先问；绝不强推 |
| `/devflow:move-to-worktree [名字]` | `$devflow:move-to-worktree [名字]` | 从当前提交新建 worktree（名字不给就按改动起），把未提交的改动（暂存区、未暂存、未跟踪文件，暂存状态照旧）搬过去，原 checkout 恢复干净，在新 worktree 接着做；按 `.worktreeinclude` 复制 `.env` 这类被忽略的文件；已提交、没推送的提交不搬，新分支本来就带着，原分支不动；当前在默认分支以外的分支上时，不新建分支，把这个分支连同改动一起搬进 worktree（目录名取分支名），原 checkout 切回默认分支 |
| `/devflow:pr-review-loop [任务 \| issue / PR \| 补充要求]` | `$devflow:pr-review-loop [任务 \| issue / PR \| 补充要求]` | 按计划做任务并开 PR（支持 issue 编号或链接），或接手同仓库的 open PR。任务已经在聊天里做完的，不带参数调用就行：把这次任务的改动提交推送，没有 PR 就先开一个，再开一个顶层的新会话跑后面的流程，不占用当前会话；聊天里定过的决定和你说过的限制（比如不要合并）会一起带过去，和任务不相干的改动留在原处，当前在主 checkout 的 PR 分支上、没有未提交的改动时切回 base 分支；想留在当前会话里跑就在参数里说明。只做了一部分或分不清时会先问你。每轮审查后分级、修复、推送并同步标题和描述，只修这个 PR 带来的会导致错误行为的 bug，原本就有的旧问题自己判断值不值得修，值得修的当场另开独立会话，照同样的流程修（改动小的合成一个会话，改动大的各一个），计划要你去那里审批，原 PR 不等它们。每轮之后自己决定下一步：修了会导致错误行为的 bug 就再审一轮，同一处反复出 bug 就换个改法再审，没有这类 bug 且 CI 通过就直接合并并清理。和 base 有冲突时自己合并 base 解决，解决的结果也会 review。除了任务的计划，只在五轮还没收敛、要拆 PR 或改变你要的功能、CI 失败等情况停下问你，中途随时可以提修改。清理默认包括接手的 PR 远程分支，曾当过其他 PR 的 base 或有新提交时保留。最后尝试快进本地 base 分支，把停在 PR 分支上的主 checkout 切回 base 分支，并删掉本地的 PR 分支（上面有没进 PR 的提交时保留）。详见[完整流程](skills/pr-review-loop/SKILL.md) |
| `/devflow:release` | `$devflow:release` | 对比 monorepo 的 `main` 和 `production` 分支，列出要发布的 app、顺序和方式，以及各个 PR 里写的上线要求；你确认后合并进 `production`、按顺序部署并完成这些要求，并确保本地 `production` 与远程一致 |
| `/devflow:upgrade-deps` | `$devflow:upgrade-deps` | 把 pnpm 项目里 `package.json` 的依赖全部升到最新版本；全局 pnpm（官方安装脚本装的）用 `pnpm self-update` 升级，项目里钉的 pnpm 版本（`packageManager` 等）一起改；依赖要用浏览器的（Playwright、Puppeteer、Extension.js 等），把浏览器也升到最新；最后跑类型检查、lint、测试、构建验证，改动留在工作区不提交 |
| `/devflow:setup-browser-cli [playwright \| chrome-devtools \| both]` | `$devflow:setup-browser-cli [playwright \| chrome-devtools \| both]` | 给项目配置 `playwright-cli` 或 `chrome-devtools` 命令行，让编程助手不靠 MCP 操作浏览器：锁定版本装成开发依赖，写好配置、使用约定和官方 skill，把项目里对应的浏览器 MCP 和文档里的旧引用换掉，最后实际打开页面验证；不带参数时按项目现有的 MCP 选，都没有就用 `playwright-cli`。配过的项目再运行就是升级，沿用原来的 CLI 和连接方式。改动留在工作区不提交 |
| `/devflow:cleanup` | `$devflow:cleanup` | 关掉当前会话开过的开发服务（`npm run dev`、`extension dev` 等）、后台任务、预览服务器、终端标签页、容器，以及 Playwright MCP、`playwright-cli`、`chrome-devtools` 等打开的浏览器，释放端口和资源；只关本会话开的，拿不准的先问你 |
| `/devflow:prune-claude [前缀]` | `$devflow:prune-claude [前缀]` | 找出已经无用的 `claude` 开头（前缀可改）的本地分支、远程分支和 worktree：分支已在 base 里或对应 PR 已合并才算无用，有 open PR、有未合并提交、有未提交改动、仍有项目会话在用的都保留；列清单给你确认后删除。worktree 里有被 git 忽略的文件（`.env`、依赖目录等）时，先逐个列出并标明是否和主 checkout 相同，你确认没用才删 |
| `/devflow:recap [范围]` | `$devflow:recap [范围]` | 隔几天回到项目时用：回想项目是干什么的、最近做了什么（提交、合并的 PR、项目会话）、还有什么没收尾（未提交改动、未合并分支、open PR、等你回复的会话）、已经在规划什么（issue、TODO、会话里说过要做的），最后给出有依据的下一步建议；只读，不改任何东西 |
| `/devflow:explain [问题 \| 需求]` | `$devflow:explain [问题 \| 需求]` | 用大白话、从产品角度解释，给不看代码的人判断要不要做：不带参数时把上一段主要的回答重讲一遍，也可以指定只重讲哪部分；带新问题时查清楚再用大白话回答；带需求时先讲做了有什么改进、不做会怎样、代价多大，等你说做再动手。原来的风险、不确定的地方会保留，用户感觉不到的改动会直说；只解释，不改任何东西 |

## 新增 skill

在 `skills/<name>/SKILL.md` 新建文件，frontmatter 至少包含：

```yaml
---
name: <name>
description: <一句话说明，显示在斜杠命令菜单里>
disable-model-invocation: true
---
```

同目录下再建 `agents/openai.yaml`：

```yaml
interface:
  display_name: "<菜单名称>"
  short_description: "<简短说明>"
policy:
  allow_implicit_invocation: false
```

两处开关分别控制 Claude Code 和 Codex 的自动调用，都要保留（目前只有 `pr-review-loop` 有意放开）。接受参数的，正文里写一句「调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）」。流程只写一套，两端的命令、工具、路径不同时就地标出来。加完更新上面的表格，并把 `plugin.json` 和根目录 `marketplace.json` 里的版本号一起升级。
