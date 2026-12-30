"use strict";
/* 展位管理中台 · 逻辑单测（node --test 04-数据与原型/tests/core.test.js） */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const DATA = require(path.join(__dirname, "..", "booth-map", "data", "demo-data.js"));
const Core = require(path.join(__dirname, "..", "booth-map", "assets", "core.js"));

const exIndex = {};
for (const e of DATA.exhibitors) exIndex[e.id] = e;
const buildIndex = {};
for (const r of DATA.build_progress) buildIndex[r.booth_no] = r;

test("数据规模：4 馆 / 2,000+ 展位 / 展位号唯一（AC-01、AC-17）", () => {
  assert.equal(DATA.halls.length, 4);
  assert.ok(DATA.booths.length >= 2000, "展位数应 >= 2000");
  assert.equal(new Set(DATA.booths.map((b) => b.no)).size, DATA.booths.length);
  assert.equal(DATA.exhibitors.length, DATA.booths.length);
  assert.ok(DATA.visits.length >= 200);
});

test("searchBooths：展位号大小写与分隔符不敏感（AC-03）", () => {
  const target = DATA.booths[100];
  assert.equal(Core.searchBooths(DATA.booths, exIndex, target.no)[0].no, target.no);
  assert.equal(Core.searchBooths(DATA.booths, exIndex, target.no.toLowerCase())[0].no, target.no);
  assert.equal(Core.searchBooths(DATA.booths, exIndex, target.no.replace(/-/g, ""))[0].no, target.no);

  const prefixed = Core.searchBooths(DATA.booths, exIndex, "1.1A1");
  assert.ok(prefixed.length > 0);
  assert.ok(prefixed.every((b) => b.hall === "1.1" && b.zone === "A1"));

  assert.deepEqual(Core.searchBooths(DATA.booths, exIndex, ""), []);
  assert.deepEqual(Core.searchBooths(DATA.booths, exIndex, "zzz-no-such-booth"), []);
});

test("searchBooths：企业名匹配，国别可筛出对应展商（AC-03）", () => {
  const ex = DATA.exhibitors[0];
  const hit = Core.searchBooths(DATA.booths, exIndex, ex.name);
  assert.ok(hit.length > 0);
  assert.equal(hit[0].exhibitor_id, ex.id);

  const jp = Core.searchBooths(DATA.booths, exIndex, "日本", 50);
  assert.equal(jp.length, 50);
  assert.ok(jp.every((b) => exIndex[b.exhibitor_id].country === "日本"));
});

test("filterBooths：维度内 OR、维度间 AND，与数据实算一致（AC-05）", () => {
  const all = Core.filterBooths(DATA.booths, exIndex, {});
  assert.equal(all.size, DATA.booths.length);

  const jpCount = DATA.booths.filter((b) => exIndex[b.exhibitor_id].country === "日本").length;
  const jp = Core.filterBooths(DATA.booths, exIndex, { country: new Set(["日本"]) });
  assert.equal(jp.size, jpCount);

  const usCount = DATA.booths.filter((b) => exIndex[b.exhibitor_id].country === "美国").length;
  const jpUs = Core.filterBooths(DATA.booths, exIndex, { country: new Set(["日本", "美国"]) });
  assert.equal(jpUs.size, jpCount + usCount);

  const jpSmart = DATA.booths.filter(
    (b) => exIndex[b.exhibitor_id].country === "日本" && exIndex[b.exhibitor_id].industry === "智能制造"
  ).length;
  const combined = Core.filterBooths(DATA.booths, exIndex, {
    country: new Set(["日本"]),
    industry: new Set(["智能制造"]),
  });
  assert.equal(combined.size, jpSmart);

  const intl = DATA.booths.filter((b) => b.zone_category === "国际展区").length;
  const intlFiltered = Core.filterBooths(DATA.booths, exIndex, { zoneCategory: ["国际展区"] });
  assert.equal(intlFiltered.size, intl);
});

