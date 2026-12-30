# 接口与 DOM 契约（创策工场 v1.0 · 冻结版）

> 本文件定义原型内部模块 API、页面 DOM 选择器与自动化测试钩子。
> 目的：保证各开发子模块解耦、且独立验收可在不依赖开发解释的情况下准确定位功能与元素。
> **验收方与开发方共同遵守本契约；开发方不得更改已冻结的选择器名称与函数签名。**

## 1. 运行方式与离线约束

- 原型目录：`projects/FDE企业揭榜赛-创策工场-Harlan/04-数据与原型/pitch-forge/`
- 入口：`pitch-forge/index.html`。
- 必须同时支持：
  1. 本地静态服务器（如 `python -m http.server 8765 --bind 127.0.0.1`）访问；
  2. 直接双击以 `file:///.../index.html` 打开。
- 为此**必须使用传统 `<script src="...">`（非 `type="module"`）与 `<script src="data/...">` 注入数据**，不得依赖 `fetch()` 读取本地 JSON 或 ES Module CORS。
- 严禁引用任何外部 CDN、远程字体、远程图片或外部接口（离线默认引擎下 0 外部网络请求）。
- 第三方库仅用本地 vendor：
  - `vendor/fflate.umd.js` → `window.fflate`（用于在浏览器端离线解压 `.docx` 并解析 `word/document.xml` 文本）
  - `vendor/pptxgen.bundle.js` → `window.PptxGenJS`（浏览器导出 `.pptx`）
- 模块模式：每个 `assets/*.js` 用 UMD 兼容写法，浏览器挂到 `window.PF.<name>`，Node 下 `require` 时返回 `module.exports`（方便 Node 单测与离线生成 `.pptx`）。
- `<script>` 加载顺序固定：
  1. `vendor/fflate.umd.js`
  2. `vendor/pptxgen.bundle.js`
  3. `data/briefs.js`（设置 `window.PF_DATA`）
  4. `assets/core.js`（`window.PF.core`）
  5. `assets/pipeline.js`（`window.PF.pipeline`）
  6. `assets/ppt-builder.js`（`window.PF.ppt`）
  7. `assets/app.js`（`window.PF.app` 并挂载 `window.__PF_TEST__`）

## 2. `window.PF_DATA`（`data/briefs.js`）

```js
window.PF_DATA = {
  officialBriefKey: 'official',
  officialBriefText: '...',          // 对齐官方测试场景的脱敏演示 Brief 纯文本（完整参数）
  officialBriefSummary: '...',       // 简述
  secondBriefText: '...',            // 第 2 份自建异行业 Brief：新能源汽车新车发布暨车主嘉年华，800 人 / 800 万 / 2027 年 5 月
  secondBriefSummary: '...',
  visuals: [                         // 10 项 AI 效果图资产清单
    {
      id: 'kv-main',
      file: 'assets/visuals/kv-main.png',
      title: '主视觉 KV 概念效果图',
      scene: 'kv',                   // 取值限定：'kv' | 'stage' | 'market' | 'zone' | 'vip' | 'material'
      direction: '星河共鸣计划',
      paletteTags: ['#4F46E5', '#7C3AED', '#06B6D4'],
      prompt: '生成该图时的英文/中文提示词全文',
      usage: '用于封面与主视觉规范页'
    }
    // 共 10 项，file 一一对应 assets/visuals/ 下 10 个 png：
    // kv-main.png, stage-overview.png, stage-award.png, market-overview.png, brand-booth.png,
    // fan-checkin.png, creator-experience.png, salon-meetup.png, vip-lounge.png, collateral-kit.png
  ]
};
```

## 3. `window.PF.core`（`assets/core.js`）

