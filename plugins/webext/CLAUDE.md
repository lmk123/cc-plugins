# CLAUDE.md

webext 是浏览器扩展开发相关的 skill 合集，每个 skill 在 `plugins/webext/skills/<name>/SKILL.md`。

- skill 里只写各项目都成立的做法和商店后台的实测特性；某个项目特有的（商品 ID、文件路径、命令、文案、隐私权答案）放进那个项目的配置文件（release 的是 `.claude/webext-release.md`，模板在 `references/release-config.md`），不进插件。改了 release 读的配置项时同步模板
- 会推送、发 release 或提交商店审核的 skill，frontmatter 必须有 `disable-model-invocation: true`
- `allowed-tools` 只放只读命令；推送、上传、提交审核留给权限确认
