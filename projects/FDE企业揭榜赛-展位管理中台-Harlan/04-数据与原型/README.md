# 04 · 数据与原型

> 命题 07「大型展会基于展位图的可视化互动应用」的数据层与可运行原型。
> 全部数据为**模拟数据**（固定种子 `20261229`，脚本可复现），不含真实展商 / 团组 / 搭建信息。

## 目录结构

| 路径 | 内容 |
| --- | --- |
| `booth-map/` | 可运行原型（静态 Web：HTML + CSS + 原生 JS + SVG），说明见 [`booth-map/README.md`](./booth-map/README.md) |
| `booth-map/data/` | 前端数据包：`demo-data.js` + 6 个数据 JSON + `meta.json` + `csv/` 5 张表 |
| `scripts/generate_demo_data.py` | 模拟数据生成脚本（固定种子，可复现） |
| `scripts/validate_data.py` | 全量数据校验脚本（AC-17，77 项检查） |
| `tests/core.test.js`、`tests/store.test.js` | Node 内置测试运行器单测（共 17 个用例：核心逻辑 + 数据仓库 CRUD） |
| `官方输入材料/` | 官方命题输入材料（2 份 PDF + 1 份 txt），仅本地参考、**不入 Git 仓库**，说明见 [`../01-需求理解与方案/04-官方输入材料说明.md`](../01-需求理解与方案/04-官方输入材料说明.md) |

## 运行原型

```bash
cd 04-数据与原型/booth-map
python -m http.server 8000
# 浏览器打开 http://127.0.0.1:8000/index.html
```

- 推荐用本地静态服务器（受管浏览器安全策略禁止 `file://`，原型未在 `file://` 下做实测）。
- 页面无任何外部 CDN / 字体 / 接口请求，断网也能运行。

## 重新生成与校验数据

```bash
cd 04-数据与原型
python scripts/generate_demo_data.py   # 覆盖 booth-map/data/*，固定 seed 结果可复现
python scripts/validate_data.py        # 期望输出：全部通过：77 项检查
node --test tests/core.test.js tests/store.test.js   # 期望输出：tests 17 / pass 17 / fail 0
```

> 生成脚本会重写 `booth-map/data/demo-data.js` 与 JSON / CSV；如只想验证数据，无需重跑生成。

## 数据规模与口径（当前生成结果）

| 数据 | 规模 | 文件 |
| --- | --- | --- |
| 场馆 | 4：`1.1` 医疗器械及医药保健 / `1.2` 食品及农产品 / `2.1` 汽车及智慧出行 / `2.2` 技术装备 | `halls.json`（含 `zones`） |
| 展区 | 16：每馆 `A1` 国际展区 / `A2` 品牌展区 / `B1` 产业展区 / `B2` 创新展区 | `halls.json` |
| 展位 | 2,228（`1.1` 543 · `1.2` 561 · `2.1` 558 · `2.2` 566）；编号 `<馆号><展区>-<序号>`，如 `1.1A1-01` | `booths.json` / `csv/booths.csv` |
| 展位类型 | 标准展位 2,056 · 特装展位 172 | `booths.json` |
| 展商 | 2,228；国别 10（中国 1,561 / 美国 121 / 德国 119 / 日本 118 等）；行业 8（智能制造 463、新材料 366 等）；诉求 12 类 | `exhibitors.json` / `csv/exhibitors.csv` |
| 团组与拜访 | 60 个团组、220 条拜访记录：已接待 95 / 计划拜访 78 / 待确认 36 / 已改约 11 | `visits.json` / `csv/visits.csv` |
| 搭建进度 | 2,228 条（每展位 1 条）：报图 已报图 1,840 / 待补正 119 / 未报图 269（82.6%）；搭建 已完成 1,248 / 搭建中 549 / 未进场 358 / 异常 73（56.0%） | `build_progress.json` / `csv/build_progress.csv` |
| 异常台账 | 73 条（由 `build_status=="异常"` 派生，按 `(hall, booth_no)` 升序 `IS-0001…IS-0073`）：安全通道占用 15（高）/ 临时用电 7（高）/ 施工报备 19（中）/ 施工超时 19（中）/ 进度滞后 13（中）；初始状态全部「待处理」，未闭环 73 / 已闭环 0 | `issues.json` / `csv/issues.csv` |
| 元信息 | 展会名称（模拟）、种子、生成日期、免责声明 | `meta.json` |