必须导出：
- `VERSION`: `'1.0.0'`
- `BUDGET_TIERS`: `['lean', 'standard', 'flagship']`，`BUDGET_TIER_LABELS`: `{lean:'精简配置', standard:'标准配置', flagship:'旗舰配置'}`
- `parseBrief(text)` → `brief` 对象：
  ```js
  {
    title: String,            // 活动名称建议或原标题
    industry: String,         // 行业标签（如 '互联网平台/内容生态'、'新能源汽车'）
    dateText: String,         // 原文时间描述，如 '2027 年 4 月中旬'
    eventDate: String,        // 推荐的落地日期 YYYY-MM-DD（官方 Brief 推荐 '2027-04-17'，周六；备选 2027-04-16 / 2027-04-18）
    peopleTotal: Number,      // 整数，官方=2000，第二份=800
    budgetTotalWan: Number,   // 整数万元，官方=2000，第二份=800
    audienceGroups: [ { name: String, count: Number, needs: String } ], // 官方 4 组：1000/500/200/300，和=peopleTotal
    supportRoles: [String],   // 配套人员角色
    formTags: [String],       // 活动形式标签
    goals: [String],          // 目标列表
    requiredModules: [String],// 9 个核心模块名称
    sourceName: String,
    rawText: String
  }
  ```
- `buildBudget(brief, tier)` → `{ tier, totalWan, items, priorityAdvice, overrunRule }`：
  - `items` 为 10–14 个分项 `{id, category, amountWan, pct, unitBasis, priority, note}`；
  - **硬约束**：所有分项 `amountWan` 之和严格等于 `totalWan`（精确到 0.1 万元整数倍），所有 `pct`（保留 1 位小数）之和严格等于 `100.0`（用最大余数法保证显示值相加等于 100.0）。
  - `tier` 不同则分项结构/权重/单价依据不同（`lean < standard < flagship` 的单项侧重点不同，且各档都能按输入总预算等比/结构映射配平）。
- `rebalanceBudget(items, targetTotalWan, changedId)` → 新 `items` 数组（不修改入参）：
  - 若传 `changedId` 且找到该项：保持 `changedId` 的 `amountWan` 为指定新值（开发者调用前先写入或本函数读取该项当前 amountWan），其余项按原占比等比缩放并用最大余数法消除舍入残差，使得所有项之和 === `targetTotalWan`；每项 `amountWan >= 0`。
  - 所有 `pct` 重算且显示值之和 = `100.0`。
- `validateBudget(items, targetTotalWan)` → `{ok, sumWan, pctSum, errors:[]}`
- `buildRundown(brief, directionId)` → `{ startTime, endTime, totalMinutes, items: [{id, start, end, minutes, segment, content, owner, screenAv, material, broadcast, visualRef}] }`：
  - 相邻环节 `前一条.end === 后一条.start`，`minutes = end - start > 0`，`Σ minutes === totalMinutes`。
- `timeToMin('HH:MM')` / `minToTime(mins)` / `validateRundown(rundown)` → `{ok, sumMinutes, errors:[]}`
- `generateDirections(brief)` → **长度严格为 3** 的方向数组：
  `[{ id, name, slogan, concept, story, visualStyle, palette:{primary, secondary, accent, bg, text}, spaceTone, materialKeywords:[], commMainline, activityStructure:{id, name, tagline, scheduleShape, marketFocus, ceremonyFocus, liveFocus, pros:[], cons:[], budgetFit}, score }]`
  - 官方 Brief 推荐首选 `id: 'galaxy'`，`name: '星河共鸣计划'`（与已生成效果图色板一致，primary `#4F46E5`、secondary `#7C3AED`、accent `#06B6D4`）。
  - 第二份 Brief（新能源汽车）的方向名称与概念必须与官方不同、贴合汽车行业（如科技/驾控/家庭露营等），不可把「星河/博主」照搬到汽车 Brief。
- `validateConsistency(stateOrProposal)` → `{ok, errors:[], warnings:[], checks:[{id, label, pass, detail}]}`：
  - `checks` 至少覆盖 `audience_sum`、`budget_sum`、`budget_pct`、`rundown_continuous`、`rundown_duration`、`zones_7_elements`、`modules_coverage`、`guest_compliance`、`risk_count`、`sponsor_logic`，每项含 `id` 与布尔 `pass`。
- `extractDocxText(arrayBuffer)` → `String`（用 `fflate.unzipSync(new Uint8Array(arrayBuffer))` 读取 `word/document.xml`，按 `<w:p>` 换行、`<w:tr>` 行处理、`<w:tc>` 单元格用 ` | ` 分隔，提取所有 `<w:t>` 文本并解码 XML 实体 `&amp; &lt; &gt; &quot; &apos;`）。支持 Node（require `../vendor/...` 或传 fflate）与浏览器 `window.fflate`。

