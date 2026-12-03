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
| `/devflow:ppr` | 把当前分支推送到它所属 PR 的远程分支，再检查 PR 标题和描述是否还符合整个 PR 的改动，过时就直接改写 |
| `/devflow:pr-review-loop <任务>` | 开一个带 worktree、计划模式的子会话完成任务并开 PR，绑定到当前会话；再依次开三个子会话对 PR 做 `/code-review`、修复全部发现、推送并同步 PR 标题和描述；最后给出总结，你确认后合并 PR，归档子会话并清理本地分支、worktree 和远程分支。仅限 Claude 桌面应用 |
| `/devflow:release` | 对比 monorepo 的 `main` 和 `production` 分支，列出要发布的 app、顺序和方式；你确认后合并进 `production`、按顺序部署，并确保本地 `production` 与远程一致 |
| `/devflow:improve-skill [skill 名 / 哪里卡住了]` | 在用某个 skill 卡壳或绕路的那个对话里调用：复盘这个 skill 哪里缺了、写错了、写含糊了，把在别的项目也成立的改进写回源头。插件 skill 一般克隆源仓库开 PR（不合并；推不上去时存成补丁，源仓库不在 GitHub 上的只推分支），本地市场或 `--plugin-dir` 加载的插件和项目、用户 skill 一样原地改；只属于当前项目的问题建议记到项目里，不进 skill |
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

## 从 wf 改名

0.6.0 起插件从 wf 改名为 devflow，skill 和用法不变，命令前缀从 `/wf:` 换成 `/devflow:`（如 `/devflow:ppr`）。已经装了 wf 的，要卸掉旧的、装新的。先卸载再更新市场：更新后的市场里已经没有 wf 了。

```bash
claude plugin uninstall wf@lmk123
claude plugin marketplace update lmk123
claude plugin install devflow@lmk123
```

- 当初用 `--scope project` 或 `--scope local` 装的，卸载和安装都要带同样的 `--scope`，否则 `uninstall` 会报插件没装，`install` 会装到用户范围。
- 市场已经更新过（手动更新过，或开着自动更新）的，照样先跑 `uninstall`。它报错卸不掉的话，到对应范围的 settings 里把 `enabledPlugins` 中的 `wf@lmk123` 那一项删掉：用户范围是 `~/.claude/settings.json`，`project` 是项目的 `.claude/settings.json`，`local` 是 `.claude/settings.local.json`。然后再装 devflow。
- settings 里 `Skill(wf:…)` 这类权限规则要改成 `Skill(devflow:…)`。
