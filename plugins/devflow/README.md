# devflow

开发流程（dev workflow）里只能由用户用斜杠命令主动调用的 skill 合集。这里的每个 skill 都在 frontmatter 里设了 `disable-model-invocation: true`，Claude 不会根据对话内容自行触发，只有你输入 `/devflow:<skill>` 时才执行。

## 安装

先添加市场（已添加过可跳过），再安装：

```
/plugin marketplace add lmk123/cc-plugins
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
