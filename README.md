# cc-plugins

lmk123 自用的 [Claude Code](https://docs.claude.com/en/docs/claude-code) 和 Codex 插件市场。五个插件均支持两端。

## 使用

### Codex

先添加市场，再按需安装插件。已经添加过市场的跳过第一条命令。

```bash
codex plugin marketplace add lmk123/cc-plugins
codex plugin add lean-context@lmk123
codex plugin add devflow@lmk123
codex plugin add cvox@lmk123
codex plugin add webext@lmk123
codex plugin add lmk-market@lmk123
```

本地开发见[新增插件](#新增插件)第 6 步。新会话里用 `$插件:技能` 调用，例如 `$devflow:explain 这个项目是做什么的？`。

- [lean-context](plugins/lean-context) 用 `$lean-context:record` 记一条结论，`$lean-context:organize` 整理项目。信任 PostToolUse hook 后，编辑规则时会自动更新 `AGENTS.md` 里的规则索引。
- [cvox](plugins/cvox) 安装后在 `/hooks` 或桌面端的 Hooks 设置里检查并信任三个 hook，再用 `$cvox:name 我的应用` 设置播报名。
- [webext](plugins/webext) 用 `$webext:store-assets` 准备材料，用 `$webext:release` 发版。两端共用项目发布配置。
- [lmk-market](plugins/lmk-market) 用 `$lmk-market:check-plugins` 检查和更新 Codex 插件，用 `$lmk-market:improve-plugin` 反馈问题。新电脑还没装插件时，也可以让 Codex 读取[检查步骤原文](https://raw.githubusercontent.com/lmk123/cc-plugins/main/plugins/lmk-market/skills/check-plugins/SKILL.md)并按 Codex 一节执行。

更新市场，用户级和当前项目启用的插件会一起更新（2026-12 用 Codex CLI 0.172.0 实测），然后新开会话：

```bash
codex plugin marketplace upgrade lmk123
```

只在其他项目里启用的不会更新，到那个项目里运行 `$lmk-market:check-plugins`。

cvox、lean-context 带 hook，更新后 Codex 要求重新审查的，在 `/hooks` 或桌面端的 Hooks 设置里信任后才会运行。

### Claude Code

添加市场：

```bash
claude plugin marketplace add https://github.com/lmk123/cc-plugins.git
```

安装插件：

```bash
claude plugin install lean-context@lmk123
```

或在 Claude Code 交互界面中使用 `/plugin marketplace add https://github.com/lmk123/cc-plugins.git` 和 `/plugin install lean-context@lmk123`。

更新市场：

```bash
claude plugin marketplace update lmk123
```

### 换环境后检查插件（Claude Code）

换了电脑或重装后，在项目目录里打开 Claude Code（命令行或 Claude Desktop 都行），按 lmk-market 的 [`check-plugins`](plugins/lmk-market/skills/check-plugins/SKILL.md) skill 检查插件装好没有：补装 Claude Code 命令行、添加或更新市场、装好用户级的 devflow、lmk-market 和 cvox（卸掉当前项目里和用户级重复的 devflow / lmk-market / cvox 项目级、local 级安装），整理当前项目的插件设置，给本机各项目补装设置里启用的本市场插件，并把已装的插件更新到最新版本。

- 已经装了 lmk-market：输入 `/lmk-market:check-plugins`。
- 还没装 lmk-market（新电脑）：把下面这句发给 Claude：

  ```text
  用 curl -fsSL 下载 https://raw.githubusercontent.com/lmk123/cc-plugins/main/plugins/lmk-market/skills/check-plugins/SKILL.md 读原文（不要用 WebFetch，它可能只给摘要），按里面的步骤检查这台电脑上 lmk123 市场的插件
  ```

### 在项目中共享插件（Claude Code）

以项目范围（`--scope project`）安装插件时，Claude Code 只会往项目的 `.claude/settings.json` 写入 `enabledPlugins`，不会记录市场来源。换一台没添加过本市场的电脑打开项目，Claude Code 不认识 `lmk123`，会直接跳过这些插件，也不会提示安装。

要让其他电脑（或其他协作者）打开项目时自动提示安装，需要在 `.claude/settings.json` 里手动补上 `extraKnownMarketplaces`：

```json
{
  "extraKnownMarketplaces": {
    "lmk123": {
      "source": {
        "source": "git",
        "url": "https://github.com/lmk123/cc-plugins.git"
      }
    }
  },
  "enabledPlugins": {
    "lean-context@lmk123": true
  }
}
```

提交后，在新电脑上打开项目并信任该文件夹时，Claude Code 会先提示添加 `lmk123` 市场，再提示安装 `enabledPlugins` 中的插件。`extraKnownMarketplaces` 要在信任文件夹后才生效。

### 在项目中共享插件（Codex）

在项目的 `.codex/config.toml` 里写上市场来源和要启用的插件，然后提交：

```toml
[marketplaces.lmk123]
source_type = "git"
source = "https://github.com/lmk123/cc-plugins.git"

[plugins."lean-context@lmk123"]
enabled = true
```

在新电脑上信任这个项目并打开 Codex 会话，会自动下载市场、装好插件，不另外提示，只在这个项目里启用（2026-12 用 Codex CLI 0.172.0 实测）。第一次会话里看不到插件就新开一个。插件带的 hook 仍要每个人自己信任。

- 开会话前直接运行 `codex plugin list` 会报市场加载失败，先运行 `codex plugin marketplace upgrade lmk123`。
- 本机的 `lmk123` 市场已经是最新时，新开会话和 `marketplace upgrade` 都不会补装或更新只在项目里启用的插件，也不提示（例如市场刚在别的项目里更新过）。这时在项目里运行 `$lmk-market:check-plugins`。没装 lmk-market 的，手动在项目里运行 `codex plugin add <插件>@lmk123`，再把 `~/.codex/config.toml` 里的 `[plugins."<插件>@lmk123"]` 恢复原样（原来没有就删掉），否则会对所有项目启用。

## 插件列表

| 插件 | 说明 |
| --- | --- |
| [lean-context](plugins/lean-context) | 为 Claude Code 和 Codex 记录与整理项目知识。单文件约束写成短注释，多文件约束共用 .claude/rules/，自动为 Codex 生成规则索引，支持单仓库和 monorepo |
| [devflow](plugins/devflow) | 开发流程技能合集，仅在用户主动调用时执行，支持 Claude Code 和 Codex |
| [lmk-market](plugins/lmk-market) | 针对 lmk123 市场本身的 skill 合集：换环境后检查本市场的插件装好没有；在用插件卡壳、绕路的对话里复盘问题，把通用的改进写回 cc-plugins 仓库并开 PR |
| [cvox](plugins/cvox) | 语音提醒：出现权限确认框和任务完成时用系统语音播报，带上项目名；运行时 cvox-core 首次使用时从 GitHub 下载并校验 |
| [webext](plugins/webext) | 浏览器扩展开发相关的 skill 合集：生成 Chrome 网上应用店的上架材料，发布新版本并提交审核；自带发版用的 chrome-devtools MCP 服务器 |

## 目录结构

```
.
├── .claude-plugin/
│   └── marketplace.json        # 市场清单，列出所有插件
├── scripts/                    # 仓库维护脚本，不随插件分发
└── plugins/
    └── <plugin-name>/
        ├── .claude-plugin/
        │   └── plugin.json     # 插件清单
        ├── commands/           # 斜杠命令（*.md），Codex 会转成技能，见「新增插件」
        ├── agents/             # 子代理（*.md），仅 Claude Code
        ├── skills/             # skills（<name>/SKILL.md，Codex 的菜单和调用设置在 <name>/agents/openai.yaml）
        ├── hooks/hooks.json    # hooks
        ├── .mcp.json           # MCP servers
        ├── AGENTS.md           # 开发这个插件的规则
        ├── CLAUDE.md           # 只写 @AGENTS.md
        └── README.md
```

只需创建用得到的目录即可。

## 维护项目规则

根目录和每个插件目录都只维护一份 `AGENTS.md`，同目录的 `CLAUDE.md` 只写 `@AGENTS.md`。这些文件供开发本仓库使用，安装插件后需要执行的流程写在技能里。

## 新增插件

1. 在 `plugins/` 下新建目录，例如 `plugins/my-plugin/`。
2. 创建 `plugins/my-plugin/.claude-plugin/plugin.json`（可参考 [lean-context](plugins/lean-context/.claude-plugin/plugin.json)）。
3. 按需添加 `skills/`、`hooks/` 等组件。两端都要用的功能写成 skill：Codex 会忽略 `agents/`，把 `commands/<name>.md` 转成名为 `source-command-<name>` 的技能（2026-12 用 Codex CLI 0.172.0 实测）。只允许手动调用的技能，`SKILL.md` 的 frontmatter 设 `disable-model-invocation: true`，同目录的 `agents/openai.yaml` 设 `policy.allow_implicit_invocation: false`，分别对 Claude Code 和 Codex 生效。有开发规则要记时，按上一节建 `AGENTS.md` 和 `CLAUDE.md`。
4. 在 [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json) 的 `plugins` 数组中登记该插件。
5. 校验：

   ```bash
   claude plugin validate .
   claude plugin validate plugins/my-plugin
   ```

6. 本地调试：Claude Code 用 `claude plugin marketplace add ./`，然后安装测试。Codex 用临时的 `CODEX_HOME`，否则已经添加过 Git 来源的 lmk123 市场时会报 already added from a different source：

   ```bash
   export CODEX_HOME="$(mktemp -d)"
   codex plugin marketplace add .
   codex plugin add my-plugin@lmk123
   codex debug prompt-input hi
   ```

   最后一条列出 Codex 实际载入的内容，不用登录。只能手动调用的技能不在其中。要真正对话，先在这个环境里运行 `codex login`。调试完运行 `unset CODEX_HOME`，回到日常环境。

## License

[MIT](LICENSE)
