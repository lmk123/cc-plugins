# AGENTS.md

lean-context 的规范在 `plugins/lean-context/references/layout.md`（模板在 `plugins/lean-context/references/templates.md`），skill `record` 和 `organize` 都以它为准；`plugins/lean-context/scripts/check.mjs` 做规范里能确定性校验的部分，`plugins/lean-context/scripts/comment-hook.mjs` 是 `plugins/lean-context/hooks/hooks.json` 挂的 PostToolUse 提醒和索引同步入口。

- 跑全部测试：`node --test plugins/lean-context/tests/*.test.mjs`；跑单个文件：`node --test plugins/lean-context/tests/check.test.mjs`
- `plugins/lean-context/scripts/` 只用 Node 内置模块，不引第三方依赖
- 改 `plugins/lean-context/scripts/` 下检查或提醒的判定（`check.mjs`、`comment-hook.mjs`、`lib/`）时，同步 `plugins/lean-context/references/layout.md`「检查脚本」「hook」两节和 `plugins/lean-context/README.md` 里对应的描述
- 改规范时 `plugins/lean-context/` 下的 `references/layout.md`、`references/templates.md`、`skills/record/SKILL.md`、`skills/organize/SKILL.md`、`README.md` 说法要一致
- skill 里引用插件内文件时统一写 `${CLAUDE_PLUGIN_ROOT}`，文首说明没被替换成实际路径时用本 `SKILL.md` 所在目录向上两级的绝对路径：Claude Code 会替换这个变量，Codex 不会
