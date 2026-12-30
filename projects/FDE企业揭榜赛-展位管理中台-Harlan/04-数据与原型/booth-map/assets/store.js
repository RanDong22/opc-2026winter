/* 展位管理中台 · 数据仓库（浏览器 window.BoothStore / Node module.exports 共用，无依赖）
   统一封装 localStorage 读写：异常 issues 与拜访意向 visits 均通过 list/get/create/update/remove 接口访问。
   说明：纯静态原型，数据保存在当前浏览器；种子异常不可删除，仅可「恢复初始」。 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BoothStore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var ISSUE_KEY = "boothmap.issues.v1";
  var VISIT_KEY = "boothmap.localVisits.v1";
  var ISSUE_CATEGORIES = ["安全通道占用", "施工报备", "临时用电", "施工超时", "进度滞后", "其他"];
  var ISSUE_SEVERITIES = ["高", "中", "低"];
  var ISSUE_STATUSES = ["待处理", "处理中", "已闭环"];
  var ISSUE_OWNERS = ["搭建管理组", "搭建组 A", "搭建组 B", "搭建组 C", "搭建组 D"];
  var DEFAULT_SEVERITY = {
    "安全通道占用": "高",
    "临时用电": "高",
    "施工报备": "中",
    "施工超时": "中",
    "进度滞后": "中",
    "其他": "低"
  };
  var EDITABLE = ["category", "title", "description", "severity", "status", "owner", "due_at", "resolution"];

  var memory = {};
  var memoryStorage = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null; },
    setItem: function (k, v) { memory[k] = String(v); },
    removeItem: function (k) { delete memory[k]; }
  };

  function resolveStorage(storage) {
    if (storage) return storage;
    try {
      if (typeof localStorage !== "undefined") return localStorage;
    } catch (e) { /* 隐私模式等：退回内存 */ }
    return memoryStorage;
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function formatDateTime(ts) {
    var d = new Date(ts);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) +
      " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function clone(obj) {
    return obj == null ? obj : JSON.parse(JSON.stringify(obj));
  }

  function str(v) { return v == null ? "" : String(v).trim(); }

  function inList(list, v) { return list.indexOf(v) !== -1; }

  function readIssueState(storage, key) {
    var raw = null;
    try { raw = storage.getItem(key); } catch (e) { raw = null; }
    if (!raw) return { overrides: {}, created: [] };
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return { overrides: {}, created: [] };
      return {
        overrides: parsed.overrides && typeof parsed.overrides === "object" ? parsed.overrides : {},
        created: Array.isArray(parsed.created) ? parsed.created : []
      };
    } catch (e) {
      return { overrides: {}, created: [] };
    }
  }

  function createIssueRepository(options) {
    options = options || {};
    var seed = Array.isArray(options.seed) ? options.seed : [];
    var storage = resolveStorage(options.storage);
    var key = options.key || ISSUE_KEY;
    var now = typeof options.now === "function" ? options.now : function () { return Date.now(); };
    var clock = options.clock || null; // 可选：固定时间（测试用，可为数字或函数）

    function currentTs() {
      if (clock != null) return typeof clock === "function" ? Number(clock()) : Number(clock);
      return Number(now());
    }

    function state() { return readIssueState(storage, key); }
    function save(st) {
      try { storage.setItem(key, JSON.stringify(st)); } catch (e) { /* 存储不可用时保持内存态 */ }
    }

    function mergeSeed(seedItem, override) {
      var out = clone(seedItem);
      if (override) {
        Object.keys(override).forEach(function (k) { out[k] = clone(override[k]); });
      }
      return out;
    }

    function allMerged(st) {
      var out = seed.map(function (s) { return mergeSeed(s, st.overrides[s.id]); });
      st.created.forEach(function (c) { out.push(clone(c)); });
      return out;
    }

    function findSeed(id) {
      for (var i = 0; i < seed.length; i++) if (seed[i].id === id) return seed[i];
      return null;
    }

    function nextLocalId(st) {
      var ts = currentTs();
      var id = "IS-L-" + ts.toString(36);
      var exists = function (xid) {
        if (st.created.some(function (c) { return c.id === xid; })) return true;
        return false;
      };
      while (exists(id)) { ts += 1; id = "IS-L-" + ts.toString(36); }
      return id;
    }

    function list() { return allMerged(state()); }

    function get(id) {
      var st = state();
      var c = st.created.filter(function (x) { return x.id === id; })[0];
      if (c) return clone(c);
      var s = findSeed(id);
      if (!s) return null;
      return mergeSeed(s, st.overrides[id]);
    }

    function isLocal(id) {
      return state().created.some(function (c) { return c.id === id; });
    }

    function isOverridden(id) {
      var st = state();
      return Object.prototype.hasOwnProperty.call(st.overrides, id);
    }

    function validateAndNormalize(input, base) {
      var out = {};
      var category = inList(ISSUE_CATEGORIES, input.category) ? input.category
        : (base && inList(ISSUE_CATEGORIES, base.category) ? base.category : "其他");
      out.category = category;
      out.title = str(input.title !== undefined ? input.title : (base ? base.title : "")).slice(0, 60);
      var desc = input.description !== undefined ? input.description : (base ? base.description : out.title);
      out.description = str(desc !== "" ? desc : out.title).slice(0, 300);
      out.severity = inList(ISSUE_SEVERITIES, input.severity) ? input.severity
        : (base && inList(ISSUE_SEVERITIES, base.severity) ? base.severity : DEFAULT_SEVERITY[category]);
      out.status = inList(ISSUE_STATUSES, input.status) ? input.status
        : (base && inList(ISSUE_STATUSES, base.status) ? base.status : "待处理");
      out.owner = inList(ISSUE_OWNERS, input.owner) ? input.owner
        : (base && inList(ISSUE_OWNERS, base.owner) ? base.owner : "搭建管理组");
      out.due_at = input.due_at !== undefined ? str(input.due_at) : (base ? base.due_at || "" : "");
      if (out.due_at) out.due_at = out.due_at.replace("T", " ").slice(0, 16);
      out.resolution = str(input.resolution !== undefined ? input.resolution : (base ? base.resolution : "")).slice(0, 300);
      return out;
    }

    function create(input) {
      input = input || {};
      var boothNo = str(input.booth_no);
      if (!boothNo) throw new Error("新增异常需要指定展位号");
      var title = str(input.title);
      if (!title) throw new Error("新增异常需要填写标题");
      var st = state();
      var ts = currentTs();
      var at = formatDateTime(ts);
      var norm = validateAndNormalize(input, null);
      if (!inList(ISSUE_SEVERITIES, input.severity)) norm.severity = DEFAULT_SEVERITY[norm.category] || "低";
      var rec = {
        id: nextLocalId(st),
        booth_no: boothNo,
        hall: str(input.hall),
        zone: str(input.zone),
        zone_category: str(input.zone_category),
        category: norm.category,
        title: norm.title,
        description: norm.description,
        severity: norm.severity,
        status: norm.status,
        owner: norm.owner,
        reporter: str(input.reporter) || "现场巡检",
        reported_at: at,
        due_at: norm.due_at,
        resolved_at: norm.status === "已闭环" ? at : "",
        resolution: norm.resolution,
        updated_at: at,
        history: [{ at: at, by: "本机用户", action: "上报", note: "站内新增异常" }]
      };
      st.created.push(rec);
      save(st);
      return clone(rec);
    }

    function update(id, patch, opts) {
      patch = patch || {};
      opts = opts || {};
      var st = state();
      var isCreated = false;
      var idx = -1;
      for (var i = 0; i < st.created.length; i++) {
        if (st.created[i].id === id) { isCreated = true; idx = i; break; }
      }
      var seedItem = isCreated ? null : findSeed(id);
      if (!isCreated && !seedItem) return null;
      var base = isCreated ? st.created[idx] : mergeSeed(seedItem, st.overrides[id]);
      var before = clone(base);
      var next = clone(base);
      var mergedPatch = {};
      EDITABLE.forEach(function (k) {
        if (patch[k] !== undefined) mergedPatch[k] = patch[k];
      });
      var norm = validateAndNormalize(mergedPatch, before);
      EDITABLE.forEach(function (k) { next[k] = norm[k]; });
      if (!next.description) next.description = next.title;
      var ts = currentTs();
      var at = formatDateTime(ts);
      var changed = [];
      var labels = {
        category: "分类", title: "标题", description: "描述", severity: "严重程度",
        status: "状态", owner: "责任人", due_at: "计划完成时间", resolution: "处理说明"
      };
      EDITABLE.forEach(function (k) {
        if (str(next[k]) !== str(before[k])) changed.push({ key: k, label: labels[k], from: before[k] || "—", to: next[k] || "—" });
      });
      var statusChanged = next.status !== before.status;
      // 闭环时间：改为已闭环时写入，改回其他状态时清空；保持已闭环时沿用原值
      if (next.status === "已闭环") {
        next.resolved_at = before.status === "已闭环" && before.resolved_at ? before.resolved_at : at;
      } else {
        next.resolved_at = "";
      }
      next.updated_at = at;
      var action = statusChanged ? "更新状态" : "更新内容";
      var note;
      if (statusChanged) {
        note = "状态：" + before.status + " → " + next.status;
        var other = changed.filter(function (c) { return c.key !== "status"; });
        if (other.length) note += "；" + other.map(function (c) { return c.label + "已更新"; }).join("、");
      } else if (changed.length) {
        note = changed.map(function (c) { return c.label + "已更新"; }).join("、");
      } else {
        note = "保存更新（无字段变更）";
      }
      var history = Array.isArray(next.history) ? next.history.slice() : [];
      history.push({ at: at, by: str(opts.by) || "本机用户", action: action, note: note });
      next.history = history;
      if (isCreated) {
        st.created[idx] = next;
      } else {
        var ov = {};
        EDITABLE.concat(["updated_at", "resolved_at", "history"]).forEach(function (k) { ov[k] = next[k]; });
        st.overrides[id] = ov;
      }
      save(st);
      return clone(next);
    }

    function remove(id) {
      var st = state();
      var before = st.created.length;
      st.created = st.created.filter(function (c) { return c.id !== id; });
      if (st.created.length === before) return false; // 种子异常不可删除
      if (st.overrides[id]) delete st.overrides[id];
      save(st);
      return true;
    }

    function reset(id) {
      var st = state();
      if (id) {
        if (!Object.prototype.hasOwnProperty.call(st.overrides, id)) return false;
        delete st.overrides[id];
        save(st);
        return true;
      }
      var had = Object.keys(st.overrides).length > 0;
      st.overrides = {};
      save(st);
      return had;
    }

    return {
      key: key,
      list: list,
      get: get,
      create: create,
      update: update,
      remove: remove,
      reset: reset,
      isLocal: isLocal,
      isOverridden: isOverridden
    };
  }

  function readVisitLocal(storage, key) {
    var raw = null;
    try { raw = storage.getItem(key); } catch (e) { raw = null; }
    if (!raw) return [];
    try {
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (v) { return v && typeof v === "object"; }).map(function (v) {
        var out = clone(v);
        if (!out.visit_id) out.visit_id = "LV-" + Math.random().toString(36).slice(2, 8);
        if (!out.group_name) out.group_name = "未命名团组";
        if (!out.booth_no) out.booth_no = "";
        if (!out.status) out.status = "计划拜访";
        if (!out.slot) out.slot = "待定";
        if (!out.owner) out.owner = "接待组 A";
        return out;
      });
    } catch (e) {
      return [];
    }
  }

  function createVisitRepository(options) {
    options = options || {};
    var seed = Array.isArray(options.seed) ? options.seed : [];
    var storage = resolveStorage(options.storage);
    var key = options.key || VISIT_KEY;
    var now = typeof options.now === "function" ? options.now : function () { return Date.now(); };

    function local() { return readVisitLocal(storage, key); }
    function saveLocal(arr) {
      try { storage.setItem(key, JSON.stringify(arr)); } catch (e) { /* ignore */ }
    }
    function list() { return seed.concat(local()); }
    function get(id) {
      var hit = list().filter(function (v) { return v.visit_id === id; })[0];
      return hit ? clone(hit) : null;
    }
    function create(input) {
      input = input || {};
      var group = str(input.group_name);
      if (!group) throw new Error("请填写团组名称");
      var arr = local();
      var ts = now();
      var rec = {
        visit_id: input.visit_id || "LV-" + ts.toString(36),
        group_id: input.group_id || "LG-" + ts.toString(36),
        group_name: group,
        booth_no: str(input.booth_no),
        status: inList(["已接待", "计划拜访", "待确认", "已改约"], input.status) ? input.status : "计划拜访",
        slot: str(input.slot) || "待定",
        owner: str(input.owner) || "接待组 A",
        priority: str(input.priority) || "普通",
        note: str(input.note),
        local: true
      };
      arr.push(rec);
      saveLocal(arr);
      return clone(rec);
    }
    function update(id, patch) {
      var arr = local();
      var idx = -1;
      for (var i = 0; i < arr.length; i++) if (arr[i].visit_id === id) { idx = i; break; }
      if (idx === -1) return null; // 种子拜访只读
      var next = clone(arr[idx]);
      ["group_name", "booth_no", "status", "slot", "owner", "priority", "note"].forEach(function (k) {
        if (patch && patch[k] !== undefined) next[k] = str(patch[k]);
      });
      arr[idx] = next;
      saveLocal(arr);
      return clone(next);
    }
    function remove(id) {
      var arr = local();
      var next = arr.filter(function (v) { return v.visit_id !== id; });
      if (next.length === arr.length) return false;
      saveLocal(next);
      return true;
    }
    return { key: key, list: list, get: get, create: create, update: update, remove: remove, local: local };
  }

  return {
    ISSUE_KEY: ISSUE_KEY,
    VISIT_KEY: VISIT_KEY,
    ISSUE_CATEGORIES: ISSUE_CATEGORIES,
    ISSUE_SEVERITIES: ISSUE_SEVERITIES,
    ISSUE_STATUSES: ISSUE_STATUSES,
    ISSUE_OWNERS: ISSUE_OWNERS,
    DEFAULT_SEVERITY: DEFAULT_SEVERITY,
    formatDateTime: formatDateTime,
    createIssueRepository: createIssueRepository,
    createVisitRepository: createVisitRepository
  };
});
