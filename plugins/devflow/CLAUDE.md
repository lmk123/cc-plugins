# CLAUDE.md

devflow 是只能由用户用 `/devflow:<skill>` 主动调用的 skill 合集，每个 skill 在 `plugins/devflow/skills/<name>/SKILL.md`。

- 每个 skill 的 frontmatter 必须有 `disable-model-invocation: true`
- `allowed-tools` 按前缀匹配：`Bash(git -C:*)`、`Bash(gh pr merge:*)`、`Bash(git worktree remove:*)` 这类破坏性或放行任意子命令的前缀不加，留给权限确认；`Bash(git push -u:*)`、`Bash(git fetch:*)` 这类日常要用、但也会连带放行 `--force`、`+` refspec 的，可以加，正文里要写出确切的命令形式并注明只能用这种形式
- 新增或改名 skill 时更新 `plugins/devflow/README.md` 的 Skills 表格
