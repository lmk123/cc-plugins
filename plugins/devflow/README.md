# devflow

开发流程（dev workflow）里只能由用户用斜杠命令主动调用的 skill 合集。这里的每个 skill 都在 frontmatter 里设了 `disable-model-invocation: true`，Claude 不会根据对话内容自行触发，只有你输入 `/devflow:<skill>` 时才执行。

## 安装

先添加市场（已添加过可跳过），再安装：

```
/plugin marketplace add https://github.com/lmk123/cc-plugins.git
/plugin install devflow@lmk123
```

## Skills

| 命令 | 作用 |
| --- | --- |
| `/devflow:push-pr` | 把当前分支推送到它所属 PR 的远程分支，再检查 PR 标题和描述是否还符合整个 PR 的改动，过时就直接改写 |
| `/devflow:push-base [分支]` | 不开 PR，把当前改动（含未提交的）提交并直接推到远程的 base 分支，默认取远程默认分支（通常是 `main`）；当前不在 base 分支上就直接停下；远程有新提交时，要推的提交里没有 merge 提交就自动 rebase，否则先问；绝不强推 |
| `/devflow:move-to-worktree [名字]` | 从当前提交新建 worktree（`.claude/worktrees/<名字>`，分支 `claude/<名字>`，名字不给就按改动起），把未提交的改动（暂存区、未暂存、未跟踪文件，暂存状态照旧）搬过去，原 checkout 恢复干净，再把当前会话切进新 worktree；按 `.worktreeinclude` 复制 `.env` 这类被忽略的文件；已提交、没推送的提交不搬，新分支本来就带着，原分支不动；当前在默认分支以外的分支上时，不新建分支，把这个分支连同改动一起搬进 worktree（目录名取分支名），原 checkout 切回默认分支 |
| `/devflow:pr-review-loop <任务 \| issue / PR>` | 开一个带 worktree、计划模式的子会话完成任务并开 PR，绑定到当前会话（调用前在当前会话里聊过需求的，把讨论摘要传给子会话，子会话也能按需读这段对话的原文，每次读要你批准）；参数是 issue 编号或链接时，子会话按 issue 做任务、PR 里关联它；是开着的 PR 时，跳过这一步直接绑定那个 PR（只处理同一个仓库里的 PR，不处理 fork 发来的）；再一轮一轮开子会话对 PR 做 `/code-review`，按项目的取舍标准给发现分级（工具本来会拒绝、实际用法里罕见的标为「接受的风险」，不修），修复其余发现、推送并同步 PR 标题和描述，最多三轮，只有某一轮修了会导致错误行为的 bug、又不像是该换个办法时才开下一轮，否则提前结束；最后给出总结，逐条列出接受的风险，分析各轮发现是否在收敛、建议合并还是再加一轮 review（或换个办法，并拿出具体改法），你可以选再来一轮 review、要求修改（小改动由当前会话临时切到 PR head 直接改，大的才开子会话，改完都直接再来一轮 review），或确认后合并 PR，归档子会话并清理本地分支和远程分支（接手已有 PR 时也一并删远程分支，当过别的 PR 的 base 的不删，GitHub 拒绝删或合并后又被推了新提交的跳过，删了的附恢复命令），残留的 worktree 不删，有改动或还在原分支上的列给你，再把本地 base 分支安全地快进到远程最新；当前会话的主 checkout 还停在 PR 分支上、又没有未提交改动的，切回 base 分支。流程中途你提的、和 PR 无关的小事直接在当前会话做，不另开会话。仅限 Claude 桌面应用 |
| `/devflow:release` | 对比 monorepo 的 `main` 和 `production` 分支，列出要发布的 app、顺序和方式；你确认后合并进 `production`、按顺序部署，并确保本地 `production` 与远程一致 |
| `/devflow:upgrade-deps` | 把 pnpm 项目里 `package.json` 的依赖全部升到最新版本；全局 pnpm（官方安装脚本装的）用 `pnpm self-update` 升级，项目里钉的 pnpm 版本（`packageManager` 等）一起改；依赖要用浏览器的（Playwright、Puppeteer、Extension.js 等），把浏览器也升到最新；最后跑类型检查、lint、测试、构建验证，改动留在工作区不提交 |
| `/devflow:cleanup` | 关掉当前会话开过的开发服务（`npm run dev`、`extension dev` 等）、后台任务、预览服务器、终端标签页、容器，以及 Playwright MCP 等打开的浏览器，释放端口和资源；只关本会话开的，拿不准的先问你 |
| `/devflow:prune-claude [前缀]` | 找出已经无用的 `claude` 开头（前缀可改）的本地分支、远程分支和 worktree：分支已在 base 里或对应 PR 已合并才算无用，有 open PR、有未合并提交、有未提交改动、属于还开着的 Claude 会话的都保留；列清单给你确认后删除。worktree 里有被 git 忽略的文件（`.env`、依赖目录等）时，先逐个列出并标明是否和主 checkout 相同，你确认没用才删 |
| `/devflow:recap [范围]` | 隔几天回到项目时用：回想项目是干什么的、最近做了什么（提交、合并的 PR、Claude 会话）、还有什么没收尾（未提交改动、未合并分支、open PR、等你回复的会话）、已经在规划什么（issue、TODO、会话里说过要做的），最后给出有依据的下一步建议；只读，不改任何东西 |
| `/devflow:explain [问题 \| 需求]` | 用大白话、从产品角度解释，给不看代码的人判断要不要做：不带参数时把上一段主要的回答重讲一遍，也可以指定只重讲哪部分；带新问题时查清楚再用大白话回答；带需求时先讲做了有什么改进、不做会怎样、代价多大，等你说做再动手。原来的风险、不确定的地方会保留，用户感觉不到的改动会直说；只解释，不改任何东西 |

## 新增 skill

在 `skills/<name>/SKILL.md` 新建文件，frontmatter 至少包含：

```yaml
---
name: <name>
description: <一句话说明，显示在斜杠命令菜单里>
disable-model-invocation: true
---
```

漏掉 `disable-model-invocation: true` 的话，Claude 会按 `description` 自行判断何时调用，就违背了这个插件的用途。加完记得更新上面的表格，并把 `plugin.json` 和根目录 `marketplace.json` 里的版本号一起升级。
