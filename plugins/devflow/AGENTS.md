# AGENTS.md

devflow 是只能由用户主动调用（Claude Code 用 `/devflow:<skill>`，Codex 用 `$devflow:<skill>`）的 skill 合集，每个 skill 在 `plugins/devflow/skills/<name>/SKILL.md`。

- 每个 skill 的 frontmatter 保留 `disable-model-invocation: true`，同级 `agents/openai.yaml` 设 `policy.allow_implicit_invocation: false`。两端共用 `SKILL.md`，保留 Claude 的 `$ARGUMENTS`，Codex 从本次显式调用后的文字取参数
- Claude Code 的 `allowed-tools` 按前缀匹配：`Bash(git -C:*)`、`Bash(gh pr merge:*)`、`Bash(git worktree remove:*)` 这类破坏性或放行任意子命令的前缀不加，留给权限确认；`Bash(git push -u:*)`、`Bash(git fetch:*)` 这类日常要用、但也会连带放行 `--force`、`+` refspec 的，可以加，正文里写出确切的命令形式；被拒后容易被改成强制写法的（推送、更新本地分支的 fetch）还要注明只能用这种形式
