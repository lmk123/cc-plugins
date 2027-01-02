# AGENTS.md

devflow 是由用户主动调用（Claude Code 用 `/devflow:<skill>`，Codex 用 `$devflow:<skill>`）的 skill 合集，只有 `pr-review-loop` 助手也能自己调用，每个 skill 在 `plugins/devflow/skills/<name>/SKILL.md`。

- 除 `pr-review-loop` 外，每个 skill 的 frontmatter 保留 `disable-model-invocation: true`，同级 `agents/openai.yaml` 设 `policy.allow_implicit_invocation: false`。`pr-review-loop` 这两处都要保持放开：它 review 时开出的独立会话要由助手调用它来修旧问题，`handoff-pr` 开出的会话也要由助手调用它来 review PR。它会自动合并 PR、删远程分支，改 `description` 时保留「什么时候不用」的界定
- 参数统一写成「调用参数：`$ARGUMENTS`（可以为空；没被替换成实际内容时，取用户调用时附带的文字）」：Claude Code 会替换这个变量，Codex 不会
- Claude Code 的 `allowed-tools` 按前缀匹配：`Bash(git -C:*)`、`Bash(gh pr merge:*)`、`Bash(git worktree remove:*)` 这类破坏性或放行任意子命令的前缀不加，留给权限确认；`Bash(git push -u:*)`、`Bash(git fetch:*)` 这类日常要用、但也会连带放行 `--force`、`+` refspec 的，可以加，正文里写出确切的命令形式；被拒后容易被改成强制写法的（推送、更新本地分支的 fetch）还要注明只能用这种形式
