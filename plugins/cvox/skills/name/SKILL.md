---
name: name
description: 在项目根写 .cvox.yml，设置 cvox 语音提醒里念的项目名
argument-hint: "<播报时念的项目名>"
disable-model-invocation: true
allowed-tools:
  - Read
  - Edit(//**/.cvox.yml)
  - Write(//**/.cvox.yml)
  - Bash(git rev-parse --show-toplevel)
---

# 设置播报用的项目名

用户主动调用本技能就是同意创建或修改 `.cvox.yml`，不用再问。只动这一个文件。

新的项目名在 Claude Code 中取 `$ARGUMENTS`，在 Codex 中取用户本次调用 `$cvox:name` 时附带的文字。

## 1. 找到文件

**Codex**：在会话工作目录运行 `git rev-parse --show-toplevel`，在输出目录下写 `.cvox.yml`，包括当前 linked worktree。不在 git 仓库时用会话工作目录。下文的 Read、Write、Edit 用当前可用的文件读取和补丁工具完成。

**Claude Code**：目标文件是 `${CLAUDE_PROJECT_DIR}/.cvox.yml`：cvox 播报时先在这个目录找它。在 Claude Desktop 的 worktree 会话里，这个目录是主检出的根目录，不是当前 worktree，照样写在这里。如果上面这个路径里还留着字面的 `${CLAUDE_PROJECT_DIR}`（没被替换），改用 `git rev-parse --show-toplevel` 的输出；不在 git 仓库里就用当前目录。

## 2. 确定名字

参数去掉首尾空白后就是名字。参数为空时：文件已存在就先告诉用户现在的 `project` 值，然后问用户要用什么名字，拿到回答再继续；不要自己起名字。

名字只由文字（汉字、字母、数字等）、空格、`-`、`_`、`.` 组成，不以 `-` 开头，也不是 `null`、`Null`、`NULL`（YAML 会读成空值）时原样写；否则写成 YAML 双引号字符串，名字里的 `\` 和 `"` 前各加一个 `\`。

## 3. 写入

- **文件不存在**：用 Write 写成下面两行（Claude Code 保留示例注释，Codex 将其中的 Claude Code 换成 Codex）：

  ```yaml
  # cvox: the project name spoken in Claude Code voice notifications.
  project: <名字>
  ```

- **文件已存在**：先 Read。有顶层的 `project:` 行（行首就是 `project:`，前面没有缩进）就只用 Edit 改这一行的值；没有就在文件末尾加一行 `project: <名字>`。其他行（注释、别的字段）原样保留。

## 4. 汇报

告诉用户写到了哪个文件、名字是什么，并提醒：

- 下一次播报就会用新名字，不用重启会话
- 这个文件是给项目提交的：提交后其他检出和 worktree 也会用这个名字；不想提交就把它加进 `.gitignore`
- 文件不在当前工作目录下时（Claude Desktop 的 worktree 会话），说明它写在了主检出里，要提交得在主检出里提交
