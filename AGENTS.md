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