## 4. `window.PF.pipeline`（`assets/pipeline.js`）

必须导出：
- `generateProposal(brief, directionId = 'auto')` → `proposal`：
  - `directionId = 'auto'` 时取第一个方向。官方首选方向 id `'galaxy'`。
  - 结构字段（全部为真实中文内容，禁止 `【待填写】` / `TODO` / `Lorem ipsum` / 空泛占位）：
    - `meta`: `{ projectName, slogan, directionId, generatedAt, version: '1.0.0', generator: '创策工场本地行业生成引擎 v1.0', briefFingerprint }`
    - `brief`: 规范化后的 brief
    - `directions`: 3 个方向；`direction`: 当前选中方向；`palette`: 当前方向色板
    - `rundown`: `core.buildRundown(brief, currentDirectionId)` 返回的完整对象（含 startTime/endTime/totalMinutes/items）
    - `structureOptions`: **3 套可比活动结构**（含对比维度与优劣势与预算适配）
    - `audienceDetail`: `{ groups: [...含等级/粉丝量级/品类/地域/票种权益/筛选等], supportStaff: [{role, count, basis}], totalSupportCount }`（配套人员单列，不混入 2000 现场观众口径，并写明口径）
    - `zones`: **严格 8 个分区**，每项 `{name, goal, participation, queue, staffing, equipment, mediaOutput, brandIntegration}` 8 字段全非空（对应原文 8 类区域与 7 要素）
    - `awards`: **≥10 项年度奖项** `{name, target, rule, ceremony, trophyDesign}`
    - `guests`: `{disclaimer: '拟邀方向示意，非已确认出席', categories: [...≥5 类嘉宾，每类含 profile, directionExamples, topic, duration, format, order, reception, difficulty, scheduleRisk, travel, review, copyright, backup]}`（不得宣称明星已确认，不出现虚假确定报价）
    - `performances`: **≥6 个节目建议** `{name, form, performers, duration, stageTech, rehearsal, copyrightFeeWan, safety, backup}`（7 要素齐全，版权费标注为预估区间/预算口径）
    - `recruitment`: **严格 5 组** `博主招募 / 粉丝招募 / 媒体招募 / 客户及合作伙伴招募 / 志愿者及工作人员招募`，每组 `{group, targetCount, criteria, process, mechanism, rules, riskControl}` 及针对原文子项的具体 bullet 列表 `details: []`（如博主违约管理、粉丝防黄牛、媒体新闻通稿素材包等全部写实）
    - `communication`: `{ warmup: {period, theme, actions:[], channels:[], kpis:[]}, burst: {...同结构}, longtail: {...同结构}, channels: [{channel, role, contentFormat, frequency, kpi}], metrics: [{metric, target, basis, assumption}], livePlan: {cameraSetup, positions, slicingPlan, materialPackage} }`（原文留空的预热/爆发/长尾/渠道/指标全部填实，指标注明 `assumption` 测算口径）
    - `sponsorship`: `{ tiers: [{level, priceWan, quota, rights:[], boothSize, naming, exposure}], namingPackage: {...主舞台冠名...}, revenueEstimate: {totalWan, basis, assumption} }`（≥4 级赞助梯度，价格随级别递减，权益与展位面积递增）
    - `cities`: `{ weights: {brand, transport, venue, hotel, cost, appeal}, candidates: [...严格 3 个城市及场馆方案（上海、杭州、成都 或 上海/杭州/广州）], scoringNote }`
      - 每个候选含 `{city, venue, capacity, clearHeight, floorLoad, transport, hotel, approval, aprilWeather, rentalWan, estimateNote, scores:{brand, transport, venue, hotel, cost, appeal}, weightedScore, recommendation, spaces: [8 类配套空间，每项{name, areaSqm, locationNote}]}`；注明公开参数与估算/档期需以馆方确认为准。
    - `hospitality`: `{ receptionStandards, transportPlan, hotelPlan, cateringPlan, credentialsAndSafety, trafficAndEvacuation }`（每项为详细对象或字符串数组，完整覆盖原文 6 条）
    - `org`: `{ phases: ['筹备期','招商期','预热期','搭建期','活动日','复盘期'], teams: [{name, headcount, responsibilities, phases}], totalHeadcount }`
    - `schedule`: `{ phases: [{name, startDate, endDate, milestones:[]}] }`（相对活动日倒排，含筹备/招商/预热/搭建/活动/复盘）
    - `budget`: `buildBudget(brief, 'standard')` 结果 + `tiersComparison: [{tier, label, totalWan, highlights:[], fit}]` + `priorityAdvice` + `overrunControl`（分项预算、占比、单价依据、备选三档配置、资金优先级、超支风险控制齐全）
    - `risks`: **≥10 项** `{risk, level, trigger, prevention, emergency, owner}`；`approvals: [{item, authority, leadTimeDays, owner}]`（大型活动安全许可、消防、搭建、临电、演出、食品、无人机/直播等）；`suppliers: [{category, scope, selectionCriteria}]`；`reviewPlan`（复盘指标与 IP 资产沉淀：视觉体系、内容机制、招商体系、粉丝运营机制、传播资产）
    - `modules`: **严格长度 9 的数组**，每项 `{id: 'm1'..'m9', num: 1..9, title, summary, blocks: [{type:'text'|'bullets'|'table'|'callout', heading, text, items, headers, rows}]}`，与原文五.1–5.9 一一对应（m6=演讲嘉宾建议，m7=表演形式建议，m8=城市及场馆推荐，m9=交通住宿及接待方案；团队架构/预算/风险通过扩展模块或附加章节覆盖，确保 docx 六/七/八也在文案中心可见）。
      - 另提供 `extraSections: [{id:'org', title:'团队组织架构及执行机制', ...}, {id:'budget', title:'预算方案建议', ...}, {id:'risks', title:'风险清单与应急预案', ...}]`，文案中心除 9 大模块 tab 外提供「组织/预算/风险」入口。
    - `rubric`: `rubricCheck(...)` 返回结果。
