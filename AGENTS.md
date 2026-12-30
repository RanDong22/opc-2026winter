# 项目记忆（AGENTS.md）

本文件记录项目的 AI 协作约定，在本仓库工作的助手都应遵守。

## 代码改动流程

- 所有代码改动，如果没有特殊声明，默认基于主分支（`main`）新建 git worktree 和新的 git 分支来完成。
- **worktree 位置约定**：所有 worktree 统一建在本仓库根目录的 `.worktree/<task-name>` 下（`.gitignore` 已忽略），不写到当前工作空间之外。
- 自测无误之后，才能通过 PR 合入主分支。
- 不要直接向 `main` push；仓库已配置本地 `pre-push` 钩子拦截对 `main` 的直接推送。

### worktree 示例

```bash
git switch main && git pull --ff-only
git worktree add -b <type>/<task-name> .worktree/<task-name> main
# 在 worktree 内修改、自测、提交后推送分支并创建 PR
git push -u origin <type>/<task-name>
```

## 项目入口

- 赛事信息与目录导航：`README.md`
- 目录与命名规范：`docs/03-目录与命名规范.md`
- 提交指南：`docs/02-提交指南.md`
- 提交台账：`submissions/_提交台账.md`

## 已固化版本基线（截至 2026-12-30）

- **命题 07（fde-07，「展位管理中台」）初赛 v1.0 已于 2026-12-30 提交成功（待审核）**：
  - 实际上传提交 tag：`submit/fde-07-20261230`（指向 `641869a`，PR #9 合入）；
  - 回执与台账归档 tag：`post-submit/fde-07-v1.0-20261230`（指向 `2cf5aac`，PR #10 合入）；
  - 正式版本基线 tag：`release/fde-07-v1.0.0`（打在收尾 PR 合入后的 `main` 上）。
  - `submissions/FDE企业揭榜赛-展位管理中台-Harlan/00-方案概况.md` 与实际上传原件保持一致，**不要为改“提交候选”字样而回改正文**；状态更新只写台账与 README。
  - 本阶段只提供本地可运行原型，不提供公网链接；下一阶段节点为关注官方审核（初赛截止 2027-01-11 23:59）与复赛（如入围）。
- **隐私红线**：小浣熊聊天记录导出件（`02-提示词与聊天记录/`、`01-聊天记录与导出/` 下的导出文件）与 `private/`（含个人信息）均被 `.gitignore` 忽略，**禁止强制 `git add -f` 入库或推送**；`官方输入材料/` 同样不入公开仓库。
