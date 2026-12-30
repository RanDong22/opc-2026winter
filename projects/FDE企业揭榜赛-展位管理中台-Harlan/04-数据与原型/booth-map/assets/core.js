/* 展位管理中台 · 核心逻辑（浏览器 window.BoothCore / Node module.exports 共用，无依赖） */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BoothCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var COLOR_MODES = ["none", "country", "industry", "zoneCategory", "build"];

  var PALETTES = {
    country: {
      "中国": "#93c5fd",
      "日本": "#fca5a5",
      "美国": "#c4b5fd",
      "德国": "#86efac",
      "韩国": "#fdba74",
      "法国": "#f0abfc",
      "英国": "#5eead4",
      "新加坡": "#fde68a",
      "意大利": "#bef264",
      "荷兰": "#a5b4fc"
    },
    industry: {
      "智能制造": "#60a5fa",
      "数字科技": "#a78bfa",
      "绿色能源": "#34d399",
      "新材料": "#fbbf24",
      "医疗健康": "#f472b6",
      "汽车零部件": "#fb923c",
      "消费电子": "#38bdf8",
      "食品及农产品": "#a3e635"
    },
    zoneCategory: {
      "国际展区": "#818cf8",
      "品牌展区": "#f59e0b",
      "产业展区": "#34d399",
      "创新展区": "#f472b6"
    },
    build: {
      "未进场": "#cbd5e1",
      "搭建中": "#fbbf24",
      "已完成": "#34d399",
      "异常": "#ef4444"
    }
  };

  var DEFAULT_FILL = "#e2e8f0";
  var VISIT_STATUSES = ["已接待", "计划拜访", "待确认", "已改约"];

  function colorFor(mode, booth, exhibitor, buildRecord) {
    if (mode === "country") {
      return PALETTES.country[(exhibitor && exhibitor.country) || ""] || DEFAULT_FILL;
    }
    if (mode === "industry") {
      return PALETTES.industry[(exhibitor && exhibitor.industry) || ""] || DEFAULT_FILL;
    }
    if (mode === "zoneCategory") {
      return PALETTES.zoneCategory[booth.zone_category] || DEFAULT_FILL;
    }
    if (mode === "build") {
      return PALETTES.build[(buildRecord && buildRecord.build_status) || ""] || DEFAULT_FILL;
    }
    return DEFAULT_FILL;
  }

  function normalize(value) {
    return String(value == null ? "" : value)
      .toLowerCase()
      .replace(/[\s\-_.·]/g, "");
  }

  function findBooth(booths, no) {
    var target = normalize(no);
    if (!target) return null;
    for (var i = 0; i < booths.length; i++) {
      if (normalize(booths[i].no) === target) return booths[i];
    }
    return null;
  }

  function searchBooths(booths, exIndex, query, limit) {
    limit = limit || 12;
    var q = normalize(query);
    if (!q) return [];
    var scored = [];
    for (var i = 0; i < booths.length; i++) {
      var b = booths[i];
      var ex = exIndex[b.exhibitor_id] || {};
      var no = normalize(b.no);
      var name = normalize(ex.name);
      var score = 99;
      if (no === q) score = 0;
      else if (no.indexOf(q) === 0) score = 1;
      else if (no.indexOf(q) > -1) score = 2;
      else if (name === q) score = 3;
      else if (name.indexOf(q) === 0) score = 4;
      else if (name.indexOf(q) > -1) score = 5;
      else if (q.length >= 2 && (normalize(ex.country) === q || normalize(ex.industry).indexOf(q) > -1)) score = 6;
      if (score < 99) scored.push({ booth: b, score: score });
    }
    scored.sort(function (a, b) {
      if (a.score !== b.score) return a.score - b.score;
      return a.booth.no < b.booth.no ? -1 : a.booth.no > b.booth.no ? 1 : 0;
    });
    return scored.slice(0, limit).map(function (x) { return x.booth; });
  }

  function hasValue(container, value) {
    if (!container) return false;
    if (typeof container.has === "function") return container.has(value);
    if (Array.isArray(container)) return container.indexOf(value) !== -1;
    return false;
  }

  function isActiveFilter(container) {
    if (!container) return false;
    if (typeof container.size === "number") return container.size > 0;
    if (Array.isArray(container)) return container.length > 0;
    return false;
  }

  function matchesFilters(booth, exhibitor, filters) {
    filters = filters || {};
    if (isActiveFilter(filters.country) && !hasValue(filters.country, exhibitor.country)) return false;
    if (isActiveFilter(filters.industry) && !hasValue(filters.industry, exhibitor.industry)) return false;
    if (isActiveFilter(filters.zoneCategory) && !hasValue(filters.zoneCategory, booth.zone_category)) return false;
    return true;
  }

  function filterBooths(booths, exIndex, filters) {
    var out = new Set();
    for (var i = 0; i < booths.length; i++) {
      var b = booths[i];
      if (matchesFilters(b, exIndex[b.exhibitor_id] || {}, filters)) out.add(b.no);
    }
    return out;
  }

  function getNeighbors(booth, booths, limit) {
    limit = limit || 8;
    var cx = booth.x + booth.w / 2;
    var cy = booth.y + booth.h / 2;
    var list = [];
    for (var i = 0; i < booths.length; i++) {
      var b = booths[i];
      if (b.no === booth.no) continue;
      if (b.hall !== booth.hall || b.zone !== booth.zone) continue;
      var dx = (b.x + b.w / 2) - cx;
      var dy = (b.y + b.h / 2) - cy;
      list.push({ booth: b, d: Math.sqrt(dx * dx + dy * dy) });
    }
    list.sort(function (a, b) {
      if (a.d !== b.d) return a.d - b.d;
      return a.booth.no < b.booth.no ? -1 : a.booth.no > b.booth.no ? 1 : 0;
    });
    return list.slice(0, limit).map(function (x) { return x.booth; });
  }

  function blankStats() {
    return {
      total: 0,
      report: { "已报图": 0, "待补正": 0, "未报图": 0 },
      build: { "已完成": 0, "搭建中": 0, "未进场": 0, "异常": 0 }
    };
  }

  function finishStats(s) {
    var t = s.total || 0;
    s.reportDoneRate = t ? Math.round((s.report["已报图"] / t) * 1000) / 10 : 0;
    s.buildDoneRate = t ? Math.round((s.build["已完成"] / t) * 1000) / 10 : 0;
    s.anomalyCount = s.build["异常"];
    return s;
  }

  function buildStats(booths, buildIndex) {
    var overall = blankStats();
    overall.anomalies = [];
    var byHall = {};
    var byZoneCategory = {};

    function bucket(map, key) {
      if (!map[key]) map[key] = blankStats();
      return map[key];
    }

    for (var i = 0; i < booths.length; i++) {
      var b = booths[i];
      var rec = buildIndex[b.no] || {};
      var targets = [overall, bucket(byHall, b.hall), bucket(byZoneCategory, b.zone_category)];
      for (var j = 0; j < targets.length; j++) {
        var s = targets[j];
        s.total += 1;
        if (s.report[rec.report_status] !== undefined) s.report[rec.report_status] += 1;
        if (s.build[rec.build_status] !== undefined) s.build[rec.build_status] += 1;
      }
      if (rec.build_status === "异常") {
        overall.anomalies.push({
          no: b.no,
          hall: b.hall,
          zone: b.zone,
          zone_category: b.zone_category,
          exhibitor_id: b.exhibitor_id,
          issue: rec.issue || "",
          report_status: rec.report_status || "",
          build_status: rec.build_status || "",
          updated_at: rec.updated_at || ""
        });
      }
    }

    overall.anomalies.sort(function (a, b) {
      if (a.updated_at !== b.updated_at) return a.updated_at < b.updated_at ? 1 : -1;
      return a.no < b.no ? -1 : 1;
    });
    finishStats(overall);
    Object.keys(byHall).forEach(function (k) { finishStats(byHall[k]); });
    Object.keys(byZoneCategory).forEach(function (k) { finishStats(byZoneCategory[k]); });

    return {
      total: overall.total,
      report: overall.report,
      build: overall.build,
      reportDoneRate: overall.reportDoneRate,
      buildDoneRate: overall.buildDoneRate,
      anomalyCount: overall.anomalyCount,
      anomalies: overall.anomalies,
      byHall: byHall,
      byZoneCategory: byZoneCategory
    };
  }

  function visitSummary(visits) {
    var out = { total: 0, "已接待": 0, "计划拜访": 0, "待确认": 0, "已改约": 0 };
    for (var i = 0; i < visits.length; i++) {
      out.total += 1;
      if (out[visits[i].status] !== undefined) out[visits[i].status] += 1;
    }
    return out;
  }

  function compareSlot(a, b) {
    if (a.slot !== b.slot) return a.slot < b.slot ? -1 : 1;
    if (a.booth_no !== b.booth_no) return a.booth_no < b.booth_no ? -1 : 1;
    return a.visit_id < b.visit_id ? -1 : 1;
  }

  function boothVisits(visits, boothNo) {
    return visits.filter(function (v) { return v.booth_no === boothNo; }).sort(compareSlot);
  }

  function groupSummary(visits) {
    var map = {};
    var list = [];
    for (var i = 0; i < visits.length; i++) {
      var v = visits[i];
      var g = map[v.group_id];
      if (!g) {
        g = map[v.group_id] = {
          group_id: v.group_id,
          group_name: v.group_name,
          total: 0,
          byStatus: { "已接待": 0, "计划拜访": 0, "待确认": 0, "已改约": 0 },
          visits: []
        };
        list.push(g);
      }
      g.visits.push(v);
      g.total += 1;
      if (g.byStatus[v.status] !== undefined) g.byStatus[v.status] += 1;
    }
    list.forEach(function (g) { g.visits.sort(compareSlot); });
    list.sort(function (a, b) {
      if (a.group_name !== b.group_name) return a.group_name < b.group_name ? -1 : 1;
      return a.group_id < b.group_id ? -1 : 1;
    });
    return list;
  }

  function parseDeepLink(search) {
    var params = new URLSearchParams(search || "");
    var view = params.get("view") || "map";
    if (["map", "board", "groups"].indexOf(view) === -1) view = "map";
    var booth = params.get("booth");
    if (booth) {
      booth = booth.trim().toUpperCase();
      if (!booth) booth = null;
    } else {
      booth = null;
    }
    return { view: view, booth: booth };
  }

  function buildShareUrl(href, boothNo) {
    var u = new URL(href);
    u.search = "?booth=" + encodeURIComponent(boothNo);
    u.hash = "";
    return u.toString();
  }

  function formatShareText(booth, exhibitor, url) {
    var name = exhibitor && exhibitor.name ? exhibitor.name : "";
    return "【展位直达】" + booth.no + " " + name +
      "（" + booth.hall + " " + booth.zone + "区 · " + booth.zone_category + "）\n" + url;
  }

  return {
    COLOR_MODES: COLOR_MODES,
    PALETTES: PALETTES,
    DEFAULT_FILL: DEFAULT_FILL,
    VISIT_STATUSES: VISIT_STATUSES,
    colorFor: colorFor,
    normalize: normalize,
    findBooth: findBooth,
    searchBooths: searchBooths,
    hasValue: hasValue,
    isActiveFilter: isActiveFilter,
    matchesFilters: matchesFilters,
    filterBooths: filterBooths,
    getNeighbors: getNeighbors,
    buildStats: buildStats,
    visitSummary: visitSummary,
    boothVisits: boothVisits,
    groupSummary: groupSummary,
    parseDeepLink: parseDeepLink,
    buildShareUrl: buildShareUrl,
    formatShareText: formatShareText
  };
});
