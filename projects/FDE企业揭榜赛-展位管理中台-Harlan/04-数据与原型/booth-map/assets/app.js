/* 展位管理中台 · 页面交互（无外部依赖） */
(function () {
  "use strict";

  var DATA = window.__DEMO_DATA__;
  var Core = window.BoothCore;
  var Store = window.BoothStore;
  var t0 = (window.performance && performance.now) ? performance.now() : Date.now();

  if (!DATA || !Core || !Store) {
    document.body.innerHTML = '<p style="padding:24px">数据加载失败：请确认 data/demo-data.js 与 assets/core.js、assets/store.js 存在。</p>';
    return;
  }

  var SVG_NS = "http://www.w3.org/2000/svg";
  var HALL_GAP = 24;
  var HALL_W = DATA.halls[0].w;
  var HALL_H = DATA.halls[0].h;
  var ALL_H = DATA.halls.length * HALL_H + (DATA.halls.length - 1) * HALL_GAP;
  var MIN_VB_W = 150;

  function $(id) { return document.getElementById(id); }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // ---------- 索引 ----------
  var exIndex = {};
  DATA.exhibitors.forEach(function (e) { exIndex[e.id] = e; });
  var boothIndex = {};
  DATA.booths.forEach(function (b) { boothIndex[b.no] = b; });
  var buildIndex = {};
  DATA.build_progress.forEach(function (r) { buildIndex[r.booth_no] = r; });
  var hallIndex = {};
  DATA.halls.forEach(function (h) { hallIndex[h.id] = h; });
  var boothsByHall = {};
  DATA.halls.forEach(function (h) { boothsByHall[h.id] = []; });
  DATA.booths.forEach(function (b) { boothsByHall[b.hall].push(b); });

  // ---------- 数据仓库（localStorage：异常 issues + 拜访意向 visits） ----------
  var issueRepo = Store.createIssueRepository({ seed: DATA.issues || [] });
  var visitRepo = Store.createVisitRepository({ seed: DATA.visits || [] });

  // ---------- 状态 ----------
  var state = {
    view: "map",
    hall: DATA.halls[0].id,
    colorMode: "country",
    filters: { country: new Set(), industry: new Set(), zoneCategory: new Set() },
    selected: null,
    boardHall: "all",
    issueStatus: "全部",
    groupStatus: "全部",
    selectedGroup: null,
    issues: [],
    localVisits: [],
    visits: []
  };

  var matchSet = null;
  var vb = null;
  var fitVB = null;
  var boothRects = [];

  // ---------- 小工具 ----------
  var toastTimer = null;
  function toast(msg) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2400);
  }

  function statusClass(s) {
    if (s === "已接待") return "done";
    if (s === "计划拜访") return "plan";
    if (s === "待确认") return "tbd";
    return "moved";
  }

  function buildClass(s) {
    if (s === "已完成") return "ok";
    if (s === "搭建中") return "mid";
    if (s === "未进场") return "wait";
    return "bad";
  }

  function reloadVisits() {
    state.localVisits = visitRepo.local();
    state.visits = visitRepo.list();
  }

  function reloadIssues() {
    state.issues = issueRepo.list();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  // ---------- 地图构建 ----------
  function svgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }

  function buildMap() {
    var frag = document.createDocumentFragment();
    DATA.halls.forEach(function (h) {
      var g = svgEl("g", { "class": "hall-group", "data-hall": h.id });
      g.appendChild(svgEl("rect", { "class": "hall-bg", x: 0, y: 0, width: HALL_W, height: HALL_H, rx: 14 }));

      var title = svgEl("text", { "class": "hall-title", x: 28, y: 30 });
      title.textContent = h.name;
      g.appendChild(title);

      var meta = svgEl("text", { "class": "hall-meta", x: 28, y: 50 });
      meta.textContent = h.booth_count + " 个展位 · 4 个展区 · 展区主题：" + h.theme;
      g.appendChild(meta);

      h.zones.forEach(function (z) {
        g.appendChild(svgEl("rect", { "class": "zone-rect", x: z.x, y: z.y, width: z.w, height: z.h, rx: 6 }));
        var zl = svgEl("text", { "class": "zone-label", x: z.x, y: z.y - 8 });
        zl.textContent = z.label;
        g.appendChild(zl);
      });

      boothsByHall[h.id].forEach(function (b) {
        var r = svgEl("rect", {
          "class": "booth",
          "data-no": b.no,
          x: b.x, y: b.y, width: b.w, height: b.h, rx: 2
        });
        g.appendChild(r);
        boothRects.push(r);

        var t = svgEl("text", { "class": "booth-label", x: b.x + 2, y: b.y + 11 });
        t.textContent = b.no.slice(h.id.length);
        g.appendChild(t);
      });

      frag.appendChild(g);
    });
    $("hall-groups").appendChild(frag);
  }

  // ---------- 视口 / 缩放 / 平移 ----------
  function applyViewBox() {
    if (!vb) return;
    $("map-svg").setAttribute("viewBox", vb.x + " " + vb.y + " " + vb.w + " " + vb.h);
    updateLabelVisibility();
  }

  function updateLabelVisibility() {
    var svg = $("map-svg");
    var ctm = svg.getScreenCTM ? svg.getScreenCTM() : null;
    var scale = ctm ? Math.abs(ctm.a) : 0;
    svg.classList.toggle("labels-on", scale >= 0.85);
  }

  function clampVB() {
    if (vb.w >= fitVB.w) { vb.w = fitVB.w; vb.h = fitVB.h; vb.x = 0; vb.y = 0; return; }
    if (vb.x < 0) vb.x = 0;
    if (vb.y < 0) vb.y = 0;
    if (vb.x + vb.w > fitVB.w) vb.x = fitVB.w - vb.w;
    if (vb.y + vb.h > fitVB.h) vb.y = fitVB.h - vb.h;
  }

  function screenScale() {
    var ctm = $("map-svg").getScreenCTM();
    return ctm ? Math.abs(ctm.a) : 1;
  }

  function svgPointFromClient(clientX, clientY) {
    var svg = $("map-svg");
    var ctm = svg.getScreenCTM();
    if (!ctm) return { x: vb.x, y: vb.y };
    var pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    var p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }

  function zoomTo(newW, pt) {
    newW = Math.max(MIN_VB_W, Math.min(fitVB.w, newW));
    if (Math.abs(newW - vb.w) < 0.01) return;
    var k = newW / vb.w;
    vb.x = pt.x - (pt.x - vb.x) * k;
    vb.y = pt.y - (pt.y - vb.y) * k;
    vb.w = newW;
    vb.h = vb.h * k;
    clampVB();
    applyViewBox();
  }

  function focusBooth(b, width) {
    var w = Math.max(MIN_VB_W, Math.min(fitVB.w, width || 700));
    var k = w / fitVB.w;
    vb.w = w;
    vb.h = fitVB.h * k;
    vb.x = b.x + b.w / 2 - vb.w / 2;
    vb.y = b.y + b.h / 2 - vb.h / 2;
    clampVB();
    applyViewBox();
  }

  function isNarrow() {
    return window.matchMedia ? window.matchMedia("(max-width: 980px)").matches : window.innerWidth <= 980;
  }

  // M-03：移动端首屏默认放大 2.4 倍（以当前馆中心为焦点），避免整馆缩成细条
  function applyMobileInitialZoom() {
    if (!isNarrow() || state.hall === "all") return;
    var k = 2.4;
    var w = fitVB.w / k;
    var h = fitVB.h / k;
    vb = { x: fitVB.x + (fitVB.w - w) / 2, y: fitVB.y + (fitVB.h - h) / 2, w: w, h: h };
    clampVB();
    applyViewBox();
  }

  function renderHallTabs() {
    var html = DATA.halls.map(function (h) {
      return '<button type="button" class="hall-tab' + (state.hall === h.id ? " is-active" : "") +
        '" data-hall="' + escapeHtml(h.id) + '" role="tab">' + escapeHtml(h.id) + '</button>';
    }).join("");
    html += '<button type="button" class="hall-tab' + (state.hall === "all" ? " is-active" : "") +
      '" data-hall="all" role="tab">全场</button>';
    $("hall-tabs").innerHTML = html;
  }

  function setHall(hallId) {
    state.hall = hallId;
    var isAll = hallId === "all";
    var groups = document.querySelectorAll(".hall-group");
    Array.prototype.forEach.call(groups, function (g, idx) {
      if (isAll) {
        g.style.display = "";
        g.setAttribute("transform", "translate(0," + (idx * (HALL_H + HALL_GAP)) + ")");
      } else {
        g.style.display = g.getAttribute("data-hall") === hallId ? "" : "none";
        g.setAttribute("transform", "translate(0,0)");
      }
    });
    fitVB = isAll ? { x: 0, y: 0, w: HALL_W, h: ALL_H } : { x: 0, y: 0, w: HALL_W, h: HALL_H };
    vb = { x: fitVB.x, y: fitVB.y, w: fitVB.w, h: fitVB.h };
    if (isNarrow() && !isAll) applyMobileInitialZoom();
    else applyViewBox();
    renderHallTabs();
  }

  // ---------- 着色 / 筛选 ----------
  var counts = { country: {}, industry: {}, zoneCategory: {} };
  DATA.booths.forEach(function (b) {
    var ex = exIndex[b.exhibitor_id] || {};
    counts.country[ex.country] = (counts.country[ex.country] || 0) + 1;
    counts.industry[ex.industry] = (counts.industry[ex.industry] || 0) + 1;
    counts.zoneCategory[b.zone_category] = (counts.zoneCategory[b.zone_category] || 0) + 1;
  });

  var FILTER_DIMS = [
    { key: "country", label: "国别" },
    { key: "industry", label: "行业" },
    { key: "zoneCategory", label: "展区类别" }
  ];

  function renderFilters() {
    var html = "";
    FILTER_DIMS.forEach(function (dim) {
      var values = Object.keys(counts[dim.key]).sort(function (a, b) {
        return counts[dim.key][b] - counts[dim.key][a] || (a < b ? -1 : 1);
      });
      html += '<div class="filter-group" data-dim="' + dim.key + '"><h4>' + dim.label + '</h4><div class="chips">';
      values.forEach(function (v) {
        var on = state.filters[dim.key].has(v);
        html += '<button type="button" class="chip' + (on ? " is-on" : "") + '" data-dim="' + dim.key +
          '" data-value="' + escapeHtml(v) + '">' + escapeHtml(v) +
          '<span class="chip-count">' + counts[dim.key][v] + '</span></button>';
      });
      html += "</div></div>";
    });
    $("filters").innerHTML = html;
  }

  function updateFilters() {
    var active = Core.isActiveFilter(state.filters.country) ||
      Core.isActiveFilter(state.filters.industry) ||
      Core.isActiveFilter(state.filters.zoneCategory);
    matchSet = active ? Core.filterBooths(DATA.booths, exIndex, state.filters) : null;
    $("match-count").textContent = active
      ? "匹配 " + matchSet.size + " / " + DATA.booths.length + " 个展位"
      : "共 " + DATA.booths.length + " 个展位";
    var activeCount = state.filters.country.size + state.filters.industry.size + state.filters.zoneCategory.size;
    var countEl = $("filter-count");
    if (countEl) { countEl.hidden = activeCount === 0; countEl.textContent = activeCount; }
    var doneBtn = $("filter-done");
    if (doneBtn) doneBtn.textContent = active ? "查看结果（匹配 " + matchSet.size + "）" : "查看结果（全部 " + DATA.booths.length + "）";
    renderFilters();
    applyBoothStyles();
  }

  function setFiltersOpen(open) {
    document.body.classList.toggle("filters-open", !!open);
    var backdrop = $("filter-backdrop");
    if (backdrop) backdrop.hidden = !open;
    var trigger = $("open-filters");
    if (trigger) trigger.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function closeFilters() { setFiltersOpen(false); }

  function applyBoothStyles() {
    var t = (window.performance && performance.now) ? performance.now() : 0;
    var mode = state.colorMode;
    var hasFilter = !!matchSet;
    for (var i = 0; i < boothRects.length; i++) {
      var r = boothRects[i];
      var no = r.getAttribute("data-no");
      var b = boothIndex[no];
      var ex = exIndex[b.exhibitor_id] || {};
      var rec = buildIndex[no] || {};
      r.setAttribute("fill", Core.colorFor(mode, b, ex, rec));
      var dim = hasFilter && !matchSet.has(no);
      if (dim !== r.classList.contains("is-dim")) r.classList.toggle("is-dim", dim);
      var sel = state.selected === no;
      if (sel !== r.classList.contains("is-selected")) r.classList.toggle("is-selected", sel);
    }
    if (t) window.__LAST_STYLE_MS = Math.round((performance.now() - t) * 10) / 10;
  }

  var LEGEND_TITLES = { country: "国别", industry: "行业", zoneCategory: "展区类别", build: "搭建状态" };

  function renderLegend() {
    var el = $("legend");
    var mode = state.colorMode;
    if (mode === "none") {
      el.innerHTML = '<span class="legend-item">不设色（默认底色 ' + Core.DEFAULT_FILL + '）</span>';
      return;
    }
    var palette = Core.PALETTES[mode] || {};
    var keys = Object.keys(palette);
    if (mode === "build") keys = ["未进场", "搭建中", "已完成", "异常"];
    el.innerHTML = '<span class="legend-item"><strong>' + (LEGEND_TITLES[mode] || "") + '</strong></span>' +
      keys.map(function (k) {
        return '<span class="legend-item"><span class="legend-swatch" style="background:' + palette[k] + '"></span>' +
          escapeHtml(k) + '</span>';
      }).join("");
  }

  // ---------- 详情 ----------
  function visitItemHtml(v) {
    return '<li class="visit-item">' +
      '<div class="visit-top"><span class="badge badge-' + statusClass(v.status) + '">' + escapeHtml(v.status) + '</span>' +
      '<strong>' + escapeHtml(v.group_name) + '</strong>' +
      (v.local ? '<span class="tag tag-local">本机新增</span>' : '') +
      '</div>' +
      '<div class="visit-meta">' + escapeHtml(v.slot) + ' · ' + escapeHtml(v.owner || "") +
      ' · 优先级 ' + escapeHtml(v.priority || "普通") + '</div>' +
      (v.note ? '<p class="visit-note">' + escapeHtml(v.note) + '</p>' : '') +
      '</li>';
  }

  function severityClass(s) {
    if (s === "高") return "high";
    if (s === "中") return "mid";
    return "low";
  }

  function issueStatusClass(s) {
    if (s === "待处理") return "pending";
    if (s === "处理中") return "progress";
    return "closed";
  }

  function issueBadges(it) {
    return '<span class="badge sev-' + severityClass(it.severity) + '">' + escapeHtml(it.severity || "低") + '</span>' +
      '<span class="badge issue-st-' + issueStatusClass(it.status) + '">' + escapeHtml(it.status || "待处理") + '</span>';
  }

  function issueLocalTags(it) {
    var html = "";
    if (issueRepo.isLocal(it.id)) html += '<span class="tag tag-local">本机新增</span>';
    if (issueRepo.isOverridden(it.id)) html += '<span class="tag tag-local">本机已更新</span>';
    return html;
  }

  function historyItemsHtml(history, limit) {
    var arr = Array.isArray(history) ? history.slice() : [];
    if (limit && arr.length > limit) arr = arr.slice(-limit);
    arr.reverse();
    return arr.map(function (h) {
      return '<li class="history-item">' +
        '<span class="history-at">' + escapeHtml(h.at || "") + '</span>' +
        '<span class="history-by">' + escapeHtml(h.by || "") + '</span>' +
        '<span class="history-action">' + escapeHtml(h.action || "") + '</span>' +
        '<span class="history-note">' + escapeHtml(h.note || "") + '</span>' +
        '</li>';
    }).join("");
  }

  function issueSectionHtml(issues) {
    var cards = issues.map(function (it) {
      var hist = historyItemsHtml(it.history, 3);
      return '<div class="detail-issue" data-issue-id="' + escapeHtml(it.id) + '">' +
        '<div class="issue-head">' +
          '<span class="issue-title">' + escapeHtml(it.category || "其他") + ' · ' + escapeHtml(it.title || "") + '</span>' +
          issueBadges(it) + issueLocalTags(it) +
        '</div>' +
        ((it.description && it.description !== it.title) ? '<p class="issue-desc">' + escapeHtml(it.description) + '</p>' : '') +
        '<dl class="issue-facts">' +
          '<div><dt>责任人</dt><dd>' + escapeHtml(it.owner || "—") + '</dd></div>' +
          '<div><dt>上报</dt><dd>' + escapeHtml(it.reported_at || "—") + ' · ' + escapeHtml(it.reporter || "") + '</dd></div>' +
          '<div><dt>计划完成</dt><dd>' + escapeHtml(it.due_at || "—") + '</dd></div>' +
          '<div><dt>最近更新</dt><dd>' + escapeHtml(it.updated_at || "—") + '</dd></div>' +
          (it.resolution ? '<div><dt>处理说明</dt><dd>' + escapeHtml(it.resolution) + '</dd></div>' : '') +
          (it.resolved_at ? '<div><dt>闭环时间</dt><dd>' + escapeHtml(it.resolved_at) + '</dd></div>' : '') +
        '</dl>' +
        (hist ? '<div class="issue-history"><span class="muted">更新记录（最近 3 条）</span>' +
          '<ul class="history-list">' + hist + '</ul></div>' : '') +
        '<div class="action-row">' +
          '<button type="button" class="btn btn-sm" data-issue-update="' + escapeHtml(it.id) + '">更新异常</button>' +
        '</div>' +
        '</div>';
    }).join("");
    return '<section class="detail-section issue-section">' +
      '<h3>异常信息 <span class="muted">' + issues.length + ' 条</span></h3>' +
      cards + '</section>';
  }

  function renderDetail() {
    var body = $("detail-body");
    var empty = $("detail-empty");
    var b = state.selected ? boothIndex[state.selected] : null;
    if (!b) {
      body.hidden = true;
      body.innerHTML = "";
      empty.hidden = false;
      document.body.classList.remove("has-selection");
      return;
    }

    var ex = exIndex[b.exhibitor_id] || {};
    var hall = hallIndex[b.hall] || {};
    var rec = buildIndex[b.no] || {};
    var visits = Core.boothVisits(state.visits, b.no);
    var vs = Core.visitSummary(visits);
    var neighbors = Core.getNeighbors(b, DATA.booths, 8);
    var boothIssues = state.issues.filter(function (it) { return it.booth_no === b.no; });

    var visitHtml = visits.length
      ? visits.map(visitItemHtml).join("")
      : '<li class="visit-empty">暂无接待记录，可点击「登记拜访意向」添加</li>';

    var neighborHtml = neighbors.map(function (n) {
      var nex = exIndex[n.exhibitor_id] || {};
      return '<button type="button" class="neighbor" data-no="' + escapeHtml(n.no) + '">' +
        '<span class="neighbor-no">' + escapeHtml(n.no) + '</span>' +
        '<span class="neighbor-name">' + escapeHtml(nex.name || "") + '</span></button>';
    }).join("");

    body.innerHTML =
      '<header class="detail-head">' +
        '<div>' +
          '<div class="detail-no">' + escapeHtml(b.no) + '</div>' +
          '<h2 class="detail-name">' + escapeHtml(ex.name || "") + '</h2>' +
          '<div class="tag-row">' +
            '<span class="tag">' + escapeHtml(ex.country || "") + '</span>' +
            '<span class="tag">' + escapeHtml(ex.industry || "") + '</span>' +
            '<span class="tag">' + escapeHtml(b.zone_category) + '</span>' +
          '</div>' +
        '</div>' +
        '<button class="icon-btn" id="detail-close" type="button" aria-label="关闭详情">×</button>' +
      '</header>' +
      '<dl class="facts">' +
        '<div><dt>场馆</dt><dd>' + escapeHtml(hall.name || b.hall) + '</dd></div>' +
        '<div><dt>展位</dt><dd>' + escapeHtml(b.no) + '（' + escapeHtml(b.zone) + ' 区 · ' + escapeHtml(b.zone_category) + '）</dd></div>' +
        '<div><dt>面积 / 类型</dt><dd>' + b.area_sqm + ' ㎡ · ' + escapeHtml(b.booth_type) + '</dd></div>' +
        '<div><dt>展商诉求</dt><dd>' + escapeHtml(ex.demand || "—") + '</dd></div>' +
      '</dl>' +
      '<div class="action-row">' +
        '<button class="btn btn-primary" id="btn-copy-link" type="button">复制展位链接</button>' +
        '<button class="btn" id="btn-toggle-visit" type="button">登记拜访意向</button>' +
      '</div>' +
      '<div class="share-box" id="share-box" hidden>' +
        '<input id="share-url" readonly aria-label="展位链接">' +
        '<button class="btn" id="btn-copy-share" type="button">复制</button>' +
      '</div>' +
      '<form id="visit-form" class="visit-form" hidden>' +
        '<div class="field"><label for="vf-group">团组名称 *</label><input id="vf-group" placeholder="例如：长三角采购商团" autocomplete="off"></div>' +
        '<div class="field-row">' +
          '<div class="field"><label for="vf-status">状态</label><select id="vf-status"><option>计划拜访</option><option>待确认</option><option>已接待</option><option>已改约</option></select></div>' +
          '<div class="field"><label for="vf-owner">接待组</label><select id="vf-owner"><option>接待组 A</option><option>接待组 B</option><option>接待组 C</option><option>接待组 D</option></select></div>' +
        '</div>' +
        '<div class="field"><label for="vf-slot">时间</label><input id="vf-slot" type="datetime-local" aria-label="拜访时间（可留空）"></div>' +
        '<div class="field"><label for="vf-note">备注</label><input id="vf-note" placeholder="可选"></div>' +
        '<div class="action-row">' +
          '<button class="btn btn-primary" type="submit">保存意向</button>' +
          '<button class="btn" type="button" id="vf-cancel">取消</button>' +
        '</div>' +
      '</form>' +
      '<section class="detail-section">' +
        '<h3>接待与拜访 <span class="muted">' + vs.total + ' 条 · 已接待 ' + vs["已接待"] +
          ' · 计划拜访 ' + vs["计划拜访"] + ' · 待确认 ' + vs["待确认"] + ' · 已改约 ' + vs["已改约"] + '</span></h3>' +
        '<ul class="visit-list">' + visitHtml + '</ul>' +
      '</section>' +
      '<section class="detail-section">' +
        '<h3>搭建进度</h3>' +
        '<div class="build-kv">' +
          '<span class="badge badge-report">报图：' + escapeHtml(rec.report_status || "—") + '</span>' +
          '<span class="badge badge-build-' + buildClass(rec.build_status) + '">搭建：' + escapeHtml(rec.build_status || "—") + '</span>' +
          '<span class="muted">更新 ' + escapeHtml(rec.updated_at || "—") + '</span>' +
        '</div>' +
        ((rec.issue && !boothIssues.length) ? '<p class="issue">问题：' + escapeHtml(rec.issue) + '</p>' : '') +
      '</section>' +
      (boothIssues.length ? issueSectionHtml(boothIssues) : '') +
      '<section class="detail-section">' +
        '<h3>周边展位 <span class="muted">同展区最近 8 个</span></h3>' +
        '<div class="neighbors">' + neighborHtml + '</div>' +
      '</section>';

    empty.hidden = true;
    body.hidden = false;
    document.body.classList.add("has-selection");

    bindDetailEvents(b.no);
  }

  function bindDetailEvents(no) {
    var body = $("detail-body");
    var closeBtn = $("detail-close");
    if (closeBtn) closeBtn.addEventListener("click", clearSelection);

    var copyBtn = $("btn-copy-link");
    if (copyBtn) copyBtn.addEventListener("click", function () { copyShareLink(no); });

    var toggleBtn = $("btn-toggle-visit");
    if (toggleBtn) toggleBtn.addEventListener("click", function () {
      var form = $("visit-form");
      form.hidden = !form.hidden;
      if (!form.hidden) { var gi = $("vf-group"); if (gi) gi.focus(); }
    });

    var cancelBtn = $("vf-cancel");
    if (cancelBtn) cancelBtn.addEventListener("click", function () { $("visit-form").hidden = true; });

    var form = $("visit-form");
    if (form) form.addEventListener("submit", function (e) { handleVisitSubmit(e, no); });

    var copyShareBtn = $("btn-copy-share");
    if (copyShareBtn) copyShareBtn.addEventListener("click", function () {
      var inp = $("share-url");
      if (inp) copyText(inp.value).then(function (ok) { toast(ok ? "已复制链接" : "复制失败，请手动复制"); });
    });

    var neigh = body.querySelector(".neighbors");
    if (neigh) neigh.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".neighbor") : null;
      if (!btn) return;
      selectBooth(btn.getAttribute("data-no"), { focus: true });
    });

    Array.prototype.forEach.call(body.querySelectorAll("[data-issue-update]"), function (btn) {
      btn.addEventListener("click", function () {
        openIssueDialog("update", btn.getAttribute("data-issue-update"));
      });
    });
  }

  function clearSelection() {
    state.selected = null;
    applyBoothStyles();
    renderDetail();
    syncUrl();
  }

  function showShareBox(url) {
    var box = $("share-box");
    var input = $("share-url");
    if (!box || !input) return;
    input.value = url;
    box.hidden = false;
  }

  function copyShareLink(no) {
    var url = Core.buildShareUrl(window.location.href, no);
    showShareBox(url);
    copyText(url).then(function (ok) { toast(ok ? "已复制展位链接" : "复制失败，请手动复制链接"); });
  }

  function normalizeDateTime(v) {
    v = (v || "").trim();
    if (!v) return "";
    return v.replace("T", " ").slice(0, 16);
  }

  function normalizeSlot(v) {
    return normalizeDateTime(v) || "待定";
  }

  function handleVisitSubmit(e, no) {
    e.preventDefault();
    var group = ($("vf-group").value || "").trim();
    if (!group) { toast("请填写团组名称"); return; }
    var rec;
    try {
      rec = visitRepo.create({
        group_name: group,
        booth_no: no,
        status: $("vf-status").value,
        slot: normalizeSlot($("vf-slot").value),
        owner: $("vf-owner").value,
        priority: "普通",
        note: ($("vf-note").value || "").trim()
      });
    } catch (err) {
      toast(err.message || "登记失败");
      return;
    }
    reloadVisits();
    toast("已登记：" + group + " → " + no);
    renderDetail();
    showShareBox(Core.buildShareUrl(window.location.href, no));
  }

  // ---------- 选中 / 深链 ----------
  function selectBooth(no, opts) {
    opts = opts || {};
    var b = boothIndex[no];
    if (!b) { toast("未找到展位：" + no); return; }
    state.selected = no;
    if (state.hall !== b.hall) setHall(b.hall);
    if (opts.focus !== false) focusBooth(b);
    applyBoothStyles();
    renderDetail();
    syncUrl();
  }

  function syncUrl() {
    try {
      var params = new URLSearchParams();
      if (state.view !== "map") params.set("view", state.view);
      if (state.selected) params.set("booth", state.selected);
      var qs = params.toString();
      var url = window.location.pathname + (qs ? "?" + qs : "");
      window.history.replaceState(null, "", url);
    } catch (e) { /* ignore */ }
  }

  function switchView(view) {
    if (view !== "map") closeFilters();
    state.view = view;
    ["map", "board", "groups"].forEach(function (v) {
      $("view-" + v).hidden = v !== view;
    });
    var tabs = document.querySelectorAll(".view-tab");
    Array.prototype.forEach.call(tabs, function (t) {
      t.classList.toggle("is-active", t.getAttribute("data-view") === view);
    });
    if (view === "board") renderBoard();
    if (view === "groups") renderGroups();
    if (view === "map") updateLabelVisibility();
    syncUrl();
  }

  function goToBooth(no) {
    if (!boothIndex[no]) return;
    closeFilters();
    if (state.view !== "map") switchView("map");
    selectBooth(no, { focus: true });
  }

  // ---------- 搭建看板 ----------
  function kpiHtml(value, label, sub) {
    return '<div class="kpi-card"><div class="kpi-value">' + value + '</div>' +
      '<div class="kpi-label">' + label + '</div>' +
      (sub ? '<div class="kpi-sub">' + sub + '</div>' : '') + '</div>';
  }

  function renderBoard() {
    var list = state.boardHall === "all"
      ? DATA.booths
      : DATA.booths.filter(function (b) { return b.hall === state.boardHall; });
    var visibleIssues = state.boardHall === "all"
      ? state.issues
      : state.issues.filter(function (it) { return it.hall === state.boardHall; });
    var st = Core.buildStats(list, buildIndex, visibleIssues);
    var allStats = Core.buildStats(DATA.booths, buildIndex, state.issues);

    var segHtml = '<button type="button" data-hall="all" class="' + (state.boardHall === "all" ? "is-active" : "") + '">全部</button>';
    DATA.halls.forEach(function (h) {
      segHtml += '<button type="button" data-hall="' + escapeHtml(h.id) + '" class="' +
        (state.boardHall === h.id ? "is-active" : "") + '">' + escapeHtml(h.id) + '</button>';
    });
    $("board-hall-filter").innerHTML = segHtml;

    $("board-kpis").innerHTML =
      kpiHtml(st.total, "展位数", state.boardHall === "all" ? "全场" : state.boardHall + " 馆") +
      kpiHtml(st.reportDoneRate + "%", "报图完成率", "已报图 " + st.report["已报图"] + " / " + st.total) +
      kpiHtml(st.buildDoneRate + "%", "搭建完成率", "已完成 " + st.build["已完成"] + " / " + st.total) +
      kpiHtml(st.anomalyOpen, "异常展位", "累计 " + st.anomalyCount + " · 已闭环 " + st.anomalyClosed);

    var rows = DATA.halls.map(function (h) {
      var s = allStats.byHall[h.id];
      return '<tr>' +
        '<td><strong>' + escapeHtml(h.id) + '</strong> ' + escapeHtml(h.theme) + '</td>' +
        '<td>' + s.total + '</td>' +
        '<td>' + s.report["已报图"] + '</td>' +
        '<td>' + s.report["待补正"] + '</td>' +
        '<td>' + s.report["未报图"] + '</td>' +
        '<td>' + s.reportDoneRate + '%</td>' +
        '<td>' + s.build["已完成"] + '</td>' +
        '<td>' + s.build["搭建中"] + '</td>' +
        '<td>' + s.build["未进场"] + '</td>' +
        '<td>' + s.anomalyOpen + '</td>' +
        '<td><button type="button" class="link-btn board-hall-btn" data-hall="' + escapeHtml(h.id) + '">查看该馆</button></td>' +
        '</tr>';
    }).join("");
    $("board-hall-table").innerHTML =
      '<thead><tr><th>场馆</th><th>展位</th><th>已报图</th><th>待补正</th><th>未报图</th><th>报图完成率</th>' +
      '<th>已完成</th><th>搭建中</th><th>未进场</th><th>异常</th><th></th></tr></thead><tbody>' + rows + '</tbody>';

    var zcats = ["国际展区", "品牌展区", "产业展区", "创新展区"];
    $("board-zone-bars").innerHTML = zcats.map(function (cat) {
      var s = st.byZoneCategory[cat];
      if (!s) return "";
      return '<div class="bar-row">' +
        '<div class="bar-label">' + escapeHtml(cat) + ' <span class="muted">' + s.total + ' 展位</span></div>' +
        '<div class="bar-line"><span>报图</span><div class="bar-track"><div class="bar-fill" style="width:' + s.reportDoneRate +
        '%;background:#34d399"></div></div><span class="bar-value">' + s.reportDoneRate + '%</span></div>' +
        '<div class="bar-line"><span>搭建</span><div class="bar-track"><div class="bar-fill" style="width:' + s.buildDoneRate +
        '%;background:#60a5fa"></div></div><span class="bar-value">' + s.buildDoneRate + '%</span></div>' +
        '</div>';
    }).join("");

    var ISSUE_TABS = ["全部"].concat(Core.ISSUE_STATUSES || ["待处理", "处理中", "已闭环"]);
    $("issue-status-filter").innerHTML = ISSUE_TABS.map(function (s) {
      return '<button type="button" role="tab" data-issue-status="' + escapeHtml(s) + '" class="' +
        (state.issueStatus === s ? "is-active" : "") + '">' + escapeHtml(s) + '</button>';
    }).join("");

    var isum = Core.issueSummary(visibleIssues);
    var filteredAnoms = st.anomalies.filter(function (a) {
      return state.issueStatus === "全部" || a.status === state.issueStatus;
    });
    $("board-anomaly-count").textContent = "共 " + visibleIssues.length + " 个 · 未闭环 " + isum.open +
      " · 已闭环 " + isum.closed +
      (state.issueStatus === "全部" ? "" : " · 显示 " + filteredAnoms.length + " 条");
    var anoms = filteredAnoms.slice(0, 100).map(function (a) {
      var ex = exIndex[a.exhibitor_id] || {};
      var tags = "";
      if (issueRepo.isLocal(a.id)) tags += '<span class="tag tag-local">本机新增</span>';
      if (issueRepo.isOverridden(a.id)) tags += '<span class="tag tag-local">本机已更新</span>';
      var meta = escapeHtml(a.owner || "") + " · 更新 " + escapeHtml(a.updated_at || "");
      if (a.due_at) meta += " · 计划 " + escapeHtml(a.due_at);
      return '<div class="anomaly-item" data-id="' + escapeHtml(a.id) + '" data-no="' + escapeHtml(a.no) + '">' +
        '<div class="anomaly-main">' +
          '<div class="anomaly-top">' +
            '<span class="anomaly-no">' + escapeHtml(a.no) + '</span>' +
            '<span class="anomaly-name">' + escapeHtml(ex.name || "") + '</span>' +
            issueBadges(a) + tags +
          '</div>' +
          '<div class="anomaly-issue">' + escapeHtml(a.category || "其他") + ' · ' + escapeHtml(a.title || a.issue || "—") + '</div>' +
          '<div class="anomaly-meta">' + meta + '</div>' +
        '</div>' +
        '<div class="anomaly-actions">' +
          '<button type="button" class="btn btn-sm" data-action="view">查看展位</button>' +
          '<button type="button" class="btn btn-sm btn-primary" data-action="update">更新</button>' +
        '</div>' +
      '</div>';
    }).join("");
    $("board-anomalies").innerHTML = anoms ||
      '<p class="muted" style="padding:8px">' + (visibleIssues.length ? "该状态下暂无异常" : "暂无异常") + '</p>';
    if (filteredAnoms.length > 100) {
      $("board-anomalies").innerHTML += '<p class="muted">仅显示前 100 条，共 ' + filteredAnoms.length + ' 条</p>';
    }
  }

  // ---------- 团组接待 ----------
  var GROUP_STATUSES = ["全部", "已接待", "计划拜访", "待确认", "已改约"];

  function renderGroups() {
    var vs = Core.visitSummary(state.visits);

    $("group-status-filter").innerHTML = GROUP_STATUSES.map(function (s) {
      return '<button type="button" data-status="' + escapeHtml(s) + '" class="' +
        (state.groupStatus === s ? "is-active" : "") + '">' + escapeHtml(s) + '</button>';
    }).join("");

    var localCount = state.localVisits.length;
    var clearBtn = $("clear-local");
    if (localCount > 0) {
      clearBtn.hidden = false;
      clearBtn.textContent = "清空本机登记（" + localCount + "）";
    } else {
      clearBtn.hidden = true;
      clearBtn.textContent = "";
    }

    var groupsAll = Core.groupSummary(state.visits);
    $("group-kpis").innerHTML =
      kpiHtml(groupsAll.length, "团组数", "全部拜访团组") +
      kpiHtml(vs.total, "拜访记录", "含本机新增 " + localCount + " 条") +
      kpiHtml(vs["已接待"], "已接待", "") +
      kpiHtml(vs["计划拜访"], "计划拜访", "");

    var filtered = state.groupStatus === "全部"
      ? state.visits
      : state.visits.filter(function (v) { return v.status === state.groupStatus; });
    var groups = Core.groupSummary(filtered);

    if (!groups.length) {
      $("group-list").innerHTML = '<p class="muted" style="padding:8px">该状态下暂无拜访记录</p>';
      $("group-detail").innerHTML = "";
      return;
    }

    if (!state.selectedGroup || !groups.some(function (g) { return g.group_id === state.selectedGroup; })) {
      state.selectedGroup = groups[0].group_id;
    }

    $("group-list").innerHTML = groups.map(function (g) {
      return '<button type="button" class="group-item' + (g.group_id === state.selectedGroup ? " is-active" : "") +
        '" data-group="' + escapeHtml(g.group_id) + '">' +
        '<span class="group-name">' + escapeHtml(g.group_name) + '</span>' +
        '<span class="group-meta">' + g.total + ' 个点位 · 已接待 ' + g.byStatus["已接待"] +
        ' · 计划 ' + g.byStatus["计划拜访"] + ' · 待确认 ' + g.byStatus["待确认"] + '</span>' +
        '</button>';
    }).join("");

    var g = groups.filter(function (x) { return x.group_id === state.selectedGroup; })[0];
    $("group-detail").innerHTML =
      '<h3 style="margin:0 0 4px;font-size:16px">' + escapeHtml(g.group_name) +
        ' <span class="muted">' + g.total + ' 个点位</span></h3>' +
      '<p class="muted" style="margin:0 0 6px">已接待 ' + g.byStatus["已接待"] + ' · 计划拜访 ' + g.byStatus["计划拜访"] +
        ' · 待确认 ' + g.byStatus["待确认"] + ' · 已改约 ' + g.byStatus["已改约"] + '（按时间 / 展位号排序）</p>' +
      '<ol class="group-visits">' + g.visits.map(function (v) {
        var bx = boothIndex[v.booth_no] || {};
        var ex = exIndex[bx.exhibitor_id] || {};
        return '<li><button type="button" class="group-visit" data-booth="' + escapeHtml(v.booth_no) + '">' +
          '<span class="gv-time">' + escapeHtml(String(v.slot || "").slice(5)) + '</span>' +
          '<span class="gv-main"><strong>' + escapeHtml(v.booth_no) + '</strong> ' + escapeHtml(ex.name || "") + '</span>' +
          '<span class="badge badge-' + statusClass(v.status) + '">' + escapeHtml(v.status) + '</span>' +
          '<span class="gv-note">' + escapeHtml(v.note || "") + (v.local ? ' · 本机新增' : '') + '</span>' +
          '</button></li>';
      }).join("") + '</ol>';
  }

  // ---------- 搜索 ----------
  function renderSearchResults(hits, q) {
    var box = $("search-results");
    if (!hits.length) {
      box.innerHTML = '<div class="search-empty">未找到匹配「' + escapeHtml(q) + '」的展位或企业</div>';
      box.hidden = false;
      return;
    }
    box.innerHTML = hits.map(function (b) {
      var ex = exIndex[b.exhibitor_id] || {};
      return '<button type="button" class="search-hit" data-no="' + escapeHtml(b.no) + '">' +
        '<span class="hit-no">' + escapeHtml(b.no) + '</span>' +
        '<span class="hit-name">' + escapeHtml(ex.name || "") + '</span>' +
        '<span class="hit-meta">' + escapeHtml(ex.country || "") + ' · ' + escapeHtml(ex.industry || "") +
        ' · ' + escapeHtml(b.zone_category) + '</span>' +
        '</button>';
    }).join("");
    box.hidden = false;
  }

  function chooseSearchHit(no) {
    $("search-results").hidden = true;
    $("search-input").value = "";
    if (state.view !== "map") switchView("map");
    selectBooth(no, { focus: true });
  }

  // ---------- 地图指针交互 ----------
  var pointers = new Map();
  var drag = null;
  var pinch = null;
  var suppressClick = false;
  var lastDownNo = null;
  var tooltipNo = null;

  function onPointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    var svg = $("map-svg");
    try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      var downTarget = e.target;
      var downNo = downTarget && downTarget.classList && downTarget.classList.contains("booth")
        ? downTarget.getAttribute("data-no") : null;
      lastDownNo = downNo;
      drag = {
        id: e.pointerId, startX: e.clientX, startY: e.clientY,
        vb0: { x: vb.x, y: vb.y, w: vb.w, h: vb.h }, moved: false, downNo: downNo
      };
      pinch = null;
    } else if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      pinch = {
        d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
        vb0: { x: vb.x, y: vb.y, w: vb.w, h: vb.h },
        c0: svgPointFromClient((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2)
      };
      drag = null;
    }
  }

  function onPointerMove(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2 && pinch) {
      var pts = Array.from(pointers.values());
      var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      var k = pinch.d0 / d;
      var newW = Math.max(MIN_VB_W, Math.min(fitVB.w, pinch.vb0.w * k));
      var kk = newW / pinch.vb0.w;
      vb.w = newW;
      vb.h = pinch.vb0.h * kk;
      vb.x = pinch.c0.x - (pinch.c0.x - pinch.vb0.x) * kk;
      vb.y = pinch.c0.y - (pinch.c0.y - pinch.vb0.y) * kk;
      clampVB();
      applyViewBox();
      return;
    }

    if (drag && drag.id === e.pointerId) {
      var dx = e.clientX - drag.startX;
      var dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
      if (drag.moved) {
        var s = screenScale();
        vb.x = drag.vb0.x - dx / s;
        vb.y = drag.vb0.y - dy / s;
        clampVB();
        applyViewBox();
      }
    }
  }

  // 注意：pointerdown 里对 svg 调用了 setPointerCapture，pointerup / click 的 target 会变成 <svg>，
  // 所以「点中哪个展位」必须在 pointerdown 时记下来，pointerup 时若未拖拽再选中。
  function onPointerEnd(e, canceled) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (drag && drag.id === e.pointerId) {
      var ended = drag;
      if (ended.moved) suppressClick = true;
      else if (!canceled && ended.downNo) selectBooth(ended.downNo, { focus: false });
      drag = null;
    }
    if (pointers.size === 1) {
      var rest = Array.from(pointers.entries())[0];
      drag = {
        id: rest[0], startX: rest[1].x, startY: rest[1].y,
        vb0: { x: vb.x, y: vb.y, w: vb.w, h: vb.h }, moved: true
      };
    }
  }

  function onWheel(e) {
    e.preventDefault();
    var pt = svgPointFromClient(e.clientX, e.clientY);
    zoomTo(vb.w * Math.exp(e.deltaY * 0.0015), pt);
  }

  function onSvgClick(e) {
    if (suppressClick) { suppressClick = false; return; }
    var t = e.target;
    if (t && t.classList && t.classList.contains("booth")) {
      selectBooth(t.getAttribute("data-no"), { focus: false });
    }
  }

  function onSvgDblClick(e) {
    var t = e.target;
    var no = t && t.classList && t.classList.contains("booth") ? t.getAttribute("data-no") : lastDownNo;
    if (no) {
      var b = boothIndex[no];
      if (b) { focusBooth(b, 420); return; }
    }
    zoomTo(vb.w / 1.8, svgPointFromClient(e.clientX, e.clientY));
  }

  function hideTooltip() {
    var tip = $("map-tooltip");
    if (tip && !tip.hidden) tip.hidden = true;
    tooltipNo = null;
  }

  function onSvgMouseMove(e) {
    if (drag && drag.moved) { hideTooltip(); return; }
    var t = e.target;
    var no = t && t.getAttribute ? t.getAttribute("data-no") : null;
    if (!no) { hideTooltip(); return; }
    var tip = $("map-tooltip");
    if (tooltipNo !== no) {
      tooltipNo = no;
      var b = boothIndex[no];
      var ex = exIndex[b.exhibitor_id] || {};
      var rec = buildIndex[no] || {};
      tip.innerHTML = "<strong>" + escapeHtml(no) + "</strong><br>" + escapeHtml(ex.name || "") +
        "<br>" + escapeHtml(ex.country || "") + " · " + escapeHtml(ex.industry || "") + " · " +
        escapeHtml(b.zone_category) + "<br>搭建：" + escapeHtml(rec.build_status || "—");
    }
    var frame = $("map-svg").parentElement.getBoundingClientRect();
    tip.hidden = false;
    var left = e.clientX - frame.left + 14;
    if (left > frame.width - 250) left = Math.max(4, e.clientX - frame.left - 250);
    tip.style.left = left + "px";
    tip.style.top = Math.min(e.clientY - frame.top + 14, frame.height - 90) + "px";
  }

  // ---------- 深链 ----------
  function applyDeepLink() {
    var dl = Core.parseDeepLink(window.location.search);
    if (dl.view && dl.view !== "map") switchView(dl.view);
    if (dl.booth) {
      var b = Core.findBooth(DATA.booths, dl.booth);
      if (b) {
        if (state.view !== "map") switchView("map");
        selectBooth(b.no, { focus: true });
      } else {
        toast("未找到展位：" + dl.booth);
      }
    }
  }

  // ---------- 异常 Dialog（更新 / 新增，shadcn Dialog 风格） ----------
  var dialogMode = null;
  var dialogIssueId = null;
  var dialogLastFocus = null;

  function toLocalInputValue(v) {
    return v ? String(v).replace(" ", "T").slice(0, 16) : "";
  }

  function selectField(id, label, options, current) {
    return '<label class="field" for="' + id + '"><span class="field-label">' + escapeHtml(label) + '</span>' +
      '<select id="' + id + '">' + options.map(function (v) {
        return '<option' + (v === current ? " selected" : "") + '>' + escapeHtml(v) + '</option>';
      }).join("") + '</select></label>';
  }

  function inputField(id, label, value, opts) {
    opts = opts || {};
    return '<label class="field' + (opts.span2 ? " span-2" : "") + '" for="' + id + '">' +
      '<span class="field-label">' + escapeHtml(label) + (opts.required ? ' <span class="req">*</span>' : '') + '</span>' +
      '<input id="' + id + '" type="' + (opts.type || "text") + '" value="' + escapeHtml(value || "") + '"' +
      (opts.maxlength ? ' maxlength="' + opts.maxlength + '"' : '') +
      (opts.required ? ' required' : '') +
      (opts.placeholder ? ' placeholder="' + escapeHtml(opts.placeholder) + '"' : '') +
      ' autocomplete="off"></label>';
  }

  function textareaField(id, label, value, opts) {
    opts = opts || {};
    return '<label class="field' + (opts.span2 ? " span-2" : "") + '" for="' + id + '">' +
      '<span class="field-label">' + escapeHtml(label) + '</span>' +
      '<textarea id="' + id + '" rows="' + (opts.rows || 2) + '"' +
      (opts.maxlength ? ' maxlength="' + opts.maxlength + '"' : '') +
      '>' + escapeHtml(value || "") + '</textarea></label>';
  }

  function updateBoothHits(q) {
    var hitsEl = $("if-booth-hits");
    if (!hitsEl) return;
    q = (q || "").trim();
    if (!q) { hitsEl.hidden = true; hitsEl.innerHTML = ""; return; }
    var hits = Core.searchBooths(DATA.booths, exIndex, q, 8);
    hitsEl.innerHTML = hits.length ? hits.map(function (b) {
      var ex = exIndex[b.exhibitor_id] || {};
      return '<button type="button" class="booth-hit" data-no="' + escapeHtml(b.no) + '">' +
        '<strong>' + escapeHtml(b.no) + '</strong> ' + escapeHtml(ex.name || "") +
        '<span class="muted"> · ' + escapeHtml(ex.country || "") + ' · ' + escapeHtml(ex.industry || "") + '</span></button>';
    }).join("") : '<div class="search-empty">未找到匹配展位</div>';
    hitsEl.hidden = false;
  }

  function bindIssueDialogEvents(mode, issue) {
    var form = $("issue-form");
    if (!form) return;
    var cancel = $("btn-issue-cancel");
    if (cancel) cancel.addEventListener("click", closeIssueDialog);
    var resetBtn = $("btn-issue-reset");
    if (resetBtn) resetBtn.addEventListener("click", function () {
      issueRepo.reset(issue.id);
      refreshAfterIssueChange(issue.booth_no);
      closeIssueDialog();
      toast("已恢复初始：" + issue.booth_no);
    });
    var delBtn = $("btn-issue-delete");
    if (delBtn) delBtn.addEventListener("click", function () {
      if (issueRepo.remove(issue.id)) {
        state.issueStatus = "全部";
        refreshAfterIssueChange(issue.booth_no);
        closeIssueDialog();
        toast("已删除本机新增异常：" + issue.booth_no);
      } else {
        toast("种子异常不可删除，可恢复初始");
      }
    });

    if (mode === "create") {
      var boothInput = $("if-booth");
      var boothHits = $("if-booth-hits");
      var boothMeta = $("if-booth-meta");
      var catSel = $("if-category");
      var sevSel = $("if-severity");
      function showBoothMeta(no) {
        var b = boothIndex[no];
        if (!b || !boothMeta) { if (boothMeta) boothMeta.textContent = ""; return; }
        var ex = exIndex[b.exhibitor_id] || {};
        boothMeta.textContent = b.hall + " 馆 · " + b.zone + " 区 · " + b.zone_category + " · " + (ex.name || "");
      }
      if (boothInput) {
        boothInput.addEventListener("input", function () {
          if (boothMeta) boothMeta.textContent = "";
          updateBoothHits(this.value);
        });
        boothInput.addEventListener("focus", function () {
          if (this.value && $("if-booth-hits").hidden) updateBoothHits(this.value);
        });
      }
      if (boothHits) {
        boothHits.addEventListener("click", function (e) {
          var btn = e.target.closest ? e.target.closest(".booth-hit") : null;
          if (!btn) return;
          var no = btn.getAttribute("data-no");
          if (boothInput) boothInput.value = no;
          showBoothMeta(no);
          boothHits.hidden = true;
        });
      }
      if (catSel && sevSel) {
        catSel.addEventListener("change", function () {
          var defaultSev = (Store.DEFAULT_SEVERITY || {})[catSel.value];
          if (defaultSev) sevSel.value = defaultSev;
        });
      }
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var title = ($("if-title").value || "").trim();
      if (!title) { toast("请填写异常标题"); $("if-title").focus(); return; }
      var payload = {
        title: title,
        description: ($("if-description").value || "").trim(),
        category: $("if-category").value,
        severity: $("if-severity").value,
        owner: $("if-owner").value,
        due_at: normalizeDateTime($("if-due").value)
      };
      if (mode === "update") {
        payload.status = $("if-status").value;
        payload.resolution = ($("if-resolution").value || "").trim();
        var updated;
        try { updated = issueRepo.update(issue.id, payload); } catch (err) { toast(err.message || "保存失败"); return; }
        if (!updated) { toast("未找到异常记录"); return; }
        refreshAfterIssueChange(issue.booth_no);
        closeIssueDialog();
        toast("已更新 " + issue.booth_no + " · " + updated.status);
      } else {
        var booth = Core.findBooth(DATA.booths, $("if-booth").value);
        if (!booth) { toast("请选择有效的展位号"); $("if-booth").focus(); return; }
        var rec;
        try {
          rec = issueRepo.create({
            booth_no: booth.no,
            hall: booth.hall,
            zone: booth.zone,
            zone_category: booth.zone_category,
            title: payload.title,
            description: payload.description,
            category: payload.category,
            severity: payload.severity,
            owner: payload.owner,
            due_at: payload.due_at
          });
        } catch (err) { toast(err.message || "新增失败"); return; }
        state.issueStatus = "全部";
        refreshAfterIssueChange(booth.no);
        closeIssueDialog();
        toast("已新增异常 " + rec.booth_no + " · " + rec.status);
      }
    });
  }

  function openIssueDialog(mode, id) {
    var root = $("issue-dialog-root");
    var content = $("issue-dialog-content");
    if (!root || !content) return;
    var issue = null;
    if (mode === "update") {
      issue = issueRepo.get(id);
      if (!issue) { toast("未找到异常记录"); return; }
    }
    dialogMode = mode;
    dialogIssueId = issue ? issue.id : null;
    dialogLastFocus = document.activeElement;
    var title = mode === "update" ? "更新异常" : "新增异常";
    var sub = "";
    var formHtml = "";
    var historyBlock = "";
    var footLeft = "";

    if (mode === "update") {
      var b = boothIndex[issue.booth_no] || {};
      var ex = exIndex[b.exhibitor_id] || {};
      sub = '<div class="dialog-sub"><span class="mono">' + escapeHtml(issue.booth_no) + '</span> · ' +
        escapeHtml(ex.name || "") + ' · ' + issueBadges(issue) + issueLocalTags(issue) + '</div>';
      formHtml = '<form id="issue-form" class="issue-form" novalidate>' +
        '<div class="form-grid">' +
          selectField("if-status", "状态", Core.ISSUE_STATUSES || Store.ISSUE_STATUSES, issue.status) +
          selectField("if-severity", "严重程度", Store.ISSUE_SEVERITIES, issue.severity) +
          selectField("if-category", "异常分类", Store.ISSUE_CATEGORIES, issue.category) +
          selectField("if-owner", "责任人", Store.ISSUE_OWNERS, issue.owner) +
          inputField("if-title", "标题", issue.title, { required: true, maxlength: 60, span2: true, placeholder: "异常标题（≤60 字）" }) +
          textareaField("if-description", "描述", issue.description, { maxlength: 300, span2: true, rows: 3 }) +
          inputField("if-due", "计划完成时间", toLocalInputValue(issue.due_at), { type: "datetime-local" }) +
          textareaField("if-resolution", "处理说明", issue.resolution, { maxlength: 300, span2: true, rows: 2 }) +
        '</div>' +
        '</form>';
      var hist = historyItemsHtml(issue.history);
      if (hist) {
        historyBlock = '<div class="dialog-history"><h4>更新记录 <span class="muted">' +
          (issue.history ? issue.history.length : 0) + ' 条</span></h4><ul class="history-list">' + hist + '</ul></div>';
      }
      if (issueRepo.isLocal(issue.id)) {
        footLeft = '<button type="button" class="btn btn-danger" id="btn-issue-delete">删除</button>';
      } else if (issueRepo.isOverridden(issue.id)) {
        footLeft = '<button type="button" class="btn btn-ghost" id="btn-issue-reset">恢复初始</button>';
      }
    } else {
      sub = '<div class="dialog-sub">本机新增 · 保存后写入当前浏览器 localStorage（可删除）</div>';
      formHtml = '<form id="issue-form" class="issue-form" novalidate>' +
        '<div class="form-grid">' +
          '<div class="field span-2 if-booth-field">' +
            '<label for="if-booth"><span class="field-label">展位号 <span class="req">*</span></span></label>' +
            '<input id="if-booth" type="text" placeholder="输入展位号或企业名称搜索，如 2.1A1-112" autocomplete="off">' +
            '<div id="if-booth-hits" class="booth-hits" hidden></div>' +
            '<div id="if-booth-meta" class="field-hint"></div>' +
          '</div>' +
          selectField("if-category", "异常分类", Store.ISSUE_CATEGORIES, "其他") +
          selectField("if-severity", "严重程度", Store.ISSUE_SEVERITIES, "低") +
          selectField("if-owner", "责任人", Store.ISSUE_OWNERS, "搭建管理组") +
          inputField("if-title", "标题", "", { required: true, maxlength: 60, span2: true, placeholder: "异常标题（≤60 字）" }) +
          textareaField("if-description", "描述", "", { maxlength: 300, span2: true, rows: 3 }) +
          inputField("if-due", "计划完成时间", "", { type: "datetime-local" }) +
        '</div>' +
        '</form>';
    }

    content.innerHTML = '<div class="dialog-head">' +
      '<div><h3 id="issue-dialog-title">' + title + '</h3>' + sub + '</div>' +
      '<button type="button" class="icon-btn" data-issue-dialog-close aria-label="关闭">×</button>' +
      '</div>' + formHtml + historyBlock +
      '<div class="dialog-foot">' + footLeft + '<span class="dialog-foot-spacer"></span>' +
        '<button type="button" class="btn" id="btn-issue-cancel">取消</button>' +
        '<button type="submit" form="issue-form" class="btn btn-primary" id="btn-issue-save">' +
          (mode === "update" ? "保存更新" : "保存新增") + '</button>' +
      '</div>';
    root.hidden = false;
    document.body.classList.add("dialog-open");
    bindIssueDialogEvents(mode, issue);
    var first = content.querySelector("input, select, textarea");
    if (first) { try { first.focus(); } catch (e) { /* ignore */ } }
  }

  function closeIssueDialog() {
    var root = $("issue-dialog-root");
    var content = $("issue-dialog-content");
    if (!root || root.hidden) return;
    root.hidden = true;
    if (content) content.innerHTML = "";
    document.body.classList.remove("dialog-open");
    dialogMode = null;
    dialogIssueId = null;
    if (dialogLastFocus && document.contains(dialogLastFocus)) {
      try { dialogLastFocus.focus(); } catch (e) { /* ignore */ }
    }
    dialogLastFocus = null;
  }

  function refreshAfterIssueChange() {
    reloadIssues();
    if (state.view === "board") renderBoard();
    if (state.selected) renderDetail();
  }

  // ---------- 事件绑定 ----------
  function bindEvents() {
    Array.prototype.forEach.call(document.querySelectorAll(".view-tab"), function (btn) {
      btn.addEventListener("click", function () { switchView(btn.getAttribute("data-view")); });
    });

    $("hall-tabs").addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".hall-tab") : null;
      if (!btn) return;
      setHall(btn.getAttribute("data-hall"));
    });

    $("color-mode").addEventListener("change", function () {
      state.colorMode = this.value;
      applyBoothStyles();
      renderLegend();
    });

    $("zoom-in").addEventListener("click", function () {
      zoomTo(vb.w / 1.4, { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 });
    });
    $("zoom-out").addEventListener("click", function () {
      zoomTo(vb.w * 1.4, { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 });
    });
    $("zoom-reset").addEventListener("click", function () {
      vb = { x: fitVB.x, y: fitVB.y, w: fitVB.w, h: fitVB.h };
      applyViewBox();
    });

    $("filters").addEventListener("click", function (e) {
      var chip = e.target.closest ? e.target.closest(".chip") : null;
      if (!chip) return;
      var dim = chip.getAttribute("data-dim");
      var value = chip.getAttribute("data-value");
      var set = state.filters[dim];
      if (!set) return;
      if (set.has(value)) set.delete(value); else set.add(value);
      updateFilters();
    });

    $("filter-reset").addEventListener("click", function () {
      state.filters.country.clear();
      state.filters.industry.clear();
      state.filters.zoneCategory.clear();
      updateFilters();
    });
    var openFiltersBtn = $("open-filters");
    if (openFiltersBtn) openFiltersBtn.addEventListener("click", function () { setFiltersOpen(true); });
    var closeFiltersBtn = $("filter-close");
    if (closeFiltersBtn) closeFiltersBtn.addEventListener("click", closeFilters);
    var doneFiltersBtn = $("filter-done");
    if (doneFiltersBtn) doneFiltersBtn.addEventListener("click", closeFilters);
    var filterBackdrop = $("filter-backdrop");
    if (filterBackdrop) filterBackdrop.addEventListener("click", closeFilters);

    $("search-input").addEventListener("input", function () {
      var q = this.value.trim();
      if (!q) { $("search-results").hidden = true; $("search-results").innerHTML = ""; return; }
      renderSearchResults(Core.searchBooths(DATA.booths, exIndex, q, 12), q);
    });
    $("search-input").addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        var first = $("search-results").querySelector(".search-hit");
        if (first) { e.preventDefault(); chooseSearchHit(first.getAttribute("data-no")); }
      } else if (e.key === "Escape") {
        $("search-results").hidden = true;
        this.blur();
      }
    });
    $("search-results").addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".search-hit") : null;
      if (btn) chooseSearchHit(btn.getAttribute("data-no"));
    });
    document.addEventListener("click", function (e) {
      var box = $("search-box");
      if (box && !box.contains(e.target)) $("search-results").hidden = true;
    });

    $("board-hall-filter").addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button[data-hall]") : null;
      if (!btn) return;
      state.boardHall = btn.getAttribute("data-hall");
      renderBoard();
    });
    $("board-hall-table").addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".board-hall-btn") : null;
      if (!btn) return;
      state.boardHall = btn.getAttribute("data-hall");
      renderBoard();
    });
    $("issue-status-filter").addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button[data-issue-status]") : null;
      if (!btn) return;
      state.issueStatus = btn.getAttribute("data-issue-status");
      renderBoard();
    });
    $("btn-add-issue").addEventListener("click", function () {
      openIssueDialog("create");
    });
    $("board-anomalies").addEventListener("click", function (e) {
      var updateBtn = e.target.closest ? e.target.closest('[data-action="update"]') : null;
      if (updateBtn) {
        var item = updateBtn.closest(".anomaly-item");
        if (item) openIssueDialog("update", item.getAttribute("data-id"));
        return;
      }
      var viewBtn = e.target.closest ? e.target.closest('[data-action="view"]') : null;
      if (viewBtn) {
        var item2 = viewBtn.closest(".anomaly-item");
        if (item2) goToBooth(item2.getAttribute("data-no"));
        return;
      }
      var row = e.target.closest ? e.target.closest(".anomaly-item") : null;
      if (row) goToBooth(row.getAttribute("data-no"));
    });

    $("group-status-filter").addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button[data-status]") : null;
      if (!btn) return;
      state.groupStatus = btn.getAttribute("data-status");
      state.selectedGroup = null;
      renderGroups();
    });
    $("group-list").addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".group-item") : null;
      if (!btn) return;
      state.selectedGroup = btn.getAttribute("data-group");
      renderGroups();
    });
    $("group-detail").addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".group-visit") : null;
      if (!btn) return;
      goToBooth(btn.getAttribute("data-booth"));
    });
    $("clear-local").addEventListener("click", function () {
      visitRepo.local().forEach(function (v) { visitRepo.remove(v.visit_id); });
      reloadVisits();
      state.selectedGroup = null;
      renderGroups();
      toast("已清空本机登记的拜访记录");
    });

    var dialogRoot = $("issue-dialog-root");
    if (dialogRoot) {
      dialogRoot.addEventListener("click", function (e) {
        if (e.target.closest && e.target.closest("[data-issue-dialog-close]")) closeIssueDialog();
      });
    }
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (dialogRoot && !dialogRoot.hidden) { e.preventDefault(); closeIssueDialog(); return; }
      if (document.body.classList.contains("filters-open")) { e.preventDefault(); closeFilters(); }
    });

    var svg = $("map-svg");
    svg.addEventListener("wheel", onWheel, { passive: false });
    svg.addEventListener("pointerdown", onPointerDown);
    svg.addEventListener("pointermove", onPointerMove);
    svg.addEventListener("pointerup", onPointerEnd);
    svg.addEventListener("pointercancel", function (e) { onPointerEnd(e, true); });
    svg.addEventListener("click", onSvgClick);
    svg.addEventListener("dblclick", onSvgDblClick);
    svg.addEventListener("mousemove", onSvgMouseMove);
    svg.addEventListener("mouseleave", hideTooltip);

    window.addEventListener("resize", function () {
      updateLabelVisibility();
      if (!isNarrow()) closeFilters();
    });
  }

  // ---------- 初始化 ----------
  function init() {
    var meta = DATA.meta || {};
    $("brand-sub").textContent = meta.title || "大型展会展位图可视化互动应用";
    $("sim-banner").textContent = "模拟数据 · 非真实展商信息 ｜ " + (meta.dates || "") + " ｜ " +
      DATA.halls.length + " 馆 · " + (meta.counts ? meta.counts.booths : DATA.booths.length) + " 个展位 · " +
      (meta.counts ? meta.counts.exhibitors : DATA.exhibitors.length) + " 家展商 · " +
      (meta.counts ? meta.counts.groups : "") + " 个团组";

    reloadIssues();
    reloadVisits();

    buildMap();
    renderFilters();
    updateFilters();
    setHall(state.hall);
    renderLegend();
    bindEvents();
    applyDeepLink();

    window.__BOOTH_APP__ = {
      state: state,
      selectBooth: selectBooth,
      switchView: switchView,
      setHall: setHall,
      issueRepo: issueRepo,
      visitRepo: visitRepo,
      openIssueDialog: openIssueDialog,
      closeIssueDialog: closeIssueDialog,
      renderBoard: renderBoard
    };
    window.__BOOTH_BOOTH_COUNT = boothRects.length;
    window.__BOOTH_APP_READY_MS = Math.round(
      ((window.performance && performance.now) ? performance.now() : Date.now()) - t0
    );
  }

  init();
})();
