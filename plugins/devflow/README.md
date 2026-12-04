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
| `/devflow:push-base [分支]` | 不开 PR，把当前改动（含未提交的）提交并直接推到远程的 base 分支，默认取远程默认分支（通常是 `main`）；当前不在 base 分支上就直接停下；远程有新提交时，能安全 rebase（本地提交没推到别处、没有 merge 提交）就自动 rebase，否则先问；绝不强推 |
| `/devflow:pr-review-loop <任务>` | 开一个带 worktree、计划模式的子会话完成任务并开 PR，绑定到当前会话；再依次开三个子会话对 PR 做 `/code-review`、修复全部发现、推送并同步 PR 标题和描述；最后给出总结，你确认后合并 PR，归档子会话并清理本地分支、worktree 和远程分支，再把本地 base 分支安全地快进到远程最新。仅限 Claude 桌面应用 |
| `/devflow:release` | 对比 monorepo 的 `main` 和 `production` 分支，列出要发布的 app、顺序和方式；你确认后合并进 `production`、按顺序部署，并确保本地 `production` 与远程一致 |
| `/devflow:upgrade-deps` | 把 pnpm 项目里 `package.json` 的依赖全部升到最新版本；全局 pnpm 按原来的安装方式（brew、npm、Corepack、官方脚本等）升级，项目里钉的 pnpm 版本（`packageManager` 等）一起改；依赖要用浏览器的（Playwright、Puppeteer、Extension.js 等），把浏览器也升到最新；最后跑类型检查、lint、测试、构建验证，改动留在工作区不提交 |
| `/devflow:cleanup` | 关掉当前会话开过的开发服务（`npm run dev`、`extension dev` 等）、后台任务、预览服务器、终端标签页、容器，以及 Playwright MCP 等打开的浏览器，释放端口和资源；只关本会话开的，拿不准的先问你 |
| `/devflow:check-plugins` | 换了电脑或重装后检查 lmk123 市场的插件：补装 Claude Code 命令行、添加或更新市场、装好用户级的 devflow 和 lmk-feedback；整理当前项目的 `.claude/settings.json`（删掉和用户级重复的 devflow / lmk-feedback，问你要不要装 lean-context，把市场来源改成 git 源）；把已装的插件更新到最新版本；最后汇报各插件状态、版本变化和改动 |
| `/devflow:prune-claude [前缀]` | 找出已经无用的 `claude` 开头（前缀可改）的本地分支、远程分支和 worktree：分支已在 base 里或对应 PR 已合并才算无用，有 open PR、有未合并提交、有未提交改动、属于还开着的 Claude 会话的都保留；列清单给你确认后删除。worktree 里有被 git 忽略的文件（`.env`、依赖目录等）时，先逐个列出并标明是否和主 checkout 相同，你确认没用才删 |
| `/devflow:recap [范围]` | 隔几天回到项目时用：回想项目是干什么的、最近做了什么（提交、合并的 PR、Claude 会话）、还有什么没收尾（未提交改动、未合并分支、open PR、等你回复的会话）、已经在规划什么（issue、TODO、会话里说过要做的），最后给出有依据的下一步建议；只读，不改任何东西 |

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