test("getNeighbors：同展区最近 8 个，按距离升序（AC-07）", () => {
  const b = DATA.booths.find((x) => x.hall === "1.1" && x.zone === "A2" && x.row === 8);
  assert.ok(b, "应存在 1.1A2 第 8 行的展位");
  const nbrs = Core.getNeighbors(b, DATA.booths);
  assert.equal(nbrs.length, 8);
  assert.ok(nbrs.every((n) => n.hall === b.hall && n.zone === b.zone && n.no !== b.no));

  const dist = (x) => Math.hypot((x.x + x.w / 2) - (b.x + b.w / 2), (x.y + x.h / 2) - (b.y + b.h / 2));
  const ds = nbrs.map(dist);
  for (let i = 1; i < ds.length; i++) assert.ok(ds[i] >= ds[i - 1]);

  const candidates = DATA.booths.filter((x) => x.hall === b.hall && x.zone === b.zone && x.no !== b.no);
  const minDist = Math.min(...candidates.map(dist));
  assert.equal(ds[0], minDist);

  assert.equal(Core.getNeighbors(b, DATA.booths, 3).length, 3);
});

test("buildStats：看板汇总与数据实算一致（AC-11）", () => {
  const st = Core.buildStats(DATA.booths, buildIndex, DATA.issues);
  const total = DATA.booths.length;
  assert.equal(st.total, total);
  assert.equal(Object.values(st.report).reduce((a, b) => a + b, 0), total);
  assert.equal(Object.values(st.build).reduce((a, b) => a + b, 0), total);
  assert.equal(st.anomalyCount, st.build["异常"]);
  assert.equal(st.anomalies.length, st.build["异常"]);
  assert.equal(st.anomalyCount, DATA.issues.length);
  assert.equal(st.anomalyOpen, 73);
  assert.equal(st.anomalyClosed, 0);
  assert.equal(st.byHall["2.1"].anomalyOpen,
    DATA.issues.filter((i) => i.hall === "2.1").length);
  assert.equal(st.reportDoneRate, Math.round((st.report["已报图"] / total) * 1000) / 10);
  assert.equal(st.buildDoneRate, Math.round((st.build["已完成"] / total) * 1000) / 10);

  assert.deepEqual(Object.keys(st.byHall).sort(), ["1.1", "1.2", "2.1", "2.2"]);
  for (const h of Object.keys(st.byHall)) {
    const n = DATA.booths.filter((b) => b.hall === h).length;
    assert.equal(st.byHall[h].total, n);
  }
  assert.equal(Object.values(st.byHall).reduce((a, s) => a + s.total, 0), total);

  const only21 = Core.buildStats(DATA.booths.filter((b) => b.hall === "2.1"), buildIndex);
  assert.equal(only21.total, st.byHall["2.1"].total);
  assert.equal(only21.report["已报图"], st.byHall["2.1"].report["已报图"]);

  assert.ok(st.anomalies.every((a) => a.no && a.hall && a.updated_at));
});

test("issueSummary：异常状态统计口径（AC-22）", () => {
  const sum = Core.issueSummary(DATA.issues);
  assert.equal(sum.total, 73);
  assert.equal(sum["待处理"], 73);
  assert.equal(sum["处理中"], 0);
  assert.equal(sum["已闭环"], 0);
  assert.equal(sum.open, 73);
  assert.equal(sum.closed, 0);

  const mixed = Core.issueSummary([
    { status: "待处理" }, { status: "处理中" }, { status: "已闭环" }, { status: "已闭环" },
  ]);
  assert.deepEqual(mixed, { total: 4, "待处理": 1, "处理中": 1, "已闭环": 2, open: 2, closed: 2 });
  assert.deepEqual(Core.issueSummary([]), { total: 0, "待处理": 0, "处理中": 0, "已闭环": 0, open: 0, closed: 0 });
});