> 场馆、展区、展位号命名参考官方命题输入材料《展位图-以往届进博会为例.pdf》的版面与编号体例（如 `1.1`、`2.1` 馆与 `1.1A1-01` 形式的展位号）；**所有企业、团组、拜访与搭建数据均为脚本生成的模拟数据，非官方真实名录**。

## 数据字段速查

| 文件 | 关键字段 |
| --- | --- |
| `halls.json` | `id`、`name`、`theme`、`x/y/w/h`（全场坐标）、`booth_count`、`zones[{id,label,category,x,y,w,h}]` |
| `booths.json` | `no`、`hall`、`zone`、`zone_category`、`row/col`、`x/y/w/h`、`area_sqm`、`booth_type`、`exhibitor_id` |
| `exhibitors.json` | `id`、`name`、`country`、`industry`、`demand` |
| `visits.json` | `visit_id`、`group_id`、`group_name`、`booth_no`、`status`、`slot`、`owner`、`priority`、`note` |
| `build_progress.json` | `booth_no`、`report_status`、`build_status`、`issue`、`updated_at` |
| `issues.json` | `id`、`booth_no`、`hall`、`zone`、`zone_category`、`category`、`title`、`description`、`severity`、`status`、`owner`、`reporter`、`reported_at`、`due_at`、`resolved_at`、`resolution`、`updated_at`、`history[{at,by,action,note}]` |
| `meta.json` | `title`、`subtitle`、`venue`、`dates`、`generated_at`、`seed`、`disclaimer`、`counts` |
| `demo-data.js` | `window.__DEMO_DATA__ = { meta, halls, booths, exhibitors, visits, build_progress, issues }`（同时 `module.exports`，供 Node 单测复用） |

## 替换为真实数据的约定

1. 数据统一由 `booth-map/data/demo-data.js` 的 `window.__DEMO_DATA__` 注入，页面不直接读 JSON。
2. 真实数据只需按上表字段产出同样的对象结构（`halls[].zones` 内嵌），即可替换；前端代码无需改动。
3. 前端的本机数据统一通过 `assets/store.js`（UMD：`window.BoothStore`）读写，隔离在浏览器 `localStorage`，不写回数据文件：
   - 拜访意向：`boothmap.localVisits.v1`（保持旧数组格式兼容），标「本机新增」；
   - 异常更新：`boothmap.issues.v1`（`{ overrides, created }`，种子记录不可删除、可「恢复初始」），标「本机已更新」/「本机新增」。
4. 接入真实数据前应先按 `scripts/validate_data.py` 的检查项（唯一性、展位矩形不重叠、外键、状态取值、汇总一致）自检。

## 相关文档

- 需求与验收标准：[`../01-需求理解与方案/01-需求理解与验收标准.md`](../01-需求理解与方案/01-需求理解与验收标准.md)
- 方案设计：[`../01-需求理解与方案/02-方案设计.md`](../01-需求理解与方案/02-方案设计.md)
- 实现方案：[`../01-需求理解与方案/03-实现方案.md`](../01-需求理解与方案/03-实现方案.md)
- 官方输入材料说明：[`../01-需求理解与方案/04-官方输入材料说明.md`](../01-需求理解与方案/04-官方输入材料说明.md)
- 验收对照表：[`../05-路演与交付/01-验收对照表.md`](../05-路演与交付/01-验收对照表.md)
