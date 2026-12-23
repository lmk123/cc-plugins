# AGENTS.md

lmk123 自用的插件市场。Claude Code 和 Codex 共用市场清单 `.claude-plugin/marketplace.json` 和各插件的 `plugins/<name>/.claude-plugin/plugin.json`。

## 约定

- 改了插件里用户会用到的文件（skill、hook、脚本、references）时，同一个 PR 里把 `plugins/<name>/.claude-plugin/plugin.json` 和 `.claude-plugin/marketplace.json` 里该插件的 `version` 一起升，一个 PR 只升一次
- 插件的 `description` 在 `plugin.json`、`marketplace.json`、根 README 插件表格三处保持一致
- 新增、改名、删除插件或 skill 时，同步根 README 的插件表格和插件 README 里的表格、命令；新增、改名、删除插件时还要同步 lmk-market 的 check-plugins skill 里 `allowed-tools` 按插件名列的 `claude plugin install` / `update` 条目，漏了运行时会弹权限确认
- 每个 skill 都要有 `agents/openai.yaml`：frontmatter 有 `disable-model-invocation: true` 的设 `policy.allow_implicit_invocation: false`，漏了 Codex 会自动调用它，不报错。改 `description` 时同步其中的 `short_description`
- 插件、skill、命令不要叫 `feedback`：Claude Desktop 会拦截它，skill、命令叫这个名字时 `/` 菜单里连带插件前缀一起列不出来，只能手打全名；插件叫这个名字时手打全名也只会弹出桌面 App 自己的反馈弹窗。和其他内置命令同名不一定受影响（`recap` 实测正常），不要只因为重名就改名
- skill 和 README 只写一套通用流程，Claude Code 和 Codex 的命令、工具、路径不同时，在那一步就地标出差异（几处对应的用对照表），不要按客户端分成两套流程，也不要另插一段「Codex 怎么做、跳过下文哪些」。只有一端才有的步骤在标题里写明「仅 Claude Code」
- 文档、skill、commit message、PR 都用简体中文；只涉及一个插件的 commit 标题写成 `<插件>：<改动>`
- 改完插件清单或结构后跑 `claude plugin validate .` 和 `claude plugin validate plugins/<name>`；后者报「CLAUDE.md at the plugin root is not loaded」是预期的，插件根的 CLAUDE.md 只给开发本仓库用，不要删
- 本地调试插件：Claude Code 用 `claude plugin marketplace add ./`，Codex 先 `export CODEX_HOME="$(mktemp -d)"` 再 `codex plugin marketplace add .`（日常环境里已有同名的 Git 市场时会被拒绝），然后安装测试，这几步写在同一条命令里（环境变量不会保留到助手的下一条命令，会装进日常环境）

## 项目规则

- 共用规则只改同目录的 `AGENTS.md`，`CLAUDE.md` 只保留一行 `@AGENTS.md`。改插件前先读 `plugins/<name>/AGENTS.md`，从仓库根启动 Codex 时也要读
- 记项目知识：只记助手不知道就会做错、读代码推不出来、测试和 lint 拦不住、错了不报错或代价高的结论（被纠正过的做法、外部系统的实测特性、不可逆操作的约束），一条结论最多带一句理由。只涉及一个文件的写成紧贴代码的短注释，几个文件共用的写进 `.claude/rules/`，流程写成 skill（装了 lean-context 插件就用 `lean-context:record`）。经过、状态、实测流水留在 commit 和 PR 里，不写进仓库文件，也不留指针；不写成长注释，也不只记在自动记忆里。改动让已有的结论不再成立时，同一次改动里改掉或删掉

<!-- lean-context:rules:start -->

## Codex 规则索引（自动生成）

仅 Codex 使用。读写文件前先读所有匹配的规则。路径相对仓库根或注明的包目录，按 gitignore 语义匹配，目录包含子目录。

- 所有任务 → `.claude/rules/project-instructions.md`
- `plugins/*/skills`、`plugins/*/references` → `.claude/rules/skills/guard-criteria.md`

<!-- lean-context:rules:end -->