- `generateSlides(proposal)` → **页数在 33–38 之间**（推荐 35 页）的数组：
  `[{id, index, section, layout, title, subtitle, bullets, table:{headers, rows}|null, kpis:[{label, value}]|null, image:'assets/visuals/xxx.png'|null, visualNote, notes, themeColor}]`
  - 至少覆盖：封面、目录、执行摘要、创意主题与 KV、3 方向比选、3 结构比选、人群画像、城市场馆对比与推荐、动线/舞美/市集、8 分区矩阵、分钟级 rundown、奖项与奖杯、嘉宾与表演、五类招募、三阶段传播与直播、招商权益与报价、接待保障、组织架构与甘特、分项预算与三档配置、风险预案审批与复盘、交付物对照。
  - 页面内容长度自控（标题 ≤28 字，正文 bullets 每条 ≤65 字、单页 bullets ≤6 条，表格 ≤7 行且列数 ≤6，超长内容自动拆分到下一页或放 `notes`），保证渲染不溢出。
- `rubricCheck(proposal)` → `{score, maxScore: 100, grade, items: [{id, label, pass, detail, weight}]}`（至少 10 项检查，覆盖文案扎实度、创意突破、行业规范、数据勾稽、视觉一致性）。
- `buildMarkdown(proposal)` → 完整方案 Markdown 字符串（含全部表格与正文，供下载全文）。
- `buildAcceptanceMatrix(proposal)` → 数组 `[{type:'module'|'deliverable'|'eval', code, requirement, prototypeLocation, slideRefs:[页码], deliverable, status}]`，覆盖 9 大模块（m1–m9）+ 10 项交付物（d1–d10）+ 3 项评价标准（e1–e3），共 ≥22 行，slideRefs 非空。

## 5. `window.PF.ppt`（`assets/ppt-builder.js`）

