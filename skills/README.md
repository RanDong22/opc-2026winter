# 团队共享 Skills

本目录存放团队共享的 AI Skill，供队友直接取用。

## 已收录

| Skill | 文件 | 作用 |
| --- | --- | --- |
| `plan-first` | [`plan-first/SKILL.md`](plan-first/SKILL.md) | 先规划、后执行：收到任务先输出《执行前确认单》，等待确认后再动手 |

## 使用方式

1. 将对应 Skill 目录（如 `skills/plan-first/`）复制到小浣熊的用户 Skill 目录：
   - Windows：`C:\Users\<用户名>\.office-raccoon\agent\skills\plan-first\`
   - macOS / Linux：`~/.office-raccoon/agent/skills/plan-first/`
2. 重新加载或重启客户端后，在对话中说明需要启用 `plan-first` 即可。
3. 也可以直接让助手读取 `skills/<name>/SKILL.md`，按其说明执行。

## 新增 Skill 约定

- 每个 Skill 一个目录：`skills/<skill-name>/SKILL.md`。
- `SKILL.md` 顶部用 YAML frontmatter 声明 `name`（须与目录名一致）和 `description`（说明能力与触发时机）。
- 正文写清楚角色、规则、回复模板和边界条件。
