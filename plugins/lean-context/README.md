# lean-context

Claude Code 和 Codex 共用项目知识。单个文件的约束写成短注释，多个文件共用的约束写成 rule，流程写成 skill。只留下次还用得上的结论。

## 安装和调用

按[市场说明](../../README.md#使用)添加市场后安装。检查脚本和 hook 需要 Node.js。

| 用途 | Claude Code | Codex |
| --- | --- | --- |
| 安装 | `claude plugin install lean-context@lmk123` | `codex plugin add lean-context@lmk123`，再在 `/hooks` 或桌面端 Hooks 设置里检查并信任 PostToolUse |
| 判断并记录一条结论，也可自动触发 | `/lean-context:record` | `$lean-context:record` |
| 手动整理或体检，可附目录路径 | `/lean-context:organize` | `$lean-context:organize` |

organize 先给计划，获批后才改文件。Claude Code 用 plan mode 提交计划，还可以选择整理自动记忆（Codex 没有这部分）；Codex 在对话里提交计划。

大项目里注释多（候选摘录超过两组，每组约 8 万字符）时，计划只列注释的范围、判断标准和几个样例，批准后每组派一个子 agent 直接改，逐处结果在未提交的 `git diff` 里看，拿不准的不动、最后列出来。这样每段注释只读一遍，一轮就能做完。

Codex CLI 0.176.0 起，技能列表默认只给模型名字和位置，不带描述（见[官方说明](https://learn.chatgpt.com/docs/build-skills#skill-descriptions-in-codex-cli)），`record` 自动触发的机会会变少。可以直接输入 `$lean-context:record`，或者在 `~/.codex/config.toml` 里恢复描述，再重启 Codex：

```toml
[features]
omit_skill_descriptions = false
```

## 共用一份规则

- 项目指令写进 `AGENTS.md`，同目录 `CLAUDE.md` 只写一行 `@AGENTS.md`。如果两份都有独立内容，先用 organize 核对合并计划。只用 Claude Code 的项目可以保留原来的布局。
- 规则正文仍在 `.claude/rules/`。Claude Code 照常按 `paths` 自动加载。Codex 从根 `AGENTS.md` 的索引找到规则，按提示主动读取。索引只列适用范围和文件名，包含各子包。没有 `paths` 的规则适用于所在作用域的所有任务。
- 助手用编辑工具改规则会触发索引同步，Claude Code 里只在根已有索引或共享入口时才同步。同步的是被改规则所在 checkout 的索引，worktree 各管各的。`LEAN_CONTEXT_INDEX_HOOK=0` 可关闭这部分 hook。两个技能在 Codex 或共享项目里改完规则也会运行同步命令。
- 已有规则的项目要建索引，可以在 Codex 里运行 `$lean-context:organize`，也可以在仓库根直接运行下面的命令。终端或外部编辑器增删、移动规则或修改 `paths` 后也用这条命令。同步只更新根 `AGENTS.md` 中 `lean-context:rules:start` 和 `lean-context:rules:end` 之间的内容，首次运行时追加。标记损坏时先修复再重跑。

```bash
node <插件目录>/scripts/check.mjs --sync-index
```

## 它解决什么

不加约束时，助手会把项目知识往几个地方堆：

- **CLAUDE.md、AGENTS.md**：每条都常驻，越写越长，大部分内容和当前任务无关。
- **代码注释**：为什么这么写、以前的方案、实测数字，一段段写在代码里，读代码的人被迫看一遍。
- **rule 和文档**：每做一个需求、每排一次障，就落一份记录，攒成一个越来越大的历史包袱。

这些内容里，真正能让下一个助手少犯错的只是一小部分。lean-context 只留这一部分，其余的交给 git。

## 只记一种东西：结论

仓库里记下的每一条都是一条面向以后的结论：做 X、别做 Y、改 A 要同步 B，或者外部系统的「症状 → 原因 → 怎么办」。理由最多一句，只在它能帮人判断结论什么时候不再成立、或者防止结论被当成多余的东西删掉时才写。

经过、时间线、状态（「已上线」「尚未部署」）、实测流水、被否掉方案的论证都不写：它们照常写在 commit message 和 PR 描述里，代码里也不留指向它们的指针。想知道某段代码为什么这样写，`git blame` 从那几行就能找到对应的提交和 PR。

## 值不值得记

一条结论同时满足四条才记：

1. **有具体的错**：说得出「不知道这条，助手会做 X，结果是 Y」。X 也可以是一个判断或建议，比如偏离用户定下的方向、漏看该参考的竞品
2. **读仓库推不出来，或重新弄清代价高**：业务约定、仓库设置、外部系统的行为这类读代码看不出来的
3. **拦不住**：类型检查、测试、lint、CI、运行时报错都拦不下
4. **静默或代价高**：错了不报错，或者是线上事故、账单、数据损坏这类难回滚的

最常见的来源是：用户在会话里纠正过的做法，真实环境出过的错，外部系统的实测特性，一旦出错就无法挽回的操作，还有用户定下的业务方向（写成「遇到 X 类决策时，先 / 按 Y」；公不公开先问用户，不公开的写进被 `.gitignore` 忽略的 `CLAUDE.local.md`）。助手自己读代码查出来的不记，下一个助手也查得出来。

拿不准时不记：漏记一条，代价是某次多查几分钟，或者被用户再纠正一次；多记一条，代价是永久的。

## 放在哪

| 内容 | 去处 | 什么时候进 context |
| --- | --- | --- |
| 任何任务都可能违反的硬约束 | `AGENTS.md` 或 `CLAUDE.md`，一条一行 | 根指令常驻 |
| 只和一个文件（或其中一段代码、一个配置条目）有关的 | 代码注释，紧贴相关代码，1–3 行 | 读到那段代码时 |
| 几个文件共用的（一类文件的约定、一个目录的坑、"改 A 必须同步 B"），或没法写注释的文件（JSON、lockfile、生成物） | `.claude/rules/<领域>/<name>.md`，带 `paths:`，不超过 10 行 | 读/改到匹配文件时 |
| 有步骤的流程 | `.claude/skills/` 或 `.agents/skills/` 下的 `<name>/SKILL.md` | 启动时只有 description，Codex CLI 0.176.0 起默认只有名字和位置 |
| 个人偏好 / 环境绑定 | 不进仓库，留在自动记忆 | — |

没有别的去处。写不下的（注释超过 3 行、rule 超过 10 行）先删经过和数字；还写不下，就是几件事混在了一起，按「谁需要知道」拆开，或者写成 skill、脚本。

monorepo 中，只涉及一个包的内容放进该包自己的项目指令或规则目录，跨包内容放在仓库根。

### 为什么单个文件不用 rule

`paths` 只匹配一个文件的 rule，碰到这个文件就整条加载，助手只读文件的一部分时也一样，所以它在 token 上和写在文件里的注释没区别，反而离代码更远、定位不到函数。rule 的优势在于一条覆盖很多文件，所以只留给几个文件共用的内容。

### 外部系统的特性写在哪

写在那个系统自己的配置条目旁边，带上观测日期：

```ts
  {
    // 2026-11 实测：429 是业务报错（余额或分组问题），不是限流，别按限流退避重试
    site: 'example-relay',
```

下次碰到这个站，助手一定会读它的配置，知识就在眼前。日期告诉读的人这条还有多可信：外部系统随时会变，对不上了就该重测。

## 怎么起作用

**写入端**

- `lean-context:record`：要记一条项目知识时，先判断它是不是一条结论、过不过门槛，再决定写到哪里。
- 根项目指令的「更多上下文」里有一行常驻的写入约定，让助手默认不把背景写成长注释、文档，也不只记在自动记忆里。
- comment hook（PostToolUse）：助手写入 4 行以上的独立注释块时，提醒它注释只留一条结论和最多一句理由，经过留给 commit 和 PR。只提醒、不阻断，JSDoc、license、行尾注释不算。设环境变量 `LEAN_CONTEXT_COMMENT_HOOK=0` 可关闭。

**读取端**

Claude Code 原生加载规则。Codex 按生成的索引读取，实际效果取决于助手是否遵循项目指令。

**整理与体检**

- `lean-context:organize` 整理已有项目，已经采用这套结构的项目则做体检，默认以删减为目标。
- `scripts/check.mjs`：确定性检查，skill 会自动调用，也可以手动跑：

  ```bash
  node <插件目录>/scripts/check.mjs [路径] [--comments]
  ```

  默认只读。检查共享入口、已启用的规则索引是否过期、`AGENTS.md` 和 `.agents/skills/` 下的内容。也检查 rule 的 `paths` 是否生效、rule 是否过长、单文件 rule、`@` import、CLAUDE.md 里带原因的行、`.claude/rules/` 和 `.claude/skills/` 有没有被 `.gitignore` 忽略、`CLAUDE.local.md` 有没有漏忽略或已经提交进仓库、`.claude/` 下有没有不会被加载的文档；另列一块「修剪候选」（过宽的 rule、强调泛滥、带日期和状态的叙述），开头给出每个作用域的规模。有错误时退出码为 1。

  整理注释时，`--comment-groups` 把候选分组（没进 git 的文件不收，只列出名字），`--comment-excerpts` 取出候选注释和前后几行代码，`--verify-comments` 核对改动过的源码是不是只动了注释（默认和 `HEAD` 比，`--base=<提交>` 换成别的提交）。

  没有依赖，接 CI 时把 `check.mjs` 连同 `lib/` 目录一起复制进项目。

## 改造前后

改造前，`apps/web/src/api/retry.ts`：

```ts
// 重试次数固定为 3。以前是 5 次，但上游网关连续 5 次失败
// 会把客户端 IP 拉黑 10 分钟，线上出过一次事故。
// 首次 + 3 次重试 = 4 次，留一次余量。
// 试过在网关前加熔断，和网关限流叠加后导致长时间不可用，放弃了。
// 退避从 200ms 起指数增长。
const MAX_RETRY = 3;
```

改造后：

```ts
// 重试上限 3：网关连续 5 次失败会封 IP 10 分钟（首次 + 3 次重试，留一次余量）
// 别在网关前加熔断：和网关限流叠加后会长时间不可用
const MAX_RETRY = 3;
```

"以前是 5 次、出过一次事故"是经过，留给 commit；熔断方案怕有人重新提，写成一条「别做」；退避读代码就看得出来，删掉。

完整规范见 [references/layout.md](references/layout.md)，模板见 [references/templates.md](references/templates.md)。