- 依赖 PptxGenJS（浏览器 `window.PptxGenJS`，Node `require('./vendor/pptxgen.cjs.js')`）。
- **导出 PPTX 必须原生可编辑**：标题、正文、要点、表格必须用 `slide.addText` / `slide.addTable`，装饰、色条、图形用 `slide.addShape`，仅效果图与矢量图表渲染图用 `slide.addImage`。严禁把整页做成一张图片。
- 16:9 宽屏（`LAYOUT_16x9`，13.333 × 7.5 英寸）。中文字体 `'Microsoft YaHei'`（或 `'微软雅黑'`），正文字号 ≥ 10.5pt（表格 ≥ 10pt，页标题 ≥ 24pt），颜色来自 `proposal.palette`。
- 图片插入必须使用等比裁剪/等比 contain（使用 `sizingContain` / 自己按宽高比计算 crop 参数），**不得拉伸变形**；图片下方或图注写明「AI 概念效果图 · 非实景照片」。
- 每页有统一页眉色条/章节标签与页码、页脚「创策工场 · 活动营销 AI 提案流水线」。
- 导出 API：
  - `createPresentation(PptxGenJSClass, proposal, options)` → `pptx` 实例（同步构建 slides；图片数据支持 base64 data URI 或浏览器相对路径/Node 本地路径，由 `options.resolveImage` 或内部适配器处理）。为简单可靠：约定 `options.imagesBase64` 为 `{ 'assets/visuals/kv-main.png': 'data:image/png;base64,...' }` 映射，浏览器和 Node 都在调用前把本地图片读成 base64 传入，避免路径问题。
  - `buildPptxBase64(proposal, imagesBase64)` → `Promise<string>`（纯 base64，不带 `data:...` 前缀；浏览器用 `pptx.write({outputType:'base64'})` 或 blob 转 base64，兼容 PptxGenJS 4.0.1 实际支持的返回值并在开发中实测）。
  - `downloadPptx(proposal, imagesBase64, filename)` → `Promise<void>`（触发浏览器下载 `.pptx`）。

## 6. DOM 与页面契约（`index.html` + `assets/app.js`）

### 6.1 全局导航与顶栏
- `<title>` 包含 `创策工场`；页面 `#brand-title` 文本含 `创策工场`；页面可见显著标注「数据为脱敏演示/AI 概念效果图」说明区。
- 顶栏按钮（ID 固定）：
  - `#btn-load-demo`（载入官方场景演示 Brief）
  - `#btn-load-second`（载入第 2 份自建 Brief 并一键跑通，用于证明可复用）
  - `#btn-import-brief`（触发 `<input type="file" id="input-brief-file" accept=".docx,.txt,.md">`）
  - `#btn-run-pipeline`（一键运行完整流水线生成提案）
- 计时组件：
  - `#timer-display`（`HH:MM:SS` 或 `MM:SS`）、`#btn-timer-toggle`（开始/暂停切换）、`#btn-timer-reset`
  - `#auto-duration-display`（显示最近一次自动流水线耗时，如 `1.2 秒`）
  - `#stage-timing-list`（子项 `.stage-timing-item`，记录 brief / copy / visual / ppt 四阶段毫秒耗时）
- 角色切换 `#role-switcher`：按钮 `[data-role="account"]`（客户负责人）、`[data-role="planner"]`（策划师）、`[data-role="designer"]`（设计师）；当前激活按钮有 `.is-active`；`#role-badge` 显示当前角色名。
- 视图导航 `#main-nav`：5 个按钮：
  - `#nav-overview[data-view="overview"]` ↔ `#view-overview`
  - `#nav-copy[data-view="copy"]` ↔ `#view-copy`
  - `#nav-visual[data-view="visual"]` ↔ `#view-visual`
  - `#nav-ppt[data-view="ppt"]` ↔ `#view-ppt`
  - `#nav-delivery[data-view="delivery"]` ↔ `#view-delivery`
  - 非当前视图容器必须有 `hidden` 属性或 `style="display:none"`（Playwright 判断 `isVisible()` 为 false）。

### 6.2 门禁与流水线状态
- `#pipeline-steps` 内含 5 个步骤元素 `[data-step="brief|copy|visual|ppt|delivery"]`，每个带 `data-status`（取值：`draft` / `active` / `pending_review` / `approved` / `rejected`）。
- 门禁操作区（建议放在顶栏下方常驻操作条 `#gate-bar`，确保任意视图都能操作）：
  - `#gate-status`（文本显示当前待审环节与状态）
  - `#btn-gate-submit`（提交当前环节审核，状态→`pending_review`）
  - `#btn-gate-approve`（审核通过并流转下一环节，状态→`approved`）
  - `#btn-gate-reject`（配合 `#input-reject-comment` 退回当前环节，状态→`rejected`，记录批注）
  - `#input-reject-comment`（`<input>` 或 `<textarea>`）
