"use strict";
/* 展位管理中台 · 数据仓库单测（node --test 04-数据与原型/tests/store.test.js） */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const DATA = require(path.join(__dirname, "..", "booth-map", "data", "demo-data.js"));
const Store = require(path.join(__dirname, "..", "booth-map", "assets", "store.js"));

function memStorage(init) {
  const map = Object.assign({}, init || {});
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
    setItem(k, v) { map[k] = String(v); },
    removeItem(k) { delete map[k]; },
    dump(k) { return map[k]; },
  };
}

const FIXED_TS = Date.UTC(2027, 0, 15, 6, 5); // 固定时间，便于断言 history / resolved_at

test("issue repo：读取种子 + 覆盖合并 + 持久化格式（AC-22）", () => {
  const storage = memStorage();
  const repo = Store.createIssueRepository({ seed: DATA.issues, storage, now: () => FIXED_TS });
  assert.equal(repo.key, "boothmap.issues.v1");
  const list = repo.list();
  assert.equal(list.length, 73);
  assert.equal(list[0].id, "IS-0001");
  const sample = repo.get("IS-0043");
  assert.equal(sample.booth_no, "2.1A1-112");
  assert.equal(sample.category, "安全通道占用");
  assert.equal(sample.severity, "高");
  assert.equal(sample.status, "待处理");
  assert.equal(sample.history.length, 1);
  assert.equal(sample.history[0].action, "上报");
  assert.equal(repo.get("NOPE"), null);
  assert.equal(repo.isLocal("IS-0043"), false);
  assert.equal(repo.isOverridden("IS-0043"), false);
});

test("issue repo：更新种子 → 覆盖/history/闭环时间/恢复初始（AC-23）", () => {
  const storage = memStorage();
  let ts = FIXED_TS;
  const repo = Store.createIssueRepository({ seed: DATA.issues, storage, now: () => ts });
  const orig = repo.get("IS-0043");
  const upd = repo.update("IS-0043", {
    status: "处理中", resolution: "已安排清理物料", owner: "搭建组 A", due_at: "2027-01-15 18:00",
  });
  assert.equal(upd.status, "处理中");
  assert.equal(upd.owner, "搭建组 A");
  assert.equal(upd.resolved_at, "");
  assert.equal(upd.history.length, 2);
  assert.equal(upd.history[1].action, "更新状态");
  assert.match(upd.history[1].note, /待处理 → 处理中/);
  assert.equal(repo.isOverridden("IS-0043"), true);
  assert.equal(repo.list().length, 73);

  // 闭环：resolved_at 自动写入
  ts = FIXED_TS + 3600 * 1000;
  const closed = repo.update("IS-0043", { status: "已闭环" });
  assert.equal(closed.resolved_at, Store.formatDateTime(ts));
  assert.equal(closed.history.length, 3);
  // 内容更新：追加「更新内容」，resolved_at 保持
  ts = FIXED_TS + 7200 * 1000;
  const content = repo.update("IS-0043", { description: "已清理完毕并复核" });
  assert.equal(content.history[content.history.length - 1].action, "更新内容");
  assert.equal(content.resolved_at, closed.resolved_at);
  // 改回处理中：resolved_at 清空
  const reopen = repo.update("IS-0043", { status: "处理中" });
  assert.equal(reopen.resolved_at, "");

  // 刷新（新 repo 实例读同一 storage）仍在
  const repo2 = Store.createIssueRepository({ seed: DATA.issues, storage, now: () => ts });
  assert.equal(repo2.get("IS-0043").status, "处理中");
  assert.equal(repo2.get("IS-0043").history.length, 5);

  // 种子不可删除
  assert.equal(repo.remove("IS-0043"), false);
  assert.equal(repo.list().length, 73);

  // 恢复初始
  assert.equal(repo.reset("IS-0043"), true);
  const restored = repo.get("IS-0043");
  assert.equal(restored.status, orig.status);
  assert.equal(restored.history.length, orig.history.length);
  assert.equal(restored.description, orig.description);
  assert.equal(repo.isOverridden("IS-0043"), false);
  assert.equal(repo.reset("IS-0043"), false);

  // 存储格式：{ overrides, created }
  const raw = JSON.parse(storage.dump("boothmap.issues.v1"));
  assert.ok(raw && typeof raw.overrides === "object" && Array.isArray(raw.created));
});

