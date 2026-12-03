# CLAUDE.md

devflow 是只能由用户用 `/devflow:<skill>` 主动调用的 skill 合集，每个 skill 在 `plugins/devflow/skills/<name>/SKILL.md`。

- 每个 skill 的 frontmatter 必须有 `disable-model-invocation: true`
- `allowed-tools` 按前缀匹配：不要加 `Bash(git -C:*)`、`Bash(gh pr merge:*)`、`Bash(git worktree remove:*)` 这类会放行任意子命令或强制写法的前缀，破坏性命令留给权限确认
- 正文里用到被 `allowed-tools` 放行的命令时，写出确切的命令形式，并注明只能用这种形式
- 新增或改名 skill 时更新 `plugins/devflow/README.md` 的 Skills 表格
