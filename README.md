# cc-plugins

lmk123 自用的 [Claude Code](https://docs.claude.com/en/docs/claude-code) 插件市场。

## 使用

添加市场：

```bash
claude plugin marketplace add lmk123/cc-plugins
```

安装插件：

```bash
claude plugin install lean-context@lmk123
```

或在 Claude Code 交互界面中使用 `/plugin marketplace add lmk123/cc-plugins` 和 `/plugin install lean-context@lmk123`。

更新市场：

```bash
claude plugin marketplace update lmk123
```

### 换环境后检查插件

换了电脑或重装后，在项目目录里打开 Claude Code（命令行或 Claude Desktop 都行），把下面这段发给它：

```text
帮我检查这台电脑上 lmk123 市场（lmk123/cc-plugins）的插件装好没有：

1. 运行 `claude --version` 确认装了 Claude Code 命令行（在 Claude Desktop 里用时可能还没装）。没装就用官方安装方式装上，不用问我：macOS / Linux 运行 `curl -fsSL https://claude.ai/install.sh | bash`，Windows 运行 `powershell -NoProfile -Command "irm https://claude.ai/install.ps1 | iex"`。装完当前终端找不到 `claude` 的话，后面的命令改用安装输出里给的完整路径（macOS / Linux 一般是 `~/.local/bin/claude`，Windows 一般是 `~/.local/bin/claude.exe`，即 `%USERPROFILE%\.local\bin\claude.exe`）。
2. 运行 `claude plugin marketplace list --json`：没有 lmk123 就运行 `claude plugin marketplace add https://github.com/lmk123/cc-plugins.git`，有就运行 `claude plugin marketplace update lmk123`；已有的 lmk123 来源不是这个 git URL（比如 github 源）的话，最后告诉我，不要自己删了重加（删市场会连带卸载它的插件）。
3. 运行 `claude plugin list --json`，确认 devflow@lmk123 和 lmk-feedback@lmk123 都有一条 scope 为 user 且已启用的记录（对所有项目生效）。没装的用 `claude plugin install <插件>@lmk123 --scope user` 装上，装了没启用的用 `claude plugin enable <插件>@lmk123 --scope user` 启用。这两个不用问我。
4. 看当前项目的 `.claude/settings.json`：
   - enabledPlugins 里有 "devflow@lmk123": true 或 "lmk-feedback@lmk123": true：第 3 步确认这个插件在用户级已装好并启用后，把这条从项目的 enabledPlugins 里删掉，删完 enabledPlugins 空了就把这个键也删掉，不用问我。第 3 步没装好的先留着，最后告诉我。值为 false 的是项目有意关掉的，不要动。
   - enabledPlugins 里已有 "lean-context@lmk123": true：项目已经决定要用，直接确认本机装好了，没装就运行 `claude plugin install lean-context@lmk123 --scope project`，不用问我。
   - 没有 lean-context：先问我这个项目要不要装，不是每个项目都要装。我同意了再运行 `claude plugin install lean-context@lmk123 --scope project`。必须写进 `.claude/settings.json`，不要用 --scope local，也不要写进 `.claude/settings.local.json`；如果 `.claude/settings.local.json` 里已经有它，问我要不要挪到 `.claude/settings.json`。
   - extraKnownMarketplaces.lmk123 的值应为 {"source": {"source": "git", "url": "https://github.com/lmk123/cc-plugins.git"}}。已有但写成 github 源（{"source": "github", "repo": "lmk123/cc-plugins"}）就改成这个，不管项目装没装 lean-context；写成其他形式（比如本地目录）的先问我。项目装了 lean-context 但没有这一项就补上，不然别的电脑打开项目不会提示安装。处理完上面几条后 enabledPlugins 里已经没有值为 true 的 @lmk123 插件的话，问我要不要删掉 extraKnownMarketplaces.lmk123（留着的话别的电脑打开项目仍会提示添加市场，却没有插件可装）。
5. 最后列出三个插件各自的状态、你改了什么，以及前面说要最后告诉我的情况；装了或启用了插件的话，提醒我运行 /reload-plugins 或重启 Claude Code 才会生效。
```

### 在项目中共享插件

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

## 插件列表

| 插件 | 说明 |
| --- | --- |
| [lean-context](plugins/lean-context) | 只把 Claude 不知道就会做错的结论记进项目：单个文件的写成紧贴代码的短注释，多个文件共用的写成 rule，流程写成 skill，硬约束才进 CLAUDE.md；经过、历史、实测流水留给 commit 和 PR；兼容 monorepo 与单仓库 |
| [devflow](plugins/devflow) | 只能由用户用斜杠命令主动调用的 skill 合集，Claude 不会自行触发 |
| [lmk-feedback](plugins/lmk-feedback) | 在用 cc-plugins 插件卡壳、绕路的那个对话里调用：复盘问题出在插件哪里，把通用的改进写回 cc-plugins 仓库并开 PR |

## 目录结构

```
.
├── .claude-plugin/
│   └── marketplace.json        # 市场清单，列出所有插件
└── plugins/
    └── <plugin-name>/
        ├── .claude-plugin/
        │   └── plugin.json     # 插件清单
        ├── commands/           # 斜杠命令（*.md）
        ├── agents/             # 子代理（*.md）
        ├── skills/             # skills（<name>/SKILL.md）
        ├── hooks/hooks.json    # hooks
        ├── .mcp.json           # MCP servers
        └── README.md
```

只需创建用得到的目录即可。

## 新增插件

1. 在 `plugins/` 下新建目录，例如 `plugins/my-plugin/`。
2. 创建 `plugins/my-plugin/.claude-plugin/plugin.json`（可参考 [lean-context](plugins/lean-context/.claude-plugin/plugin.json)）。
3. 按需添加 `commands/`、`agents/`、`skills/`、`hooks/` 等组件。
4. 在 [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json) 的 `plugins` 数组中登记该插件。
5. 校验：

   ```bash
   claude plugin validate .
   claude plugin validate plugins/my-plugin
   ```

6. 本地调试：`claude plugin marketplace add ./` 后安装测试。

## License

[MIT](LICENSE)