- 权限规则（可验证）：
  - 当角色为 `planner` 时，点击 `#btn-gate-approve` 不能直接将「文案审核」标记为 `approved`（提示「需客户负责人审核」或禁用 `disabled`）；切换到 `account` 后可以批准。
  - 角色为 `designer` 时可编辑视觉 prompt；角色切换记录到修订日志。
- `#revision-log` 内含 `.revision-item`（每次保存修改、门禁审批/退回、方向切换、导入 Brief 均新增一条，含角色与时间）。

### 6.3 `#view-overview`
- `#brief-summary`：展示当前 Brief 标题、人数、预算、时间（含数值文本如 `2000`、`2000 万`）。
- `#overview-kpis`：4 个 KPI 卡（人群总数、预算总额、9 大模块覆盖、预计 PPT 页数）。
- `#structure-options`：3 套可比较活动结构卡片 `.structure-card`。
- `#btn-goto-copy`、`#btn-goto-visual`、`#btn-goto-ppt` 快捷跳转。

### 6.4 `#view-copy`
- `#direction-cards`：恰好 3 个 `.direction-card[data-direction-id]`，点击后该卡添加 `.is-active` 并更新全局 `state.directionId`（同步 `#palette-swatches` 颜色与 PPT 主题色）。
- `#structure-compare-table`：`<table>` 对比 3 套活动结构。
- `#module-tabs`：按钮 `[data-module="m1"]` 至 `[data-module="m9"]`（9 个）+ `[data-module="org"]`、`[data-module="budget"]`、`[data-module="risks"]`（3 个扩展）。
- `#module-editor` 显示当前模块内容（渲染标题、段落、表格到 `#module-render`）；`<textarea id="module-textarea" class="module-textarea">` 承载当前模块可编辑文本；`#btn-save-module` 保存修改（更新该模块内容、触发勾稽与 Rubric 重算、写一条 `revision-log`）。
- 预算面板 `#budget-panel`（常驻于文案中心下半部分，始终 DOM 可见可定位，不需先点 tab）：
  - `#budget-total-input`（number input，单位万元）
  - 档位按钮 `[data-tier="lean"]`、`[data-tier="standard"]`、`[data-tier="flagship"]`
  - `#budget-table`：`<table>`，行 `tr[data-budget-id]`，金额输入 `<input type="number" class="budget-amount-input" data-budget-id="...">`
  - `#budget-sum-display`（显示当前分项合计，万元）、`#budget-pct-display`（显示占比合计，如 `100.0%`）、`#budget-check-status`（显示 `预算配平通过` 或相应状态文字）
  - 修改某行金额 input（触发 `input` 或 `change`）后自动调 `rebalanceBudget` 更新其他行 input 值并配平。
- 排期面板 `#rundown-panel`：`#rundown-table`（`.rundown-row` 行，显示开始/结束/分钟/环节/负责人/屏控/物料）、`#rundown-duration-display`（总分钟数）。
- 勾稽与 Rubric 面板：`#consistency-checks` 内 `.consistency-item[data-check-id][data-pass="true|false"]`；`#rubric-panel` 内 `.rubric-item[data-pass="true|false"]` 与 `#rubric-score`。

