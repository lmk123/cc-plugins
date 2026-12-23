# AGENTS.md

webext 是浏览器扩展开发相关的 skill 合集，每个 skill 在 `plugins/webext/skills/<name>/SKILL.md`。

- skill 里只写各项目都成立的做法和商店后台的实测特性；某个项目特有的（商品 ID、文件路径、命令、文案、隐私权答案）放进那个项目里：材料和脚本放项目目录，位置和命令记在项目的 `.claude/webext-release.md`（模板在 `references/release-config.md`），不进插件。这个配置 release 读、store-assets 写，改了配置项时同步模板和这两个 skill
- 会推送、发 release 或提交商店审核的 skill，frontmatter 必须有 `disable-model-invocation: true`，对应的 `agents/openai.yaml` 设 `policy.allow_implicit_invocation: false`
- `allowed-tools` 只放只读命令；推送、上传、提交审核留给权限确认
- 插件自带的 MCP 服务器在 `.mcp.json`：改服务器名时同步 release skill 里的工具名（`allowed-tools` 和正文），对不上不报错：`allowed-tools` 对不上只会多弹权限确认，正文对不上会被当成插件这份用不了；release 用到的工具分属 input、navigation、debugging 三类，这三类的类别开关不能关
