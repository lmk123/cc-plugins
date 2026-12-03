# lmk-feedback

给 cc-plugins 里的所有插件（包括 lmk-feedback 自己）提反馈 PR。在用某个插件卡壳、绕了路的那个对话里调用，Claude 会复盘问题出在插件的哪里（skill、命令、hook、脚本或参考文档），把在别的项目也成立的改进写回 cc-plugins 仓库并开 PR。

skill 在 frontmatter 里设了 `disable-model-invocation: true`，Claude 不会自行触发，只有你输入 `/lmk-feedback`（或全名 `/lmk-feedback:lmk-feedback`）时才执行。

## 安装

先添加市场（已添加过可跳过），再安装：

```
/plugin marketplace add lmk123/cc-plugins
/plugin install lmk-feedback@lmk123
```

装过旧名 `feedback` 的，先 `/plugin uninstall feedback@lmk123` 再装：改名后市场里没有 `feedback` 了，旧插件更新不到新版本。

## 用法

```
/lmk-feedback [插件名或 <插件>:<skill>] [哪里卡住了]
```

`/lmk-feedback` 被别的命令占用时，用全名 `/lmk-feedback:lmk-feedback`。

参数都可以省略：不点名时按对话里用过的插件判断，用过多个、分不清时会问你。

- **从 GitHub 安装的插件**：把 cc-plugins 克隆到临时目录，开 `feedback/<插件>-<skill 或命令>` 分支（问题涉及插件多个部分时只有 `feedback/<插件>`）提交、推送并开 PR，不合并；已有同一插件的反馈 PR 时会问你接着改还是另开。没有推送权限时先问你要不要 fork 后开 PR，不 fork 就存成补丁文件。
- **本地市场**（`claude plugin marketplace add ./`）或 **`--plugin-dir` 加载的插件**：直接改本机 checkout 里的文件，不提交。
- 只属于当前项目的问题建议记到项目里，不进插件；cc-plugins 以外的 skill 不处理。
