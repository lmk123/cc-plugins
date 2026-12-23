# Codex 中的 PR 审查循环

本页的步骤编号对应同目录的 `SKILL.md`。用户主动调用即要求完成任务、开 PR 或接手已有 PR，逐轮审查并推送修复。**合并和清理必须等用户看过最新总结、明确同意后才做**。只用当前环境提供的工具，权限按 Codex 设置执行。

## 0–1. 从任务、issue 或 PR 开始

参数为空就问用户。按第 0 步区分三种输入，沿用仓库、状态和错误处理规则。已有 PR 直接到第 2 步。

任务或 issue 先结合当前对话调研，列出计划，等用户同意再改。普通任务用 `gh repo view --json nameWithOwner` 确定 `<repo-ref>`，issue 沿用第 0 步的仓库。按项目约定选 base，没约定用目标仓库的默认分支。用 `git remote -v` 确定对应远程，取最新 base，在独立目录里做任务：

```bash
git fetch <remote> refs/heads/<base>
git worktree add -b codex/<任务名> "<新目录>" FETCH_HEAD
```

新目录可用 `mktemp -d` 返回的目录下的 `worktree`。所有操作都显式指定工作目录，记下本流程新建的目录和分支。按计划实现、验证、提交，`git push -u <remote> HEAD:refs/heads/codex/<任务名>`，用 `gh pr create --repo <repo-ref> --base <base> --head codex/<任务名>` 指定标题和正文。issue 模式在正文写 `Closes #<n>`。推送失败保留现场并汇报。

## 2. 确认 PR

用第 2 步末尾的 `gh pr view` 和远程匹配规则记录 PR 信息，拒绝 fork。桌面端有 `attach_pull_request` 就用完整 PR 链接关联当前会话。不开自动修复或自动合并。用 `gh pr view <pr-url> --json autoMergeRequest` 查到已开启自动合并时，先让用户关闭，以免确认前就合并。

## 3. 逐轮审查

1. 用 `gh pr view <pr-url> --json state,headRefOid,headRefName,baseRefName` 取当前信息，仅处理 OPEN。分别 fetch 远程 base 和 head（写全 `refs/heads/`），每次立即用 `git rev-parse FETCH_HEAD` 记下 SHA。head 与 PR 对不上就重新核对。用 `git worktree add --detach "<新目录>" <head-sha>` 建独立的审查目录，不重置用户的工作区。后续轮次在这份干净的审查目录用 `git switch --detach <head-sha>`，有未提交改动先停下说明。
2. 每轮用一个新的只读审查子代理，给它审查目录、任务、前几轮修复和接受的风险，检查 `git diff <base-sha>...HEAD` 及相关上下文、测试。没有子代理时可在审查目录跑 `codex review --base <base-sha>`。两者都不可用就明确说明由当前会话审查。不要在 GitHub 发表评论。审查失败不算通过。
3. 当前会话在审查目录复用第 3 步 prompt 的第 3–7 小步，按项目规则（包括 `AGENTS.md`）分级、修复、验证、提交、推送并同步 PR 标题和描述。记录每项发现、依据和提交。重新 fetch 远程 head，按「review 会话回报后」核实提交，确认远程 head 等于本轮最终 HEAD。出现别人的新提交先说明，重新审查后再建议合并。
4. 按第 3 步末尾和第 4 步的收敛标准决定是否继续。仅在本轮修了会导致错误行为的 bug、无需换方案且未满三轮时自动续轮。一次只跑一轮，等结果再继续。

## 4–5. 总结、确认和清理

沿用第 4 步的总结和建议，CI 用 `gh pr checks <pr-url>`，草稿和冲突看 `gh pr view <pr-url> --json isDraft,mergeable,headRefOid`。新查的 head 必须仍是最后审查过的结果。给出短 SHA 和清理范围（包括远程 head），等用户决定。用户要求修改时，等审查结束，在审查目录按最新 head 修改、验证、推送并同步 PR 描述，然后再审一轮。用户点名加轮或修改后加轮，完成一轮就重新总结、重新确认。

用户明确确认合并并清理后，执行第 5 步第 1 小步，保留 `--match-head-commit <confirmed-oid>`，确认状态为 MERGED 才继续。用以下方式代替 Claude 的子会话归档和第 0、2–4 小步：

- 只处理本流程手动新建、已不再使用的工作树。确认 HEAD 在已确认的提交里、`git -C "<路径>" status --porcelain --ignored --untracked-files=normal` 为空才从原 checkout 执行 `git worktree remove "<路径>"`。有改动、忽略文件或仍有会话使用就保留并列出。不强删，不动桌面应用管理的目录。
- 只对本次任务新建且工作树已移除的本地分支，按第 4 小步的祖先检查和删除规则处理。接手已有 PR 时不删用户的本地分支。

回原 checkout 执行第 5 步第 5–7 小步，沿用远程分支的保留条件、带 lease 删除、base 快进和主 checkout 切回条件。按实际结果汇报，包括保留的路径、跳过原因和远程分支恢复命令。