test("buildStats：issue 闭环后未闭环数/已闭环数同步（AC-22、AC-23）", () => {
  const issues = DATA.issues.map((i) => ({ ...i }));
  issues[0].status = "已闭环";
  issues[0].resolved_at = "2027-01-15 10:00";
  const st = Core.buildStats(DATA.booths, buildIndex, issues);
  assert.equal(st.anomalyCount, 73);
  assert.equal(st.anomalyOpen, 72);
  assert.equal(st.anomalyClosed, 1);
  const hall = issues[0].hall;
  const zoneCat = issues[0].zone_category;
  assert.equal(st.byHall[hall].anomalyOpen,
    DATA.issues.filter((i) => i.hall === hall).length - 1);
  assert.equal(st.byZoneCategory[zoneCat].anomalyOpen,
    DATA.issues.filter((i) => i.zone_category === zoneCat).length - 1);
  assert.equal(st.anomalies.find((a) => a.id === issues[0].id).status, "已闭环");
});

test("visitSummary / boothVisits / groupSummary：接待台账口径一致（AC-08、AC-13）", () => {
  const vs = Core.visitSummary(DATA.visits);
  assert.equal(vs.total, DATA.visits.length);
  assert.equal(vs["已接待"] + vs["计划拜访"] + vs["待确认"] + vs["已改约"], vs.total);

  const sample = DATA.visits[0];
  const bv = Core.boothVisits(DATA.visits, sample.booth_no);
  assert.ok(bv.length >= 1);
  assert.ok(bv.every((v) => v.booth_no === sample.booth_no));
  for (let i = 1; i < bv.length; i++) assert.ok(bv[i - 1].slot <= bv[i].slot);

  const groups = Core.groupSummary(DATA.visits);
  const groupIds = new Set(DATA.visits.map((v) => v.group_id));
  assert.equal(groups.length, groupIds.size);
  assert.equal(groups.reduce((a, g) => a + g.total, 0), DATA.visits.length);
  for (const g of groups) {
    assert.equal(g.visits.length, g.total);
    assert.equal(Object.values(g.byStatus).reduce((a, b) => a + b, 0), g.total);
    for (let i = 1; i < g.visits.length; i++) assert.ok(g.visits[i - 1].slot <= g.visits[i].slot);
  }
});

test("深链解析 / 分享链接 / 展位查找（AC-10）", () => {
  assert.deepEqual(Core.parseDeepLink(""), { view: "map", booth: null });
  assert.deepEqual(Core.parseDeepLink("?booth=1.1a1-03"), { view: "map", booth: "1.1A1-03" });
  assert.deepEqual(Core.parseDeepLink("?view=board&booth=1.1A1-03"), { view: "board", booth: "1.1A1-03" });
  assert.equal(Core.parseDeepLink("?view=nope").view, "map");

  assert.equal(
    Core.buildShareUrl("https://example.github.io/booth-map/index.html?view=board#x", "1.1A1-03"),
    "https://example.github.io/booth-map/index.html?booth=1.1A1-03"
  );

  const b = DATA.booths[0];
  assert.equal(Core.findBooth(DATA.booths, b.no.toLowerCase()).no, b.no);
  assert.equal(Core.findBooth(DATA.booths, "9.9Z9-99"), null);

  const text = Core.formatShareText(b, exIndex[b.exhibitor_id], "https://x/?booth=" + b.no);
  assert.ok(text.includes(b.no));
  assert.ok(text.includes(exIndex[b.exhibitor_id].name));
});

test("colorFor：4 种着色与兜底（AC-04）", () => {
  const b = DATA.booths[0];
  const ex = exIndex[b.exhibitor_id];
  const rec = buildIndex[b.no];

  assert.equal(Core.colorFor("country", b, ex, rec), Core.PALETTES.country[ex.country]);
  assert.equal(Core.colorFor("industry", b, ex, rec), Core.PALETTES.industry[ex.industry]);
  assert.equal(Core.colorFor("zoneCategory", b, ex, rec), Core.PALETTES.zoneCategory[b.zone_category]);
  assert.equal(Core.colorFor("build", b, ex, rec), Core.PALETTES.build[rec.build_status]);
  assert.equal(Core.colorFor("none", b, ex, rec), Core.DEFAULT_FILL);
  assert.equal(Core.colorFor("unknown", b, ex, rec), Core.DEFAULT_FILL);
  assert.equal(Core.colorFor("country", b, { country: "未知国" }, rec), Core.DEFAULT_FILL);
});