### 6.5 `#view-visual`
- `#palette-swatches`：`.swatch` 色卡（含 hex 文本）。
- 场景筛选按钮 `[data-scene-filter="all|stage|market|zone|vip|material|kv"]`。
- `#visual-gallery`：`.visual-card[data-visual-id]`（10 张），每张含 `<img class="visual-img" src="assets/visuals/...">`（必须真实加载成功，`naturalWidth > 0`）、标题、场景标签、`.visual-prompt`（显示该图 Prompt）、图注「AI 概念效果图」。
- `#visual-prompt-input`（textarea）+ `#btn-apply-prompt`（把当前选中图的 Prompt 更新为新值并记录 revision）+ `#selected-visual-title`（点击某 `.visual-card` 设为当前选中，`.is-selected`）。
- 矢量图表容器（必须含 `<svg>` 元素且有实际子图形节点 `rect/circle/path/text`）：
  - `#diagram-route`（空间动线与分区 SVG）
  - `#diagram-org`（组织架构 SVG）
  - `#diagram-gantt`（项目排期甘特 SVG）
  - `#diagram-budget`（预算占比 SVG）
  - `#diagram-funnel`（传播漏斗 SVG）

### 6.6 `#view-ppt`
- `#ppt-meta-info`（显示总页数，如 `共 35 页`，以及「原生可编辑 PPTX」字样）
- `#ppt-slide-list`：`.ppt-slide-item[data-slide-index]`（`data-slide-index` 从 0 开始的整数），点击后添加 `.is-active` 并在预览区显示该页。
- `#slide-preview`（16:9 比例容器，CSS 变量 `--ppt-primary` 设为当前主题色）：内含 `#slide-preview-title`（当前页标题）与正文预览 `#slide-preview-body`。
- 页操作按钮：`#btn-add-slide`、`#btn-remove-slide`、`#btn-move-slide-up`、`#btn-move-slide-down`（对当前选中页生效，更新列表和总页数，记录 revision）。
- 导出按钮：
  - `#btn-export-pptx`（触发下载 `.pptx` 文件，文件名以 `.pptx` 结尾，非 `.zip`）
  - `<a id="link-download-pdf" href="exports/创策工场-星河盛典提案-v1.0.pdf" download>`（下载预渲染 PDF；若相对路径在子目录可调整，但 `href` 指向真实存在的 PDF 文件且点击能下载）
  - `<a id="link-download-sample-pptx" href="exports/创策工场-星河盛典提案-v1.0.pptx" download>`（预置完整版 PPTX 下载）

### 6.7 `#view-delivery`
- `#acceptance-matrix`：含 `<table>` 行（覆盖 9 模块 + 10 交付物 + 3 评价标准 ≥22 行）。
- `#timing-report`：显示自动流水线耗时（实测 ms 或秒）、本次人机协同累计时长、与「3–5 天人工基线（任务书口径）→ 目标 ≤ 2 小时」的对照说明。
- 导出与交接按钮：`#btn-export-json`（下载 `.json` 项目交接文件）、`#btn-export-markdown`（下载 `.md` 方案全文）、`<input type="file" id="input-import-json" accept=".json">`（导入项目 JSON 恢复状态，导入按钮 `#btn-import-json`）。

### 6.8 门禁精确状态定义（消除歧义，开发与验收严格遵守）
- `state.gates` 为 `{ brief:{status,comment}, copy:{status,comment}, visual:{status,comment}, ppt:{status,comment}, delivery:{status,comment} }`。
- 初始状态：`brief: 'approved'`，`copy: 'pending_review'`，`visual: 'draft'`，`ppt: 'draft'`，`delivery: 'draft'`；`state.activeGateStep = 'copy'`（页面打开默认选中「文案」环节作为当前门禁操作对象）。
- `#gate-bar` 内含 5 个环节选择按钮 `[data-gate-step="brief|copy|visual|ppt|delivery"]`（类 `.gate-step-chip`，当前选中项有 `.is-active`），点击后切换 `state.activeGateStep` 并更新 `#gate-status` 文本（含环节名与状态中文名）。
- `#btn-gate-submit`：把 `state.activeGateStep` 对应 `gates[step].status` 设为 `'pending_review'`（若原为 `draft`/`rejected`），写 revision，并把 `#pipeline-steps [data-step="<step>"]` 的 `data-status` 更新为 `pending_review`。
- `#btn-gate-approve` 权限与流转规则：
  - 审批 `copy` 必须 `role === 'account'`；审批 `visual` 允许 `role === 'designer' || role === 'account'`；审批 `brief/ppt/delivery` 必须 `role === 'account'`。
  - 无权限时 `#btn-gate-approve` 设置 `disabled` 属性且点击不改变状态，`#gate-status` 或提示区显示「需客户负责人审核」（或「无审批权限」）。
  - 有权限且点击后：该环节 `status = 'approved'`，`data-status="approved"`，写入 revision，并自动将下一个尚未 approved 的环节设为 `activeGateStep` 并把其状态置为 `'pending_review'`（若已有 status 为 approved 则跳过）。