test("issue repo：新增本机异常 → 可删除；ID 规则 IS-L-<base36>（AC-24）", () => {
  const storage = memStorage();
  const repo = Store.createIssueRepository({ seed: DATA.issues, storage, now: () => FIXED_TS });
  const rec = repo.create({
    booth_no: "1.1A1-01", hall: "1.1", zone: "A1", zone_category: "国际展区",
    category: "临时用电", title: "临时配电箱未上锁", description: "现场发现临时配电箱未上锁",
    owner: "搭建组 B", due_at: "2027-01-15T09:00",
  });
  assert.equal(rec.id, "IS-L-" + FIXED_TS.toString(36));
  assert.equal(rec.status, "待处理");
  assert.equal(rec.severity, "高");
  assert.equal(rec.due_at, "2027-01-15 09:00");
  assert.equal(rec.history.length, 1);
  assert.equal(rec.history[0].action, "上报");
  assert.equal(repo.isLocal(rec.id), true);
  assert.equal(repo.list().length, 74);

  const updated = repo.update(rec.id, { status: "已闭环", resolution: "已整改" });
  assert.equal(updated.status, "已闭环");
  assert.ok(updated.resolved_at);
  assert.equal(updated.history.length, 2);

  const repo2 = Store.createIssueRepository({ seed: DATA.issues, storage, now: () => FIXED_TS });
  assert.equal(repo2.list().length, 74);
  assert.equal(repo2.get(rec.id).status, "已闭环");
  assert.equal(repo2.remove(rec.id), true);
  assert.equal(repo2.list().length, 73);
  assert.equal(repo2.remove(rec.id), false);
  assert.equal(repo2.isLocal(rec.id), false);

  assert.throws(() => repo.create({ booth_no: "1.1A1-01", title: "" }), /标题/);
  assert.throws(() => repo.create({ booth_no: "", title: "x" }), /展位号/);
});

test("issue repo：同毫秒新增两条 ID 不冲突", () => {
  const storage = memStorage();
  const repo = Store.createIssueRepository({ seed: DATA.issues, storage, now: () => FIXED_TS });
  const a = repo.create({ booth_no: "1.1A1-01", hall: "1.1", zone: "A1", zone_category: "国际展区", title: "A" });
  const b = repo.create({ booth_no: "1.1A1-02", hall: "1.1", zone: "A1", zone_category: "国际展区", title: "B" });
  assert.notEqual(a.id, b.id);
  assert.equal(repo.list().length, 75);
});

test("visit repo：沿用旧 key 与数组格式，兼容旧数据，种子只读（AC-08、AC-21）", () => {
  const legacy = [{
    visit_id: "LV-legacy", group_id: "LG-legacy", group_name: "旧数据团组", booth_no: "1.1A1-01",
    status: "计划拜访", slot: "2027-01-16 14:00", owner: "接待组 B", priority: "普通", note: "旧格式", local: true,
  }];
  const storage = memStorage({ "boothmap.localVisits.v1": JSON.stringify(legacy) });
  const repo = Store.createVisitRepository({ seed: DATA.visits, storage, now: () => FIXED_TS });
  assert.equal(repo.key, "boothmap.localVisits.v1");
  assert.equal(repo.list().length, DATA.visits.length + 1);
  assert.equal(repo.get("LV-legacy").group_name, "旧数据团组");

  const rec = repo.create({
    group_name: "时间选择器测试团", booth_no: "1.1A1-01", status: "计划拜访",
    slot: "2027-01-16 14:30", owner: "接待组 A", note: "",
  });
  assert.ok(rec.visit_id.startsWith("LV-"));
  const raw = JSON.parse(storage.dump("boothmap.localVisits.v1"));
  assert.ok(Array.isArray(raw));
  assert.equal(raw.length, 2);
  assert.equal(raw[1].slot, "2027-01-16 14:30");
  assert.equal(repo.list().length, DATA.visits.length + 2);

  // 种子拜访只读；本机新增可更新/删除
  assert.equal(repo.update(DATA.visits[0].visit_id, { note: "x" }), null);
  assert.equal(repo.remove(DATA.visits[0].visit_id), false);
  const upd = repo.update(rec.visit_id, { note: "已联系" });
  assert.equal(upd.note, "已联系");
  assert.equal(repo.remove(rec.visit_id), true);
  assert.equal(JSON.parse(storage.dump("boothmap.localVisits.v1")).length, 1);
});

test("visit repo：坏数据（非数组 / 非法 JSON）安全降级为空本机列表", () => {
  for (const bad of ["not json", "{\"a\":1}", "null"]) {
    const storage = memStorage({ "boothmap.localVisits.v1": bad });
    const repo = Store.createVisitRepository({ seed: DATA.visits, storage });
    assert.equal(repo.list().length, DATA.visits.length);
  }
  const storage = memStorage({ "boothmap.issues.v1": "not json" });
  const repo = Store.createIssueRepository({ seed: DATA.issues, storage });
  assert.equal(repo.list().length, 73);
});
