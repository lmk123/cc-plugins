# AGENTS.md

devflow 是由用户主动调用（Claude Code 用 `/devflow:<skill>`，Codex 用 `$devflow:<skill>`）的 skill 合集，只有 `pr-review-loop` 助手也能自己调用，每个 skill 在 `plugins/devflow/skills/<name>/SKILL.md`。

- 除 `pr-review-loop` 外，每个 skill 的 frontmatter 保留 `disable-model-invocation: true`，同级 `agents/openai.yaml` 设 `policy.allow_implicit_invocation: false`。`pr-review-loop` 这两处都要保持放开：它为修旧问题、为交接已经做完的任务开出的会话，要由助手调用它来走流程；不要改成关掉开关、让 prompt 叫新会话直接读 `SKILL.md`，这样开会话被自动模式以 Undermining Oversight 拒绝过。放开后助手容易在普通会话里主动提议跑它，改 `description` 时保留开头「什么时候才用、不要提议」的界定
- `pr-review-loop` 里开修旧问题的会话、归档子会话这类容易被自动模式拦下的操作，都由发起流程的会话做，不放进 review 子会话：会话里没有用户说过的话时，自动模式大多会拦；被拦后在当前会话里用按钮问用户，同意后再做一般能过
- `pr-review-loop` 的 `allowed-tools` 只放开会话的工具，不放归档的：官方文档写明这里的授权到调用 skill 那一轮结束、再收到消息时就清掉，第一个会话就在那一轮开；归档和后面各轮的会话都在之后的轮次，写进来用不上，要一直放行只能由用户在本地级、项目级或用户级设置的 `permissions.allow` 里加
- 参数统一写成「调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）」：Claude Code 会替换这个变量，Codex 不会
- Claude Code 的 `allowed-tools` 按前缀匹配：`Bash(git -C:*)`、`Bash(gh pr merge:*)`、`Bash(git worktree remove:*)` 这类破坏性或放行任意子命令的前缀不加，留给权限确认；`Bash(git push -u:*)`、`Bash(git fetch:*)` 这类日常要用、但也会连带放行 `--force`、`+` refspec 的，可以加，正文里写出确切的命令形式；被拒后容易被改成强制写法的（推送、更新本地分支的 fetch）还要注明只能用这种形式
