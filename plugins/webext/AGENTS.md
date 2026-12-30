# AGENTS.md

webext 是浏览器扩展开发相关的 skill 合集，每个 skill 在 `plugins/webext/skills/<name>/SKILL.md`。

- skill 里只写各项目都成立的做法和商店后台的实测特性；某个项目特有的（商品 ID、文件路径、命令、文案、隐私权答案）放进那个项目里：材料和脚本放项目目录，位置和命令记在项目的 `.claude/webext-release.md`（模板在 `references/release-config.md`），不进插件。这个配置 release 读、store-assets 写，改了配置项时同步模板和这两个 skill
- 会推送、发 release 或提交商店审核的 skill，frontmatter 必须有 `disable-model-invocation: true`，对应的 `agents/openai.yaml` 设 `policy.allow_implicit_invocation: false`
- `allowed-tools` 只放只读命令；推送、上传、提交审核留给权限确认
- release 用 `playwright-cli` 连专用 profile 的调试端口，不要改成 Playwright 的 `--extension` 模式或其他靠浏览器扩展操作的工具：Chrome 不让扩展的 `chrome.debugger` 接管 `chrome.google.com`，商店后台就在这个域名上（2026-12 用 Chrome 159 实测，报 `The extensions gallery cannot be scripted`）
