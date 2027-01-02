# AGENTS.md

devflow 是只能由用户主动调用（Claude Code 用 `/devflow:<skill>`，Codex 用 `$devflow:<skill>`）的 skill 合集，每个 skill 在 `plugins/devflow/skills/<name>/SKILL.md`。

- 每个 skill 的 frontmatter 保留 `disable-model-invocation: true`，同级 `agents/openai.yaml` 设 `policy.allow_implicit_invocation: false`。`pr-review-loop` 为修旧问题、`handoff-pr` 为交接 PR 开出的会话要走 `pr-review-loop` 的流程，靠 prompt 让它们读 `SKILL.md` 的绝对路径来执行，不要为此放开自动调用：放开后助手会在普通会话里主动提议跑它
- 参数统一写成「调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）」：Claude Code 会替换这个变量，Codex 不会
- Claude Code 的 `allowed-tools` 按前缀匹配：`Bash(git -C:*)`、`Bash(gh pr merge:*)`、`Bash(git worktree remove:*)` 这类破坏性或放行任意子命令的前缀不加，留给权限确认；`Bash(git push -u:*)`、`Bash(git fetch:*)` 这类日常要用、但也会连带放行 `--force`、`+` refspec 的，可以加，正文里写出确切的命令形式；被拒后容易被改成强制写法的（推送、更新本地分支的 fetch）还要注明只能用这种形式
