# AGENTS.md

lmk-market 是针对 lmk123 市场本身的 skill 合集，每个 skill 在 `plugins/lmk-market/skills/<name>/SKILL.md`：`check-plugins` 检查本机装好本市场的插件，`improve-plugin` 给 cc-plugins 里的插件（包括它自己）开反馈 PR。

- 每个 skill 的 frontmatter 必须有 `disable-model-invocation: true`，对应的 `agents/openai.yaml` 设 `policy.allow_implicit_invocation: false`
- check-plugins 要能在没装任何本市场插件的新电脑上被两个客户端直接读来照做（根 README 给的是它在 main 上的 raw 地址），改路径时同步根 README
- `allowed-tools` 按前缀匹配，会改安装状态的 `claude plugin` 子命令（install、enable、update、uninstall）只放具体到插件名的，不放 `Bash(claude plugin uninstall:*)` 这种能作用于任意插件的前缀；`list` 这类只读的可以放通配
