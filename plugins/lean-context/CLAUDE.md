# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

lean-context 的规范在 `references/layout.md`（模板在 `references/templates.md`），skill `record` 和 `organize` 都以它为准；`scripts/check.mjs` 做规范里能确定性校验的部分，`scripts/comment-hook.mjs` 是 `hooks/hooks.json` 挂的 PostToolUse 提醒。

- 跑全部测试：`node --test plugins/lean-context/tests/*.test.mjs`；跑单个文件：`node --test plugins/lean-context/tests/check.test.mjs`
- `scripts/` 只用 Node 内置模块，不引第三方依赖
- 改 `check.mjs` 的检查项时，同步 `references/layout.md`「检查脚本」一节和 README 里对检查脚本的描述
- 改规范时 `references/layout.md`、`skills/record/SKILL.md`、`skills/organize/SKILL.md`、README 里说法要一致
- skill 里引用插件内文件用 `${CLAUDE_PLUGIN_ROOT}` 开头的路径
