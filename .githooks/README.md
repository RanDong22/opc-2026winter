# Git Hooks

本目录放仓库自带 Git 钩子，提交到仓库里，任何队友克隆后只需启用一次。

## 启用（每个克隆执行一次）

```bash
git config core.hooksPath .githooks
```

确认已启用：

```bash
git config --get core.hooksPath
# 输出：.githooks
```

> 注意：`core.hooksPath` 是本地配置，不会随 `git clone` 自动生效；新加入的队友必须自己执行一次。

## pre-push：禁止直接 push main

- `git push origin main`、`git push`（当前在 main 上）会被拦截。
- 推送到其他功能分支不受影响：
  ```bash
  git switch -c feat/opc-01-intro
  git push -u origin feat/opc-01-intro
  ```
- 然后在 GitHub 上创建 Pull Request，审核后合入 `main`。

## 局限

- 这是**客户端钩子**：`git push --no-verify` 可以绕过，GitHub 网页直接编辑/上传也无法拦截，其他没启用钩子的克隆同样不受限制。
- 当前仓库已设为 Public，可在 GitHub 仓库 Settings → Branches / Rulesets 中开启服务端分支保护；未开启前，本钩子只做本地防误推。
- 不要为了让一次 push 通过而习惯性使用 `--no-verify`；确实是紧急情况时，事后在 PR/记录里说明。