- `#btn-gate-reject`：把 `state.activeGateStep` 的 `status` 设为 `'rejected'`，`comment` 取 `#input-reject-comment` 的值，写入一条含该批注文本的 `.revision-item`，`data-status="rejected"`。
- `state.directionId` 变更时，用新方向重算 `proposal.direction` / `proposal.palette` / `proposal.rundown` / 文案中与主题口号相关的模块字段（或重新 `generateProposal(brief, directionId)` 并保留用户手动改过的预算 `state.budgetItems`），并更新 `slides = generateSlides(proposal)`（其中封面与主题页引用新方向 `name/slogan/palette.primary`）。

## 7. 全局测试钩子 `window.__PF_TEST__`

`app.js` 初始化完成后挂载，并设置 `window.__PF_READY = true`：
```js
window.__PF_TEST__ = {
  appVersion: '1.0.0',
  getState(),                       // 返回深拷贝 state（含 brief, directionId, role, proposal, budgetItems, slides, gates, revisions, timers）
  runFullPipeline(input),           // input: 'official' | 'second' | 任意 Brief 纯文本字符串 → 同步执行完整生成并更新 UI，返回 { durationMs, proposal }（durationMs 为真实 performance.now() 差值）
  lastPipelineDurationMs(),         // number，最近一次自动流水线耗时 ms
  buildPptxBase64(),                // Promise<string>，当前 slides/proposal 导出的 .pptx 纯 base64（不写盘，供 E2E 直接落盘校验）
  switchView(viewName),             // 'overview'|'copy'|'visual'|'ppt'|'delivery'
  resetAll()                        // 清空 localStorage 并恢复官方初始演示状态
};
```

## 8. 预生成离线交付物路径（由 Node 脚本生成，供页面链接与验收直接核验）

在 `pitch-forge/exports/` 目录存放：
1. `创策工场-星河盛典提案-v1.0.pptx`（官方 Brief + 首选「星河共鸣计划」，35 页左右，原生可编辑）
2. `创策工场-星河盛典提案-v1.0.pdf`（由 LibreOffice 从上述 pptx 真实转换）
3. `创策工场-新车发布嘉年华提案-复跑样例.pptx`（第 2 份 Brief：新能源汽车 800 人 / 800 万）
4. `创策工场-新车发布嘉年华提案-复跑样例.pdf`
5. `创策工场-星河盛典提案-文案全文.md` 与 `创策工场-新车发布嘉年华提案-文案全文.md`
6. `创策工场-星河盛典提案-v1.0-方案概况附件.pptx` 不用重复，保持上述 4 个 PPT/PDF 清晰命名即可。

## 9. 运行环境参考（开发与验收共用）

- Python：`"$BOX_AGENT_PYTHON"`（含 `pptx`、`docx`、`PIL`、`playwright`、`fitz`）。
- Playwright 启动 Chromium 需指定可执行路径：`C:\Users\yx\.office-raccoon\agent\browsers\chromium-1226\chrome-win64\chrome.exe`（`p.chromium.launch(executable_path=..., headless=True)` 已实测通过）。Node 侧 Playwright 路径为 `D:\Tools\商汤小浣熊\resources\browser-tools\node_modules\playwright`（若用 Node 需用 `NODE_PATH` 或正斜杠路径）。
- LibreOffice：`C:\Users\yx\.office-raccoon\user-data\render-runtime\libreoffice\26.8.1-r3-b7fd6305236e83f5\bin\soffice.EXE`（`--headless --convert-to pdf --outdir <dir> <file.pptx>` 已实测通过）。
- Poppler `pdftoppm`：`C:\Users\yx\.office-raccoon\user-data\render-runtime\poppler\26.09.0-r3-ce86939e3090333f\bin\pdftoppm.EXE`（`pdftoppm -png -r 120 <pdf> <prefix>` 已实测通过）。
