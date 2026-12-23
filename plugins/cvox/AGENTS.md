# AGENTS.md

cvox 是语音提醒插件的外壳：hook 调 `scripts/launcher.sh`，它下载、校验并启动 cvox-core（lmk123/cvox-core）这个 Go 二进制，判断和播报都在 core 里。

- 和 cvox-core 的接口（二进制名和子命令、`CLAUDE_PLUGIN_OPTION_*`、`.cvox.yml`、debug 日志格式、release 产物名）以 cvox-core README 的「Interface with the plugin」为准，改动两边同步
- `launcher.sh` 里 `cvox-core pin` 标记之间的版本号和校验和只用仓库根的 `scripts/update-cvox-core.sh <版本>` 改，改完按仓库约定升插件版本
- Codex 和 Claude Code 共用 hook。Codex 的 `cvox.conf` 只按键值读，不能当 shell 脚本执行。改启动脚本后跑 `node --test plugins/cvox/tests/*.test.mjs`
- 用户没配置过的 userConfig 项不会导出成 `CLAUDE_PLUGIN_OPTION_*`（声明了 `default` 也不导出），实际生效的是 core 的默认值，所以 `plugin.json` 里的 `default` 要和 core 保持一致
- 插件根不要建 `bin/`：它会进 Bash 工具的 PATH，claude.ai / Cowork 也拒装带顶层 `bin/` 的插件
- hook 一律 `async: true`，`launcher.sh` 任何失败都 `exit 0`；只挂 PermissionRequest、不挂 Notification（CLI 的权限框两个都触发，会响两次）
- 二进制没做 Apple 公证，只能用 curl / wget 下载（不带 quarantine 属性）；换成会加隔离标记的方式在 macOS 上就跑不起来
