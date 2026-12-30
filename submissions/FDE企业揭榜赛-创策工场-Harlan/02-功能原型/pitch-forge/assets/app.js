/*!
 * 创策工场 · 活动营销 AI 提案流水线 —— 前端交互控制器（assets/app.js）
 * 纯原生 JavaScript，零外部依赖；UMD 兼容挂载 window.PF.app 与 window.__PF_TEST__
 * 契约版本：v1.0.0（冻结《接口与 DOM 契约》§6 / §6.8 / §7）
 */
(function (global) {
  'use strict';

  var PF = global.PF = global.PF || {};
  var APP_VERSION = '1.0.0';
  var LS_KEY = 'pf_proposal_studio_v1';
  var GATE_ORDER = ['brief', 'copy', 'visual', 'ppt', 'delivery'];
  var GATE_LABELS = { brief: '需求确认', copy: '文案创作', visual: '视觉创意', ppt: 'PPT 制作', delivery: '交付签发' };
  var GATE_STATUS_LABELS = { draft: '草稿', active: '进行中', pending_review: '待审核', approved: '已通过', rejected: '已退回' };
  var ROLE_LABELS = { account: '客户负责人', planner: '策划师', designer: '设计师' };
  var VIEWS = ['overview', 'copy', 'visual', 'ppt', 'delivery'];
  var SCENE_LABELS = { kv: '主视觉', stage: '舞台舞美', market: '市集品牌', zone: '互动分区', vip: 'VIP 接待', material: '物料延展' };
  var TIER_LABELS = { lean: '精简配置', standard: '标准配置', flagship: '旗舰配置' };
  var CUSTOM_HEADING = '人工修订补充说明';
  var FIELD_LABELS = {
    name: '名称', title: '标题', headcount: '编制人数', responsibilities: '核心职责', phases: '参与阶段',
    risk: '风险描述', level: '风险等级', trigger: '触发条件', prevention: '预防措施', emergency: '应急措施', owner: '负责人',
    item: '事项', authority: '主管 / 审批部门', leadTimeDays: '提前期（天）', category: '类别', scope: '服务范围',
    selectionCriteria: '遴选标准', goal: '目标', participation: '参与方式', queue: '排队与限流', staffing: '人员配置',
    equipment: '设备与物料', mediaOutput: '内容产出', brandIntegration: '品牌融入', role: '角色', count: '人数',
    basis: '测算依据', note: '说明', tier: '档位', totalWan: '合计（万元）', priority: '优先级', unitBasis: '单价依据',
    amountWan: '金额（万元）', pct: '占比（%）', levelName: '层级', priceWan: '价格（万元）', quota: '名额',
    rights: '权益', boothSize: '展位面积', naming: '冠名权益', exposure: '曝光资源', channel: '渠道', contentFormat: '内容形式',
    frequency: '频次', kpi: 'KPI', metric: '指标', target: '目标值', assumption: '测算假设', period: '周期', theme: '主题',
    actions: '动作', channels: '渠道', kpis: '衡量指标', startDate: '开始日期', endDate: '结束日期', milestones: '里程碑',
    city: '城市', venue: '场馆', capacity: '容纳人数', clearHeight: '净高', floorLoad: '地面荷载', transport: '交通条件',
    hotel: '酒店配套', approval: '审批要点', aprilWeather: '天气参考', rentalWan: '场租（万元）', estimateNote: '估算说明',
    spaces: '配套空间', areaSqm: '面积（㎡）', locationNote: '位置说明', recommendation: '推荐结论', weightedScore: '加权得分'
  };

  /* ------------------------------------------------------------------ *
   * 模块级运行时变量
   * ------------------------------------------------------------------ */
  var state = null;
  var revSeq = 0;
  var timerIntervalId = null;
  var budgetCommitTimer = null;
  var budgetTotalTimer = null;
  var pendingBudget = null;
  var lastConsistency = null;
  var statusLineEl = null;
  var __imagesCache = null;
  var hooksMounted = false;

  /* ------------------------------------------------------------------ *
   * 基础工具函数
   * ------------------------------------------------------------------ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function deepClone(x) {
    if (x === undefined) return undefined;
    try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; }
  }
  function pad2(n) { n = Math.floor(Math.abs(Number(n) || 0)); return (n < 10 ? '0' : '') + n; }
  function round1(n) { return Math.round((Number(n) || 0) * 10) / 10; }
  function sumAmounts(items) {
    var ticks = 0;
    if (Array.isArray(items)) {
      for (var i = 0; i < items.length; i++) {
        ticks += Math.round((Number(items[i] && items[i].amountWan) || 0) * 10);
      }
    }
    return ticks / 10;
  }
  function truncate(s, n) {
    s = String(s == null ? '' : s);
    if (!n || s.length <= n) return s;
    return s.slice(0, Math.max(1, n - 1)) + '…';
  }
  function nowMs() {
    try {
      if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
    } catch (e) { /* ignore */ }
    return Date.now();
  }
  function formatMs(ms) {
    ms = Number(ms) || 0;
    return ms.toFixed(1) + ' 毫秒（' + (ms / 1000).toFixed(2) + ' 秒）';
  }
  function fmtHMS(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    return pad2(h) + ':' + pad2(m) + ':' + pad2(s);
  }
  function hhmmss(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
  function fmtDateMs(ms) {
    var d = new Date(ms);
    if (!isFinite(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtCell(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) {
      return v.map(fmtCell).filter(function (s) { return s !== ''; }).join('、');
    }
    if (typeof v === 'object') {
      var out = [];
      Object.keys(v).forEach(function (k) {
        var val = v[k];
        if (val == null || typeof val === 'object') return;
        var str = String(val).trim();
        if (str !== '') out.push(str);
      });
      return out.join(' / ');
    }
    return String(v);
  }
  function sanitizeFilename(s) {
    var out = String(s == null ? '' : s).replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 28);
    return out || '提案';
  }
  function gradeFromScore(score) {
    score = Number(score) || 0;
    if (score >= 90) return 'A';
    if (score >= 80) return 'B';
    if (score >= 70) return 'C';
    if (score >= 60) return 'D';
    return 'E';
  }
  function safeStorage() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      return window.localStorage;
    } catch (e) { return null; }
  }
  function handleErr(err) {
    try { console.error(err); } catch (e) { /* ignore */ }
    toast('操作失败：' + ((err && err.message) || err), 'error');
  }
  function on(id, evt, handler) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener(evt, function (e) {
      try {
        var r = handler(e);
        if (r && typeof r.then === 'function') { r.catch(handleErr); }
      } catch (err) { handleErr(err); }
    });
  }
  function downloadTextFile(content, filename, mime) {
    try {
      var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename; a.style.display = 'none';
      document.body.appendChild(a); a.click();
      setTimeout(function () {
        try { if (a.parentNode) a.parentNode.removeChild(a); URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
      }, 1200);
      return true;
    } catch (e) {
      console.error(e);
      toast('下载失败：' + ((e && e.message) || e), 'error');
      return false;
    }
  }
  function readFileAsText(file) {
    return new Promise(function (resolve, reject) {
      try {
        var fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result == null ? '' : fr.result)); };
        fr.onerror = function () { reject(new Error('文件读取失败')); };
        fr.readAsText(file, 'utf-8');
      } catch (e) { reject(e); }
    });
  }

  /* ------------------------------------------------------------------ *
   * 初始状态与持久化
   * ------------------------------------------------------------------ */
  function createInitialState() {
    return {
      briefText: '',
      brief: null,
      directionId: '',
      role: 'account',
      budgetTier: 'standard',
      proposal: null,
      budgetItems: [],
      slides: [],
      currentSlideIdx: 0,
      activeModule: 'm1',
      selectedVisualId: 'kv-main',
      sceneFilter: 'all',
      activeGateStep: 'copy',
      currentView: 'overview',
      visualPrompts: {},
      gates: {
        brief: { status: 'approved', comment: '' },
        copy: { status: 'pending_review', comment: '' },
        visual: { status: 'draft', comment: '' },
        ppt: { status: 'draft', comment: '' },
        delivery: { status: 'draft', comment: '' }
      },
      revisions: [],
      timers: { running: false, elapsedSec: 0, startedAt: null },
      timings: { brief: 0, copy: 0, visual: 0, ppt: 0 },
      lastPipelineMs: 0
    };
  }

  function applySavedState(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (typeof saved.briefText === 'string' && saved.briefText.trim()) state.briefText = saved.briefText;
    if (typeof saved.directionId === 'string' && saved.directionId) state.directionId = saved.directionId;
    if (saved.role && ROLE_LABELS[saved.role]) state.role = saved.role;
    if (saved.budgetTier && TIER_LABELS[saved.budgetTier]) state.budgetTier = saved.budgetTier;
    if (saved.gates && typeof saved.gates === 'object') {
      GATE_ORDER.forEach(function (k) {
        var g = saved.gates[k];
        if (g && typeof g === 'object') {
          state.gates[k] = {
            status: (typeof g.status === 'string' && GATE_STATUS_LABELS[g.status]) ? g.status : state.gates[k].status,
            comment: typeof g.comment === 'string' ? g.comment : ''
          };
        }
      });
    }
    if (Array.isArray(saved.revisions)) state.revisions = saved.revisions.slice(0, 200);
    if (saved.timers && typeof saved.timers.elapsedSec === 'number' && saved.timers.elapsedSec >= 0) {
      state.timers.elapsedSec = saved.timers.elapsedSec;
      state.timers.running = false;
      state.timers.startedAt = null;
    }
    if (saved.timings && typeof saved.timings === 'object') {
      ['brief', 'copy', 'visual', 'ppt'].forEach(function (k) {
        if (typeof saved.timings[k] === 'number' && isFinite(saved.timings[k])) state.timings[k] = saved.timings[k];
      });
    }
    if (saved.activeGateStep && GATE_LABELS[saved.activeGateStep]) state.activeGateStep = saved.activeGateStep;
    if (typeof saved.activeModule === 'string' && saved.activeModule) state.activeModule = saved.activeModule;
    if (typeof saved.selectedVisualId === 'string' && saved.selectedVisualId) state.selectedVisualId = saved.selectedVisualId;
    if (typeof saved.currentSlideIdx === 'number' && saved.currentSlideIdx >= 0) state.currentSlideIdx = Math.floor(saved.currentSlideIdx);
    if (typeof saved.sceneFilter === 'string' && saved.sceneFilter) state.sceneFilter = saved.sceneFilter;
    if (saved.currentView && VIEWS.indexOf(saved.currentView) >= 0) state.currentView = saved.currentView;
    if (saved.visualPrompts && typeof saved.visualPrompts === 'object') state.visualPrompts = deepClone(saved.visualPrompts) || {};
  }

  function saveState() {
    var ls = safeStorage();
    if (!ls || !state) return;
    try {
      var payload = {
        version: APP_VERSION,
        savedAt: new Date().toISOString(),
        briefText: state.briefText,
        directionId: state.directionId,
        role: state.role,
        budgetTier: state.budgetTier,
        budgetTotalWan: state.brief ? state.brief.budgetTotalWan : undefined,
        budgetItems: state.budgetItems,
        slides: state.slides,
        gates: state.gates,
        revisions: (state.revisions || []).slice(0, 160),
        timers: { elapsedSec: Math.floor(state.timers.elapsedSec || 0) },
        timings: state.timings,
        lastPipelineMs: state.lastPipelineMs,
        activeGateStep: state.activeGateStep,
        activeModule: state.activeModule,
        selectedVisualId: state.selectedVisualId,
        currentSlideIdx: state.currentSlideIdx,
        sceneFilter: state.sceneFilter,
        currentView: state.currentView,
        visualPrompts: state.visualPrompts
      };
      ls.setItem(LS_KEY, JSON.stringify(payload));
    } catch (e) { /* localStorage 配额溢出或 file:// 安全限制：静默降级，不阻塞页面 */ }
  }
  function loadSavedState() {
    var ls = safeStorage();
    if (!ls) return null;
    try {
      var raw = ls.getItem(LS_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return (obj && typeof obj === 'object') ? obj : null;
    } catch (e) { return null; }
  }
  function clearSavedState() {
    var ls = safeStorage();
    if (!ls) return;
    try { ls.removeItem(LS_KEY); } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ *
   * Toast 与可见状态行
   * ------------------------------------------------------------------ */
  function toast(msg, type) {
    var text = String(msg == null ? '' : msg);
    try {
      var c = document.getElementById('toast-container');
      if (c) {
        var el = document.createElement('div');
        el.className = 'toast toast-' + (type || 'info');
        el.textContent = text;
        c.appendChild(el);
        setTimeout(function () {
          try { if (el.parentNode) el.parentNode.removeChild(el); } catch (e) { /* ignore */ }
        }, 3000);
      }
      if (!statusLineEl || !statusLineEl.parentNode) {
        var wrap = document.querySelector('.auto-duration-wrap');
        if (wrap) {
          statusLineEl = document.createElement('span');
          statusLineEl.style.cssText = 'margin-left:10px;font-size:11.5px;color:#475569;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;vertical-align:middle';
          wrap.appendChild(statusLineEl);
        }
      }
      if (statusLineEl) {
        statusLineEl.textContent = '最近提示：' + text;
        statusLineEl.title = text;
      }
    } catch (e) { /* toast 永不抛出 */ }
  }

  /* ------------------------------------------------------------------ *
   * 修订日志（revision-log）
   * ------------------------------------------------------------------ */
  function addRevision(type, detail, before, after) {
    if (!state) return null;
    var rev = {
      id: 'rev-' + (++revSeq) + '-' + Date.now(),
      time: hhmmss(new Date()),
      role: state.role,
      roleLabel: ROLE_LABELS[state.role] || state.role,
      type: type || 'edit',
      detail: String(detail == null ? '' : detail),
      before: before == null ? '' : String(before),
      after: after == null ? '' : String(after)
    };
    state.revisions.unshift(rev);
    if (state.revisions.length > 300) state.revisions.length = 300;
    renderRevisions();
    saveState();
    return rev;
  }
  function renderRevisions() {
    var box = document.getElementById('revision-log');
    if (!box) return;
    var list = (state && Array.isArray(state.revisions)) ? state.revisions : [];
    if (!list.length) {
      box.innerHTML = '<div class="revision-item">暂无修订记录，保存模块、门禁审批、方向切换或导入 Brief 后将自动留痕。</div>';
      return;
    }
    box.innerHTML = list.slice(0, 120).map(function (r) {
      var extra = '';
      if (r.before || r.after) {
        extra = '<div style="font-size:11.5px;color:#64748B;margin-top:2px">' +
          (r.before ? '修改前：' + esc(truncate(r.before, 120)) + ' ' : '') +
          (r.after ? '→ 修改后：' + esc(truncate(r.after, 180)) : '') + '</div>';
      }
      return '<div class="revision-item" data-rev-type="' + esc(r.type || '') + '">' +
        '<span class="revision-role">' + esc(r.roleLabel || '') + '</span>' +
        '<span class="revision-time">' + esc(r.time || '') + '</span>' +
        '<div class="revision-detail">' + esc(r.detail || '') + '</div>' + extra + '</div>';
    }).join('');
  }

  /* ------------------------------------------------------------------ *
   * 人机协同计时器
   * ------------------------------------------------------------------ */
  function currentElapsedSec() {
    if (!state || !state.timers) return 0;
    var t = state.timers;
    if (t.running && t.startedAt) {
      return Math.max(0, (Number(t.elapsedSec) || 0) + (Date.now() - t.startedAt) / 1000);
    }
    return Math.max(0, Number(t.elapsedSec) || 0);
  }
  function updateTimerButtonLabel() {
    var btn = document.getElementById('btn-timer-toggle');
    if (!btn) return;
    btn.textContent = (state && state.timers && state.timers.running) ? '暂停计时' : '开始计时';
  }
  function updateTimingHuman() {
    var el = document.querySelector('#timing-report .timing-human-value');
    if (el) el.textContent = fmtHMS(currentElapsedSec());
  }
  function updateTimerDisplay() {
    var el = document.getElementById('timer-display');
    if (el) el.textContent = fmtHMS(currentElapsedSec());
    updateTimingHuman();
  }
  function startTimerInterval() {
    if (timerIntervalId) return;
    timerIntervalId = setInterval(function () {
      try { updateTimerDisplay(); } catch (e) { /* ignore */ }
    }, 250);
  }
  function stopTimerInterval() {
    if (timerIntervalId) {
      clearInterval(timerIntervalId);
      timerIntervalId = null;
    }
  }
  function toggleTimer() {
    if (!state) return;
    var t = state.timers;
    if (t.running) {
      t.elapsedSec = Math.max(0, currentElapsedSec());
      t.running = false;
      t.startedAt = null;
      stopTimerInterval();
      updateTimerButtonLabel();
      updateTimerDisplay();
      toast('已暂停人机协同计时', 'info');
      saveState();
    } else {
      t.startedAt = Date.now();
      t.running = true;
      startTimerInterval();
      updateTimerButtonLabel();
      updateTimerDisplay();
      toast('已开始人机协同计时', 'info');
    }
  }
  function resetTimer() {
    if (!state) return;
    state.timers.elapsedSec = 0;
    state.timers.running = false;
    state.timers.startedAt = null;
    stopTimerInterval();
    updateTimerButtonLabel();
    updateTimerDisplay();
    toast('协同计时已归零', 'info');
    saveState();
  }

  /* ------------------------------------------------------------------ *
   * 视图切换
   * ------------------------------------------------------------------ */
  function switchView(viewName) {
    var v = VIEWS.indexOf(viewName) >= 0 ? viewName : 'overview';
    if (state) state.currentView = v;
    VIEWS.forEach(function (name) {
      var el = document.getElementById('view-' + name);
      if (!el) return;
      if (name === v) {
        el.removeAttribute('hidden');
        el.style.display = 'block';
      } else {
        el.setAttribute('hidden', '');
        el.style.display = 'none';
      }
    });
    var navBtns = document.querySelectorAll('#main-nav [data-view], [data-view].nav-item');
    for (var i = 0; i < navBtns.length; i++) {
      var b = navBtns[i];
      if (b.id && b.id.indexOf('btn-goto-') === 0) continue;
      b.classList.toggle('is-active', b.getAttribute('data-view') === v);
    }
    if (state) saveState();
    return v;
  }

  /* ------------------------------------------------------------------ *
   * 角色切换
   * ------------------------------------------------------------------ */
  function setRole(role) {
    if (!state || !ROLE_LABELS[role] || state.role === role) { renderRole(); return; }
    var before = ROLE_LABELS[state.role] || state.role;
    state.role = role;
    renderRole();
    renderGate();
    addRevision('role', '切换协作角色：' + before + ' → ' + ROLE_LABELS[role], before, ROLE_LABELS[role]);
    toast('当前角色：' + ROLE_LABELS[role], 'info');
    saveState();
  }
  function renderRole() {
    if (!state) return;
    var btns = document.querySelectorAll('#role-switcher [data-role], [data-role]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-active', btns[i].getAttribute('data-role') === state.role);
    }
    var badge = document.getElementById('role-badge');
    if (badge) badge.textContent = ROLE_LABELS[state.role] || state.role;
  }

  /* ------------------------------------------------------------------ *
   * 门禁状态机（契约 §6.8）
   * ------------------------------------------------------------------ */
  function gateCanApprove(step) {
    var role = state && state.role;
    if (step === 'visual') return role === 'designer' || role === 'account';
    return role === 'account';
  }
  function renderGate() {
    if (!state) return;
    var gates = state.gates;
    // 流水线 5 步状态
    GATE_ORDER.forEach(function (step) {
      var g = gates[step] || { status: 'draft', comment: '' };
      var el = document.querySelector('#pipeline-steps [data-step="' + step + '"]');
      if (el) {
        el.setAttribute('data-status', g.status);
        var stEl = el.querySelector('.pipeline-step-status-text');
        if (stEl) stEl.textContent = GATE_STATUS_LABELS[g.status] || g.status;
      }
    });
    // 环节 chip
    var chips = document.querySelectorAll('#gate-bar [data-gate-step]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('is-active', chips[i].getAttribute('data-gate-step') === state.activeGateStep);
    }
    // 状态文本
    var step = state.activeGateStep;
    var g = gates[step] || { status: 'draft', comment: '' };
    var can = gateCanApprove(step);
    var textEl = document.querySelector('#gate-status .gate-status-text') || document.getElementById('gate-status');
    if (textEl) {
      var txt = '当前环节：' + GATE_LABELS[step] + ' · ' + (GATE_STATUS_LABELS[g.status] || g.status);
      if (!can) txt += '（需客户负责人审核）';
      if (g.comment) txt += ' · 批注：' + g.comment;
      textEl.textContent = txt;
    }
    var statusBox = document.getElementById('gate-status');
    if (statusBox) {
      statusBox.setAttribute('data-step', step);
      statusBox.setAttribute('data-status', g.status);
    }
    // 审批按钮权限
    var approveBtn = document.getElementById('btn-gate-approve');
    if (approveBtn) {
      if (can) {
        approveBtn.removeAttribute('disabled');
        approveBtn.setAttribute('aria-disabled', 'false');
        approveBtn.title = '审核通过当前环节并流转下一环节';
      } else {
        approveBtn.setAttribute('disabled', 'disabled');
        approveBtn.setAttribute('aria-disabled', 'true');
        approveBtn.title = '需客户负责人审核';
      }
    }
  }
  function setActiveGateStep(step) {
    if (!state || GATE_LABELS[step] === undefined) return;
    state.activeGateStep = step;
    renderGate();
    saveState();
  }
  function gateSubmit() {
    if (!state) return;
    var step = state.activeGateStep;
    var before = state.gates[step].status;
    state.gates[step].status = 'pending_review';
    renderGate();
    addRevision('gate', '提交【' + GATE_LABELS[step] + '】环节审核：' + (GATE_STATUS_LABELS[before] || before) + ' → 待审核', GATE_STATUS_LABELS[before], '待审核');
    toast('已提交【' + GATE_LABELS[step] + '】环节审核', 'success');
  }
  function gateApprove() {
    if (!state) return;
    var step = state.activeGateStep;
    if (!gateCanApprove(step)) {
      renderGate();
      toast('需客户负责人审核：当前角色「' + (ROLE_LABELS[state.role] || state.role) + '」无权批准【' + GATE_LABELS[step] + '】环节', 'warning');
      return;
    }
    var before = state.gates[step].status;
    state.gates[step].status = 'approved';
    addRevision('gate', '审核通过【' + GATE_LABELS[step] + '】环节：' + (GATE_STATUS_LABELS[before] || before) + ' → 已通过', GATE_STATUS_LABELS[before], '已通过');
    // 自动流转下一个尚未 approved 的环节
    var nextStep = null;
    for (var i = 0; i < GATE_ORDER.length; i++) {
      var s = GATE_ORDER[i];
      if (s === step) continue;
      if (state.gates[s] && state.gates[s].status !== 'approved') { nextStep = s; break; }
    }
    if (nextStep) {
      state.activeGateStep = nextStep;
      state.gates[nextStep].status = 'pending_review';
      addRevision('gate', '门禁流转：下一环节【' + GATE_LABELS[nextStep] + '】置为待审核', '', '待审核');
    }
    renderGate();
    toast('【' + GATE_LABELS[step] + '】已通过' + (nextStep ? '，流转至【' + GATE_LABELS[nextStep] + '】' : '，全部环节已通过'), 'success');
  }
  function gateReject() {
    if (!state) return;
    var step = state.activeGateStep;
    var commentEl = document.getElementById('input-reject-comment');
    var comment = commentEl ? String(commentEl.value || '').trim() : '';
    var before = state.gates[step].status;
    state.gates[step].status = 'rejected';
    state.gates[step].comment = comment;
    renderGate();
    addRevision('gate', '退回修改【' + GATE_LABELS[step] + '】：' + (comment || '（未填写批注）'), GATE_STATUS_LABELS[before] || before, '已退回');
    toast('【' + GATE_LABELS[step] + '】已退回修改' + (comment ? '：' + comment : ''), 'warning');
  }

  /* ------------------------------------------------------------------ *
   * 计时与提效核验报告
   * ------------------------------------------------------------------ */
  function renderStageTimings() {
    var t = (state && state.timings) || { brief: 0, copy: 0, visual: 0, ppt: 0 };
    var names = { brief: 'Brief 解析', copy: '文案生成', visual: '视觉组装', ppt: 'PPT 组装' };
    ['brief', 'copy', 'visual', 'ppt'].forEach(function (k) {
      var item = document.querySelector('#stage-timing-list .stage-timing-item[data-stage="' + k + '"]');
      if (!item) return;
      var ms = Number(t[k]) || 0;
      var msEl = item.querySelector('.stage-ms');
      if (msEl) msEl.textContent = ms.toFixed(1) + ' ms';
      var nameEl = item.querySelector('.stage-name');
      if (nameEl) nameEl.textContent = names[k];
      item.setAttribute('data-ms', ms.toFixed(1));
    });
    var autoEl = document.getElementById('auto-duration-display');
    if (autoEl) {
      autoEl.textContent = state && state.lastPipelineMs > 0 ? formatMs(state.lastPipelineMs) : '未运行';
    }
  }
  function renderTimingReport() {
    var box = document.getElementById('timing-report');
    if (!box) return;
    var ms = Number(state && state.lastPipelineMs) || 0;
    var t = (state && state.timings) || { brief: 0, copy: 0, visual: 0, ppt: 0 };
    var human = fmtHMS(currentElapsedSec());
    var autoText = ms > 0 ? (ms.toFixed(1) + ' 毫秒（' + (ms / 1000).toFixed(2) + ' 秒）') : '未运行（待点击一键运行）';
    var stageRows = [
      ['Brief 解析', t.brief],
      ['文案生成（9 大模块 + 结构/rundown/预算）', t.copy],
      ['视觉与色板组装', t.visual],
      ['PPT 大纲组装（原生可编辑）', t.ppt]
    ].map(function (row) {
      return '<tr><td>' + esc(row[0]) + '</td><td style="text-align:right;font-variant-numeric:tabular-nums">' + (Number(row[1]) || 0).toFixed(1) + ' ms</td></tr>';
    }).join('');
    box.innerHTML =
      '<div class="timing-metric-grid">' +
        '<div class="timing-metric-box"><span class="timing-metric-label">纯自动生成耗时（实测）</span>' +
          '<strong class="timing-metric-value timing-auto-value">' + esc(autoText) + '</strong>' +
          '<span style="font-size:11.5px;color:#64748B">机器实测 performance.now() 差值，不含人工审阅</span></div>' +
        '<div class="timing-metric-box"><span class="timing-metric-label">人机协同总时长（累计）</span>' +
          '<strong class="timing-metric-value timing-human-value">' + esc(human) + '</strong>' +
          '<span style="font-size:11.5px;color:#64748B">含人工审阅、门禁审批、模块修订与导出操作耗时</span></div>' +
        '<div class="timing-metric-box timing-baseline-box"><span class="timing-metric-label">行业基线与目标对照</span>' +
          '<strong class="timing-metric-value">3–5 天人工基线（任务书口径）→ 目标 ≤ 2 小时（120 分钟）</strong>' +
          '<span style="font-size:11.5px;color:#64748B">纯自动生成段为毫秒/秒级，人机协同总时长以门禁操作计时为准</span></div>' +
      '</div>' +
      '<table class="timing-stage-table" style="width:100%;margin-top:14px;border-collapse:collapse;font-size:12.5px">' +
        '<thead><tr><th style="text-align:left">分阶段耗时明细</th><th style="text-align:right">耗时</th></tr></thead>' +
        '<tbody>' + stageRows + '</tbody></table>' +
      '<p>说明：纯自动生成耗时为机器实测，人机协同总时长含人工审阅修订，需以实际门禁操作计时为准，不虚构提效倍数。' +
      '对照任务书口径的 3–5 天（工作日）人工基线，本项目以「≤ 2 小时（120 分钟）」为协同总时长目标；' +
      '自动流水线负责把初稿生成压缩到秒级，人工只负责创意决策、门禁审批与最终签发。</p>';
  }

  /* ------------------------------------------------------------------ *
   * 预算与提案同步、派生数据刷新
   * ------------------------------------------------------------------ */
  function syncBudgetIntoProposal() {
    if (!state || !state.proposal) return;
    var p = state.proposal;
    var items = state.budgetItems || [];
    var total = (state.brief && Number(state.brief.budgetTotalWan)) || (p.brief && Number(p.brief.budgetTotalWan)) || sumAmounts(items);
    if (!p.budget || typeof p.budget !== 'object') p.budget = {};
    p.budget.items = items;
    p.budget.totalWan = total;
    p.budget.tier = p.budget.tier || state.budgetTier || 'standard';
    p.budgetItems = items;
    if (p.brief) p.brief.budgetTotalWan = total;
    if (state.brief) state.brief.budgetTotalWan = total;
  }
  function clampSlideIdx() {
    if (!state || !Array.isArray(state.slides) || !state.slides.length) { if (state) state.currentSlideIdx = 0; return; }
    if (state.currentSlideIdx >= state.slides.length) state.currentSlideIdx = state.slides.length - 1;
    if (state.currentSlideIdx < 0) state.currentSlideIdx = 0;
  }
  function rebuildMatrixAnchors() {
    if (!state) return;
    var anchors = {};
    try {
      var base = (PF.pipeline && typeof PF.pipeline.buildAcceptanceMatrix === 'function') ? PF.pipeline.buildAcceptanceMatrix(state.proposal) : [];
      (base || []).forEach(function (row) {
        anchors[String(row.code)] = (row.slideRefs || []).map(function (n) {
          var s = state.slides && state.slides[n - 1];
          return s ? String(s.title || '') : '';
        }).filter(function (t) { return !!t; });
      });
    } catch (e) { console.error(e); }
    state.matrixAnchors = anchors;
  }
  function reconcileSlidesWithModules(slides, proposal) {
    if (!Array.isArray(slides) || !proposal) return;
    var mods = (proposal.modules || []).concat(proposal.extraSections || []);
    mods.forEach(function (m) {
      if (!m || !m.customNote) return;
      var note = String(m.customNote).trim();
      if (!note) return;
      var titleKey = String(m.title || '').replace(/^\s*\d+(\.\d+)?\s*/, '').slice(0, 6);
      var numKey = m.num ? ('模块' + m.num) : '';
      slides.forEach(function (s) {
        if (!s) return;
        var st = String(s.title || '') + ' ' + String(s.section || '');
        var hit = (titleKey && st.indexOf(titleKey) >= 0) || (numKey && st.indexOf(numKey) >= 0) || (m.id && st.indexOf(m.id.toUpperCase()) >= 0);
        if (!hit) return;
        if (String(s.notes || '').indexOf('【人工修订补充】') < 0) {
          s.notes = String(s.notes || '') + '\n【人工修订补充】' + note;
        }
        var bullets = Array.isArray(s.bullets) ? s.bullets : (s.bullets = []);
        var hasBullet = bullets.some(function (b) { return String(b).indexOf('人工修订') >= 0; });
        if (!hasBullet && bullets.length < 6) {
          bullets.push('人工修订：' + truncate(note.replace(/\s+/g, ' '), 64));
        }
        s.customNote = note;
      });
    });
  }
  function regenerateSlides() {
    if (!state || !state.proposal) return;
    try {
      state.slides = PF.pipeline.generateSlides(state.proposal) || [];
      reconcileSlidesWithModules(state.slides, state.proposal);
    } catch (e) { console.error(e); }
    clampSlideIdx();
    rebuildMatrixAnchors();
  }
  function runConsistency() {
    if (!state || !state.proposal) return null;
    try {
      lastConsistency = PF.core.validateConsistency(state.proposal);
    } catch (e) { console.error(e); lastConsistency = { ok: false, checks: [], errors: [], warnings: [] }; }
    state.proposal.lastConsistency = lastConsistency;
    return lastConsistency;
  }
  function runRubric() {
    if (!state || !state.proposal) return null;
    try {
      state.proposal.rubric = PF.pipeline.rubricCheck(state.proposal);
    } catch (e) { console.error(e); }
    return state.proposal.rubric;
  }
  function refreshAfterContentChange(opts) {
    opts = opts || {};
    syncBudgetIntoProposal();
    if (opts.regenerateSlides !== false) regenerateSlides();
    runConsistency();
    runRubric();
    clampSlideIdx();
    saveState();
  }

  /* ------------------------------------------------------------------ *
   * 完整自动流水线
   * ------------------------------------------------------------------ */
  function runPipelineInternal(textOrBrief, directionIdOverride, opts) {
    opts = opts || {};
    if (!PF.core || !PF.pipeline) throw new Error('生成引擎未加载（core/pipeline 缺失）');
    var text = '';
    if (typeof textOrBrief === 'string') text = textOrBrief;
    else if (textOrBrief && typeof textOrBrief === 'object') text = textOrBrief.rawText || textOrBrief.text || state.briefText || '';
    else text = state.briefText || '';
    if (!String(text).trim()) text = (PF_DATA && PF_DATA.officialBriefText) || '';

    var t0 = nowMs();
    // ① Brief 解析
    var tb = nowMs();
    var brief = PF.core.parseBrief(text);
    var briefMs = Math.max(0.01, nowMs() - tb);

    var dirId = directionIdOverride || (opts.keepDirection !== false ? state.directionId : '') || 'auto';
    if (dirId === 'auto') dirId = 'auto';

    // ② 文案与全案生成
    var tc = nowMs();
    var proposal = PF.pipeline.generateProposal(brief, dirId);
    var copyMs = Math.max(0.01, nowMs() - tc);

    // ③ 视觉与色板组装（深拷贝效果图 Prompt 清单 + 色板校验）
    var tv = nowMs();
    var visuals = (PF_DATA && Array.isArray(PF_DATA.visuals)) ? PF_DATA.visuals : [];
    var promptMap = {};
    visuals.forEach(function (v) { if (v && v.id) promptMap[v.id] = state.visualPrompts && state.visualPrompts[v.id] ? state.visualPrompts[v.id] : (v.prompt || ''); });
    var pal = proposal && proposal.palette ? proposal.palette : null;
    if (pal && pal.primary) { /* 色板引用校验，确保主题色已注入 */ document.documentElement.style.setProperty('--pf-theme-primary', String(pal.primary)); }
    var visualMs = Math.max(0.01, nowMs() - tv);

    // ④ PPT 大纲组装
    var tp = nowMs();
    var slides = PF.pipeline.generateSlides(proposal) || [];
    var pptMs = Math.max(0.01, nowMs() - tp);

    var totalMs = Math.max(0.01, nowMs() - t0);

    // 写回状态
    state.briefText = text;
    state.brief = brief;
    state.proposal = proposal;
    var resolvedDir = (proposal && proposal.meta && proposal.meta.directionId) || (proposal && proposal.direction && proposal.direction.id) || dirId;
    if (resolvedDir && resolvedDir !== 'auto') state.directionId = resolvedDir;
    state.budgetItems = deepClone((proposal.budget && Array.isArray(proposal.budget.items)) ? proposal.budget.items : []);
    state.budgetTier = (proposal.budget && proposal.budget.tier) || state.budgetTier || 'standard';
    state.slides = slides;
    state.currentSlideIdx = 0;
    state.timings = { brief: briefMs, copy: copyMs, visual: visualMs, ppt: pptMs };
    state.lastPipelineMs = totalMs;
    if (!state.visualPrompts) state.visualPrompts = {};

    // 保持模块选中有效
    var mods = getModuleList();
    var hasMod = mods.some(function (m) { return m.id === state.activeModule; });
    if (!hasMod) state.activeModule = (mods[0] && mods[0].id) || 'm1';
    // 默认选中视觉项
    if (!state.selectedVisualId || !visuals.some(function (v) { return v.id === state.selectedVisualId; })) {
      state.selectedVisualId = (visuals[0] && visuals[0].id) || 'kv-main';
    }

    runConsistency();
    runRubric();
    rebuildMatrixAnchors();
    reconcileSlidesWithModules(state.slides, state.proposal);
    renderAll();
    saveState();
    return { durationMs: totalMs, proposal: proposal };
  }

  function runAutoPipeline(text, revType, revDetail) {
    var res = runPipelineInternal(text, state.directionId, {});
    addRevision(revType || 'pipeline', (revDetail || '一键运行完整流水线生成提案') + '（耗时 ' + res.durationMs.toFixed(1) + ' ms）', '', '');
    return res;
  }

  function loadBriefText(text, label) {
    if (!text || !String(text).trim()) { toast('Brief 文本为空，无法生成', 'warning'); return null; }
    state.directionId = '';
    var res = runPipelineInternal(String(text), 'auto', { keepDirection: false });
    addRevision('brief', (label || '导入 Brief') + '：重新生成完整提案（' + (state.brief.peopleTotal || '') + ' 人 / ' + (state.brief.budgetTotalWan || '') + ' 万元）', '', '');
    return res;
  }
  function loadDemoBrief() {
    var text = (PF_DATA && PF_DATA.officialBriefText) || '';
    var res = loadBriefText(text, '载入官方场景演示 Brief');
    if (res) toast('已载入官方场景演示 Brief 并生成完整提案', 'success');
  }
  function loadSecondBrief() {
    var text = (PF_DATA && PF_DATA.secondBriefText) || '';
    var res = loadBriefText(text, '载入第 2 份异行业 Brief（新能源汽车）');
    if (res) toast('已载入新能源汽车 Brief 并一键跑通', 'success');
  }
  function runPipelineFromUI() {
    var res = runAutoPipeline(state.briefText || (PF_DATA && PF_DATA.officialBriefText) || '', 'pipeline', '一键运行完整流水线（重新解析 Brief 并生成提案）');
    toast('流水线运行完成，耗时 ' + formatMs(res.durationMs), 'success');
    return res;
  }

  function handleBriefFile(file) {
    if (!file) return;
    var name = String(file.name || '');
    var lower = name.toLowerCase();
    var isDocx = /\.docx$/.test(lower);
    var p;
    if (isDocx) {
      var bufP = (typeof file.arrayBuffer === 'function') ? file.arrayBuffer() : readFileAsArrayBuffer(file);
      p = Promise.resolve(bufP).then(function (buf) {
        if (!PF.core || typeof PF.core.extractDocxText !== 'function') throw new Error('缺少 docx 解析能力');
        return String(PF.core.extractDocxText(buf, global.fflate) || '');
      });
    } else {
      p = readFileAsText(file);
    }
    return p.then(function (text) {
      var t = String(text || '').replace(/\u0000/g, '').trim();
      if (!t) { toast('未能从文件中提取到有效文本：' + name, 'warning'); return; }
      var res = loadBriefText(t, '导入 Brief 文件「' + name + '」');
      if (res) toast('已导入「' + name + '」并重新生成提案', 'success');
    });
  }
  function readFileAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      try {
        var fr = new FileReader();
        fr.onload = function () { resolve(fr.result); };
        fr.onerror = function () { reject(new Error('文件读取失败')); };
        fr.readAsArrayBuffer(file);
      } catch (e) { reject(e); }
    });
  }

  /* ------------------------------------------------------------------ *
   * 项目交接 JSON：导出 / 导入
   * ------------------------------------------------------------------ */
  function buildExportProposal() {
    if (!state || !state.proposal) return null;
    syncBudgetIntoProposal();
    var p = deepClone(state.proposal);
    if (!p) return null;
    p.budget = p.budget || {};
    p.budget.items = deepClone(state.budgetItems) || [];
    p.budget.totalWan = (state.brief && Number(state.brief.budgetTotalWan)) || sumAmounts(p.budget.items);
    p.budget.tier = p.budget.tier || state.budgetTier || 'standard';
    p.budgetItems = deepClone(state.budgetItems) || [];
    if (p.brief) p.brief.budgetTotalWan = p.budget.totalWan;
    return p;
  }
  function serializeStateForExport() {
    var proposal = buildExportProposal();
    return {
      format: 'pf-proposal-studio',
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      briefText: state.briefText,
      brief: deepClone(state.brief || (proposal && proposal.brief) || {}),
      directionId: state.directionId,
      role: state.role,
      budgetTier: state.budgetTier,
      budgetTotalWan: (state.brief && state.brief.budgetTotalWan) || 0,
      budgetItems: deepClone(state.budgetItems) || [],
      slides: deepClone(state.slides) || [],
      proposal: proposal,
      gates: deepClone(state.gates),
      revisions: deepClone(state.revisions) || [],
      timers: deepClone(state.timers),
      timings: deepClone(state.timings),
      lastPipelineMs: state.lastPipelineMs,
      activeGateStep: state.activeGateStep,
      activeModule: state.activeModule,
      currentSlideIdx: state.currentSlideIdx,
      selectedVisualId: state.selectedVisualId,
      visualPrompts: deepClone(state.visualPrompts) || {}
    };
  }
  function exportProjectJson() {
    try {
      var data = serializeStateForExport();
      var name = '创策工场-' + sanitizeFilename((state.brief && state.brief.title) || '项目交接') + '-项目交接.json';
      var ok = downloadTextFile(JSON.stringify(data, null, 2), name, 'application/json;charset=utf-8');
      if (ok) {
        addRevision('export', '导出项目交接 JSON：「' + name + '」（含完整提案、预算、幻灯片与门禁状态）');
        toast('项目 JSON 已导出：' + name, 'success');
      }
    } catch (e) { handleErr(e); }
  }
  function applyImportedProject(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('JSON 结构不是项目交接对象');
    var briefText = (typeof data.briefText === 'string' && data.briefText.trim())
      ? data.briefText
      : (data.brief && typeof data.brief.rawText === 'string' && data.brief.rawText.trim())
        ? data.brief.rawText
        : (data.proposal && data.proposal.brief && typeof data.proposal.brief.rawText === 'string' ? data.proposal.brief.rawText : '');
    var hasPieces = !!(briefText || data.brief || data.proposal);
    if (!hasPieces) throw new Error('JSON 缺少 briefText / brief / proposal 字段');
    var dirId = data.directionId || (data.proposal && data.proposal.meta && data.proposal.meta.directionId) || 'auto';

    // 先用 briefText 重建提案（保证内部结构完整）
    runPipelineInternal(briefText || state.briefText, dirId, {});

    // 再覆盖导入的预算 / 门禁 / 修订 / 角色等状态
    if (Array.isArray(data.budgetItems) && data.budgetItems.length) {
      state.budgetItems = deepClone(data.budgetItems);
    }
    if (data.budgetTier && TIER_LABELS[data.budgetTier]) state.budgetTier = data.budgetTier;
    if (typeof data.budgetTotalWan === 'number' && data.budgetTotalWan > 0) {
      state.brief.budgetTotalWan = data.budgetTotalWan;
      if (state.proposal && state.proposal.brief) state.proposal.brief.budgetTotalWan = data.budgetTotalWan;
    }
    syncBudgetIntoProposal();
    if (data.gates && typeof data.gates === 'object') {
      GATE_ORDER.forEach(function (k) {
        var g = data.gates[k];
        if (g && typeof g === 'object') {
          state.gates[k] = {
            status: (typeof g.status === 'string' && GATE_STATUS_LABELS[g.status]) ? g.status : state.gates[k].status,
            comment: typeof g.comment === 'string' ? g.comment : ''
          };
        }
      });
    }
    if (data.activeGateStep && GATE_LABELS[data.activeGateStep]) state.activeGateStep = data.activeGateStep;
    if (Array.isArray(data.revisions)) {
      state.revisions = data.revisions.concat(state.revisions).slice(0, 300);
    }
    if (data.role && ROLE_LABELS[data.role]) state.role = data.role;
    if (data.visualPrompts && typeof data.visualPrompts === 'object') state.visualPrompts = deepClone(data.visualPrompts) || {};
    if (data.selectedVisualId) state.selectedVisualId = data.selectedVisualId;
    if (typeof data.activeModule === 'string' && data.activeModule) state.activeModule = data.activeModule;
    if (data.timers && typeof data.timers.elapsedSec === 'number' && data.timers.elapsedSec >= 0) {
      state.timers.elapsedSec = data.timers.elapsedSec;
      state.timers.running = false;
      state.timers.startedAt = null;
    }
    if (data.timings && typeof data.timings === 'object') {
      ['brief', 'copy', 'visual', 'ppt'].forEach(function (k) {
        if (typeof data.timings[k] === 'number' && isFinite(data.timings[k])) state.timings[k] = data.timings[k];
      });
    }
    if (typeof data.lastPipelineMs === 'number' && data.lastPipelineMs > 0) state.lastPipelineMs = data.lastPipelineMs;

    // 预算同步后再定 slides：优先使用导入的 slides（合法非空数组）
    if (Array.isArray(data.slides) && data.slides.length && data.slides.every(function (s) { return s && typeof s === 'object'; })) {
      state.slides = deepClone(data.slides);
      reconcileSlidesWithModules(state.slides, state.proposal);
    } else {
      regenerateSlides();
    }
    if (typeof data.currentSlideIdx === 'number' && data.currentSlideIdx >= 0) state.currentSlideIdx = Math.floor(data.currentSlideIdx);
    clampSlideIdx();
    rebuildMatrixAnchors();
    runConsistency();
    runRubric();

    addRevision('import', '导入项目交接 JSON：恢复 Brief、预算、幻灯片、门禁与修订记录', '', '');
    renderAll();
    saveState();
  }
  function importProjectJson() {
    var input = document.getElementById('input-import-json');
    if (!input || !input.files || !input.files.length) {
      toast('请先选择要导入的项目 JSON 文件', 'warning');
      return;
    }
    var file = input.files[0];
    readFileAsText(file).then(function (text) {
      var parsed;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        toast('文件格式不正确，导入失败：JSON 解析错误', 'error');
        return;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
          (!parsed.briefText && !parsed.brief && !parsed.proposal)) {
        toast('文件格式不正确，导入失败：缺少项目字段', 'error');
        return;
      }
      try {
        applyImportedProject(parsed);
        toast('项目交接 JSON 已导入并恢复状态', 'success');
      } catch (err) {
        console.error(err);
        toast('文件格式不正确，导入失败：' + ((err && err.message) || err), 'error');
      }
    }).catch(function (err) {
      console.error(err);
      toast('文件格式不正确，导入失败', 'error');
    }).then(function () {
      try { input.value = ''; } catch (e) { /* ignore */ }
    });
  }
  function exportMarkdown() {
    try {
      var proposal = buildExportProposal();
      var md = PF.pipeline.buildMarkdown(proposal) || '';
      var name = '创策工场-' + sanitizeFilename((state.brief && state.brief.title) || '方案') + '-文案全文.md';
      var ok = downloadTextFile(md, name, 'text/markdown;charset=utf-8');
      if (ok) {
        addRevision('export', '导出方案 Markdown 全文：「' + name + '」（' + md.length + ' 字符，含 9 大模块与预算表）');
        toast('方案 Markdown 已导出：' + name, 'success');
      }
    } catch (e) { handleErr(e); }
  }

  /* ------------------------------------------------------------------ *
   * 总览视图：Brief 概要 / KPI / 三套结构
   * ------------------------------------------------------------------ */
  function pickField(obj, keys) {
    if (!obj || typeof obj !== 'object') return '';
    for (var i = 0; i < keys.length; i++) {
      var v = obj[keys[i]];
      if (v != null && v !== '') return v;
    }
    return '';
  }
  function asArray(v) { return Array.isArray(v) ? v : []; }
  function fmtWan(n) {
    var num = Number(n) || 0;
    var s = Math.abs(num - Math.round(num)) < 0.001 ? String(Math.round(num)) : num.toFixed(1);
    return s;
  }
  function getStructureList() {
    var p = state && state.proposal;
    if (!p) return [];
    if (Array.isArray(p.structureOptions) && p.structureOptions.length) return p.structureOptions.slice(0, 3);
    var dirs = asArray(p.directions);
    return dirs.map(function (d) { return (d && d.activityStructure) || {}; }).slice(0, 3);
  }
  function renderBriefSummary() {
    var box = document.getElementById('brief-summary');
    if (!box) return;
    var b = (state && state.brief) || {};
    var title = b.title || ((state && state.proposal && state.proposal.meta && state.proposal.meta.projectName) || '未命名活动');
    var dateText = b.dateText || '';
    var dateFull = dateText + (b.eventDate ? ('（推荐 ' + b.eventDate + '）') : '');
    var forms = asArray(b.formTags).join(' + ') || '主题盛典 + 互动体验 + 传播直播';
    box.innerHTML =
      '<div class="brief-title-row">' +
        '<strong class="brief-name">' + esc(title) + '</strong>' +
        '<span class="tag">' + esc(b.industry || '活动策划') + '</span>' +
      '</div>' +
      '<div class="brief-meta-grid">' +
        '<div class="brief-meta-item"><span class="meta-label">现场规模</span><span class="meta-value">' + esc(fmtWan(b.peopleTotal)) + ' 人</span></div>' +
        '<div class="brief-meta-item"><span class="meta-label">整体预算</span><span class="meta-value">' + esc(fmtWan(b.budgetTotalWan)) + ' 万元</span></div>' +
        '<div class="brief-meta-item"><span class="meta-label">活动时间</span><span class="meta-value">' + esc(dateFull || '待定') + '</span></div>' +
        '<div class="brief-meta-item"><span class="meta-label">活动形式</span><span class="meta-value">' + esc(forms) + '</span></div>' +
      '</div>';
  }
  function renderOverviewKpis() {
    var box = document.getElementById('overview-kpis');
    if (!box) return;
    var b = (state && state.brief) || {};
    var groups = asArray(b.audienceGroups);
    var groupFoot = groups.length
      ? groups.map(function (g) { return (g.name || '') + ' ' + (g.count != null ? g.count : ''); }).join(' · ')
      : '按 Brief 自动解析人群结构';
    var mods = getModuleList();
    var coreMods = asArray(state && state.proposal && state.proposal.modules).length || 9;
    var slidesCount = asArray(state && state.slides).length;
    var items = state && state.budgetItems || [];
    var sumT = sumAmounts(items);
    box.innerHTML =
      '<div class="kpi-card">' +
        '<div class="kpi-label">人群总数</div>' +
        '<div class="kpi-value">' + esc(fmtWan(b.peopleTotal)) + ' <small>人</small></div>' +
        '<div class="kpi-foot">' + esc(groupFoot) + '</div>' +
      '</div>' +
      '<div class="kpi-card">' +
        '<div class="kpi-label">预算总额</div>' +
        '<div class="kpi-value">' + esc(fmtWan(b.budgetTotalWan)) + ' <small>万元</small></div>' +
        '<div class="kpi-foot">三档配置可选 · 分项精确配平（当前分项合计 ' + esc(fmtWan(sumT)) + ' 万元）</div>' +
      '</div>' +
      '<div class="kpi-card">' +
        '<div class="kpi-label">9 大模块覆盖</div>' +
        '<div class="kpi-value">' + esc(coreMods) + ' <small>/ 9</small></div>' +
        '<div class="kpi-foot">另含组织 / 预算 / 风险 3 个扩展章节（共 ' + esc(mods.length) + ' 个章节）</div>' +
      '</div>' +
      '<div class="kpi-card">' +
        '<div class="kpi-label">预计 PPT 页数</div>' +
        '<div class="kpi-value">' + esc(slidesCount >= 33 ? slidesCount : (slidesCount || 35)) + ' <small>页</small></div>' +
        '<div class="kpi-foot">原生文本与表格 · 16:9 可编辑</div>' +
      '</div>';
  }
  function renderStructureOptions() {
    var box = document.getElementById('structure-options');
    if (!box) return;
    var list = getStructureList();
    if (!list.length) { box.innerHTML = ''; return; }
    var labels = ['结构 A · 首选推荐', '结构 B · 差异化备选', '结构 C · 传播优先'];
    box.innerHTML = list.map(function (s, i) {
      var name = pickField(s, ['name', 'title']) || ('活动结构 ' + (i + 1));
      var tagline = pickField(s, ['tagline', 'summary', 'desc', 'description']);
      var pros = asArray(s.pros).slice(0, 3);
      var cons = asArray(s.cons).slice(0, 2);
      var budgetFit = pickField(s, ['budgetFit', 'budget', 'budgetAdvice']);
      var pts = '';
      if (tagline) pts += '<li><strong>定位：</strong>' + esc(tagline) + '</li>';
      pros.forEach(function (p) { pts += '<li><strong>优势：</strong>' + esc(p) + '</li>'; });
      cons.forEach(function (c) { pts += '<li><strong>约束：</strong>' + esc(c) + '</li>'; });
      if (budgetFit) pts += '<li><strong>预算适配：</strong>' + esc(budgetFit) + '</li>';
      return '<article class="structure-card">' +
        '<div class="structure-tag">' + esc(labels[i] || ('结构 ' + (i + 1))) + '</div>' +
        '<h3 class="structure-name">' + esc(name) + '</h3>' +
        '<ul class="structure-points">' + pts + '</ul>' +
      '</article>';
    }).join('');
  }

  /* ------------------------------------------------------------------ *
   * 文案中心：创意方向卡与结构横向对比表
   * ------------------------------------------------------------------ */
  function renderDirectionCards() {
    var box = document.getElementById('direction-cards');
    var mini = document.getElementById('direction-palette-mini');
    var p = state && state.proposal;
    var dirs = p ? asArray(p.directions) : [];
    if (!dirs.length && p && p.direction) dirs = [p.direction];
    var activeId = state && state.directionId;
    if (box) {
      box.innerHTML = dirs.map(function (d, i) {
        var pal = d.palette || {};
        var st = d.activityStructure || {};
        var active = String(d.id) === String(activeId);
        var dots = ['primary', 'secondary', 'accent'].map(function (k) {
          return pal[k] ? '<span class="direction-dot" style="display:inline-block;width:12px;height:12px;border-radius:50%;background:' + esc(pal[k]) + ';box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)"></span>' : '';
        }).join('');
        var score = (d.score != null && isFinite(d.score)) ? ('匹配度 ' + (Number(d.score) > 10 ? Number(d.score).toFixed(0) : Number(d.score).toFixed(1))) : '';
        return '<div class="direction-card' + (active ? ' is-active' : '') + '" data-direction-id="' + esc(d.id || ('dir-' + i)) + '" style="--direction-primary:' + esc(pal.primary || '#4F46E5') + ';padding:16px">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">' +
            '<span class="direction-badge" style="font-size:11px;font-weight:700;letter-spacing:.06em;color:' + esc(pal.primary || '#4F46E5') + '">方向 ' + String.fromCharCode(65 + i) + '</span>' +
            '<span style="font-size:11px;color:#64748B">' + esc(score) + '</span>' +
          '</div>' +
          '<h3 class="direction-name" style="margin:0 0 4px;font-size:16px;font-weight:800;color:#13162B">' + esc(d.name || '') + '</h3>' +
          '<p class="direction-slogan" style="margin:0 0 8px;font-size:12.5px;font-weight:600;color:' + esc(pal.primary || '#4F46E5') + '">' + esc(d.slogan || '') + '</p>' +
          '<p class="direction-concept" style="margin:0 0 10px;font-size:12px;line-height:1.6;color:#475569">' + esc(truncate(d.concept || '', 120)) + '</p>' +
          '<div class="direction-palette" style="display:flex;align-items:center;gap:6px;margin-bottom:8px">' + dots +
            '<span style="font-family:ui-monospace,Consolas,monospace;font-size:11px;color:#64748B">' + esc(pal.primary || '') + '</span></div>' +
          '<div class="direction-tags" style="display:flex;flex-wrap:wrap;gap:6px">' +
            (st.name ? '<span class="tag" style="font-size:11px">' + esc(st.name) + '</span>' : '') +
            (d.visualStyle ? '<span class="tag" style="font-size:11px">' + esc(truncate(d.visualStyle, 18)) + '</span>' : '') +
          '</div>' +
        '</div>';
      }).join('');
    }
    if (mini && p && p.palette) {
      var pal2 = p.palette;
      mini.innerHTML = ['primary', 'secondary', 'accent', 'bg'].map(function (k) {
        if (!pal2[k]) return '';
        return '<span class="mini-swatch" style="background:' + esc(pal2[k]) + '" title="' + esc(pal2[k]) + '"></span>';
      }).join('') + '<span class="mini-swatch-label">' + esc((p.direction && p.direction.name) || '当前方向') + '</span>';
    }
  }
  function renderStructureCompare() {
    var table = document.getElementById('structure-compare-table');
    if (!table) return;
    var list = getStructureList();
    if (!list.length) return;
    var cols = list.slice(0, 3);
    function f(s, keys) { return pickField(s, keys); }
    function joinArr(v) { return asArray(v).slice(0, 3).join('；'); }
    var rows = [
      ['定位口号', function (s) { return f(s, ['tagline', 'slogan', 'summary']); }],
      ['活动节奏', function (s) { return f(s, ['scheduleShape', 'schedule', 'rhythm']); }],
      ['市集侧重', function (s) { return f(s, ['marketFocus', 'market']); }],
      ['主盛典侧重', function (s) { return f(s, ['ceremonyFocus', 'ceremony']); }],
      ['直播侧重', function (s) { return f(s, ['liveFocus', 'live']); }],
      ['优势', function (s) { return joinArr(s.pros); }],
      ['风险/约束', function (s) { return joinArr(s.cons); }],
      ['预算适配', function (s) { return f(s, ['budgetFit', 'budget', 'budgetAdvice']); }]
    ];
    var head = '<thead><tr><th>对比维度</th>' + cols.map(function (s, i) {
      return '<th>' + esc(pickField(s, ['name', 'title']) || ('结构 ' + String.fromCharCode(65 + i))) + '</th>';
    }).join('') + '</tr></thead>';
    var body = '<tbody>' + rows.map(function (r) {
      return '<tr><td><strong>' + esc(r[0]) + '</strong></td>' + cols.map(function (s) {
        var val = r[1](s);
        return '<td>' + esc(val || '—') + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody>';
    table.innerHTML = head + body;
  }

  /* ------------------------------------------------------------------ *
   * 模块创作台（9 大模块 + 组织 / 预算 / 风险）
   * ------------------------------------------------------------------ */
  function normalizeModuleObject(m, fallbackId) {
    if (!m || typeof m !== 'object') return null;
    if (!m.id) m.id = fallbackId;
    return m;
  }
  function buildExtraBlocks(mod, p) {
    var blocks = [];
    if (mod.id === 'org' && p && p.org) {
      var org = p.org || {};
      blocks.push({ type: 'text', heading: '团队规模与阶段', text: '全周期团队总编制约 ' + (org.totalHeadcount != null ? org.totalHeadcount : '—') + ' 人；覆盖阶段：' + asArray(org.phases).join('、') + '。' });
      if (asArray(org.teams).length) {
        blocks.push({
          type: 'table', heading: '各大团队编制与职责', headers: ['团队', '编制人数', '核心职责', '参与阶段'],
          rows: asArray(org.teams).map(function (t) { return [t.name || '', t.headcount != null ? String(t.headcount) + ' 人' : '', fmtCell(t.responsibilities), asArray(t.phases).join('、')]; })
        });
      }
    } else if (mod.id === 'budget' && p && p.budget) {
      var bud = p.budget || {};
      var items = Array.isArray(bud.items) ? bud.items : [];
      if (items.length) {
        blocks.push({
          type: 'table', heading: '分项预算表（单位：万元）', headers: ['序号', '预算科目', '金额（万元）', '占比', '单价依据', '优先级'],
          rows: items.map(function (it, i) { return [String(i + 1), it.category || '', fmtWan(it.amountWan), (Number(it.pct) || 0).toFixed(1) + '%', it.unitBasis || '', it.priority || '']; })
        });
      }
      if (bud.priorityAdvice) blocks.push({ type: 'callout', heading: '资金优先级建议', text: fmtCell(bud.priorityAdvice) });
      if (asArray(bud.tiersComparison).length) {
        blocks.push({ type: 'bullets', heading: '三档配置对比', items: asArray(bud.tiersComparison).map(function (t) { return (t.label || TIER_LABELS[t.tier] || t.tier || '') + '：' + fmtWan(t.totalWan) + ' 万元 · ' + asArray(t.highlights).join('；') + (t.fit ? '（适配：' + t.fit + '）' : ''); }) });
      }
      if (bud.overrunControl) blocks.push({ type: 'text', heading: '超支风险控制', text: fmtCell(bud.overrunControl) });
    } else if (mod.id === 'risks' && p) {
      if (asArray(p.risks).length) {
        blocks.push({
          type: 'table', heading: '风险清单与应急措施', headers: ['风险', '等级', '触发条件', '预防措施', '应急措施', '负责人'],
          rows: asArray(p.risks).slice(0, 14).map(function (r) { return [r.risk || '', r.level || '', r.trigger || '', r.prevention || '', r.emergency || '', r.owner || '']; })
        });
      }
      if (asArray(p.approvals).length) {
        blocks.push({
          type: 'table', heading: '报批事项与提前期', headers: ['事项', '主管部门', '提前期（天）', '负责人'],
          rows: asArray(p.approvals).map(function (a) { return [a.item || '', a.authority || '', a.leadTimeDays != null ? String(a.leadTimeDays) + ' 天' : '', a.owner || '']; })
        });
      }
      if (p.reviewPlan) blocks.push({ type: 'callout', heading: '复盘与 IP 资产沉淀', text: fmtCell(p.reviewPlan) });
    }
    if (!blocks.length) {
      blocks.push({ type: 'text', heading: mod.title || '', text: mod.summary || '该扩展章节由生成引擎自动汇总当前提案的对应结构化数据。' });
    }
    return blocks;
  }
  function getModuleList() {
    var p = state && state.proposal;
    if (!p) return [];
    var list = [];
    asArray(p.modules).forEach(function (m) { if (m) list.push(m); });
    asArray(p.extraSections).forEach(function (s, i) {
      if (s) list.push(normalizeModuleObject(s, ['org', 'budget', 'risks'][i] || ('x' + i)));
    });
    return list;
  }
  function getActiveModule() {
    var list = getModuleList();
    var id = state ? state.activeModule : 'm1';
    var found = list.filter(function (m) { return String(m.id) === String(id); })[0];
    if (!found && list.length) found = list[0];
    return found || null;
  }
  function moduleBlocks(mod, p) {
    if (Array.isArray(mod.blocks) && mod.blocks.length) return mod.blocks;
    return buildExtraBlocks(mod, p || (state && state.proposal) || {});
  }
  function deriveModuleText(mod) {
    if (!mod) return '';
    var lines = [];
    var blocks = moduleBlocks(mod, state && state.proposal);
    blocks.forEach(function (b) {
      if (!b) return;
      if (b.heading) lines.push('【' + b.heading + '】');
      if (b.text) lines.push(String(b.text));
      if (asArray(b.items).length) asArray(b.items).forEach(function (it) { lines.push('· ' + String(it)); });
      if (asArray(b.rows).length) {
        if (asArray(b.headers).length) lines.push(asArray(b.headers).join(' | '));
        asArray(b.rows).forEach(function (row) { lines.push(asArray(row).map(fmtCell).join(' | ')); });
      }
      lines.push('');
    });
    return lines.join('\n').trim();
  }
  function renderBlock(b) {
    if (!b || typeof b !== 'object') return '';
    var out = '';
    if (b.heading) out += '<h4 class="module-block-heading">' + esc(b.heading) + '</h4>';
    if (b.type === 'table' && asArray(b.rows).length) {
      var headers = asArray(b.headers);
      out += '<div class="table-wrap"><table class="module-block-table">';
      if (headers.length) out += '<thead><tr>' + headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead>';
      out += '<tbody>' + asArray(b.rows).map(function (row) {
        return '<tr>' + asArray(row).map(function (c) { return '<td>' + esc(fmtCell(c)) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
    } else if (b.type === 'bullets' && asArray(b.items).length) {
      out += '<ul>' + asArray(b.items).map(function (it) { return '<li>' + esc(it) + '</li>'; }).join('') + '</ul>';
    } else if (b.type === 'callout') {
      out += '<div class="module-block-callout" style="border-left:3px solid var(--primary,#4F46E5);background:#EEF2FF;border-radius:7px;padding:9px 12px;margin:8px 0;font-size:12.5px;color:#3730A3">' + esc(b.text || asArray(b.items).join('；')) + '</div>';
    } else if (b.text) {
      out += '<p>' + esc(b.text) + '</p>';
    }
    return out;
  }
  function renderModuleTabs() {
    var tabs = document.querySelectorAll('#module-tabs [data-module]');
    for (var i = 0; i < tabs.length; i++) {
      var isActive = tabs[i].getAttribute('data-module') === (state && state.activeModule);
      tabs[i].classList.toggle('is-active', isActive);
      tabs[i].setAttribute('aria-selected', isActive ? 'true' : 'false');
    }
  }
  function renderModuleEditor(forceTextarea) {
    if (!state) return;
    var mod = getActiveModule();
    var render = document.getElementById('module-render');
    var ta = document.getElementById('module-textarea');
    if (!mod) {
      if (render) render.innerHTML = '<p>暂无模块数据</p>';
      return;
    }
    if (render) {
      var html = '<h3 class="module-render-title">' + esc((mod.num ? (mod.num + ' ') : '') + (mod.title || '')) + '</h3>';
      if (mod.summary) html += '<p class="module-render-summary">' + esc(mod.summary) + '</p>';
      moduleBlocks(mod, state.proposal).forEach(function (b) { if (b && b.heading === CUSTOM_HEADING) return; html += renderBlock(b); });
      if (mod.customNote) {
        html += '<div class="module-custom-note" data-custom-note="true" style="border:1px dashed #A5B4FC;background:#F5F3FF;border-radius:9px;padding:10px 12px;margin-top:10px">' +
          '<h4 class="module-block-heading" style="margin:0 0 4px;color:#4338CA">' + esc(CUSTOM_HEADING) + '</h4>' +
          '<p style="white-space:pre-wrap;margin:0;font-size:12.5px;color:#3730A3">' + esc(mod.customNote) + '</p></div>';
      }
      render.innerHTML = html;
    }
    if (ta && (forceTextarea || document.activeElement !== ta)) {
      ta.value = mod.customNote ? String(mod.customNote) : deriveModuleText(mod);
    }
  }

  /* ------------------------------------------------------------------ *
   * 预算面板：表格 / 配平 / 合计展示
   * ------------------------------------------------------------------ */
  function updateBudgetDisplays() {
    if (!state) return;
    var items = state.budgetItems || [];
    var sum = sumAmounts(items);
    var target = Number(state.brief && state.brief.budgetTotalWan) || sum;
    var pctSum = 0;
    items.forEach(function (it) { pctSum += Number(it && it.pct) || 0; });
    pctSum = Math.round(pctSum * 10) / 10;
    var sumEl = document.getElementById('budget-sum-display');
    if (sumEl) sumEl.textContent = fmtWan(sum) + ' 万元';
    var pctEl = document.getElementById('budget-pct-display');
    if (pctEl) pctEl.textContent = pctSum.toFixed(1) + '%';
    var statusEl = document.getElementById('budget-check-status');
    if (statusEl) {
      var ok = Math.abs(sum - target) < 0.01 && Math.abs(pctSum - 100) < 0.06;
      if (ok) {
        statusEl.textContent = '预算配平通过';
        statusEl.classList.remove('is-error', 'error');
      } else {
        statusEl.textContent = '未配平：分项合计 ' + fmtWan(sum) + ' 万元 / 目标 ' + fmtWan(target) + ' 万元';
        statusEl.classList.add('is-error');
      }
    }
  }
  function renderBudget() {
    if (!state) return;
    var table = document.getElementById('budget-table');
    var totalInput = document.getElementById('budget-total-input');
    var target = Number(state.brief && state.brief.budgetTotalWan) || 0;
    if (totalInput && document.activeElement !== totalInput) totalInput.value = fmtWan(target || sumAmounts(state.budgetItems));
    var tierBtns = document.querySelectorAll('#budget-panel [data-tier], [data-tier]');
    for (var i = 0; i < tierBtns.length; i++) {
      tierBtns[i].classList.toggle('is-active', tierBtns[i].getAttribute('data-tier') === state.budgetTier);
    }
    if (table) {
      var items = state.budgetItems || [];
      var head = '<thead><tr><th>序号</th><th>预算科目</th><th>金额（万元）</th><th>占比</th><th>单价依据</th><th>优先级</th></tr></thead>';
      var body = '<tbody>' + items.map(function (it, idx) {
        var id = esc(it.id || ('b' + idx));
        var pct = (Number(it.pct) || 0).toFixed(1) + '%';
        return '<tr data-budget-id="' + id + '">' +
          '<td>' + (idx + 1) + '</td>' +
          '<td><strong>' + esc(it.category || it.name || '') + '</strong>' + (it.note ? '<div style="font-size:11px;color:#64748B;margin-top:2px">' + esc(it.note) + '</div>' : '') + '</td>' +
          '<td><input type="number" class="budget-amount-input" data-budget-id="' + id + '" value="' + esc(fmtWan(it.amountWan)) + '" step="0.1" min="0"></td>' +
          '<td class="budget-pct-cell">' + esc(pct) + '</td>' +
          '<td style="font-size:12px">' + esc(it.unitBasis || '') + '</td>' +
          '<td>' + esc(it.priority || '') + '</td>' +
        '</tr>';
      }).join('') + '</tbody>';
      table.innerHTML = head + body;
    }
    updateBudgetDisplays();
  }
  function commitBudgetChange(desc, before, after) {
    if (!state) return;
    syncBudgetIntoProposal();
    regenerateSlides();
    runConsistency();
    runRubric();
    addRevision('budget', desc || '调整预算分项金额并自动配平', before, after);
    renderPptMeta();
    renderPptList();
    renderPptPreview();
    renderDeliveryMatrix();
    renderOverviewKpis();
  }
  function handleBudgetAmountInput(target) {
    if (!target || !state) return;
    var id = target.getAttribute('data-budget-id');
    var val = parseFloat(target.value);
    if (!isFinite(val) || val < 0) return;
    val = Math.round(val * 10) / 10;
    var items = deepClone(state.budgetItems) || [];
    var idx = -1;
    for (var i = 0; i < items.length; i++) { if (String(items[i].id) === String(id)) { idx = i; break; } }
    if (idx < 0) return;
    var beforeVal = items[idx].amountWan;
    items[idx].amountWan = val;
    var targetTotal = Number(state.brief && state.brief.budgetTotalWan) || sumAmounts(items);
    var next;
    try { next = PF.core.rebalanceBudget(items, targetTotal, id); } catch (e) { next = items; }
    if (!Array.isArray(next)) next = items;
    state.budgetItems = next;
    // 仅更新其他行 input 值，绝不覆盖正在输入的 input，避免抢焦点
    var inputs = document.querySelectorAll('#budget-table .budget-amount-input');
    for (var j = 0; j < inputs.length; j++) {
      var inp = inputs[j];
      if (inp === target) continue;
      var bid = inp.getAttribute('data-budget-id');
      for (var k = 0; k < next.length; k++) {
        if (String(next[k].id) === String(bid)) { inp.value = fmtWan(next[k].amountWan); break; }
      }
    }
    var rows = document.querySelectorAll('#budget-table tbody tr');
    for (var r = 0; r < rows.length; r++) {
      var rid = rows[r].getAttribute('data-budget-id');
      for (var q = 0; q < next.length; q++) {
        if (String(next[q].id) === String(rid)) {
          var cell = rows[r].querySelector('.budget-pct-cell');
          if (cell) cell.textContent = (Number(next[q].pct) || 0).toFixed(1) + '%';
          break;
        }
      }
    }
    updateBudgetDisplays();
    if (pendingBudget === null) pendingBudget = { id: id, before: beforeVal, after: val };
    else pendingBudget.after = val;
    if (budgetCommitTimer) clearTimeout(budgetCommitTimer);
    budgetCommitTimer = setTimeout(function () {
      budgetCommitTimer = null;
      var p = pendingBudget; pendingBudget = null;
      if (!p) return;
      commitBudgetChange('调整预算分项「' + (findBudgetCategory(p.id) || p.id) + '」金额：' + fmtWan(p.before) + ' 万元 → ' + fmtWan(p.after) + ' 万元，其余分项按原权重自动配平',
        fmtWan(p.before) + ' 万元', fmtWan(p.after) + ' 万元');
    }, 160);
  }
  function findBudgetCategory(id) {
    var items = (state && state.budgetItems) || [];
    for (var i = 0; i < items.length; i++) if (String(items[i].id) === String(id)) return items[i].category || '';
    return '';
  }
  function flushBudgetCommit() {
    if (budgetCommitTimer) { clearTimeout(budgetCommitTimer); budgetCommitTimer = null; }
    var p = pendingBudget; pendingBudget = null;
    if (!p) return;
    commitBudgetChange('调整预算分项「' + (findBudgetCategory(p.id) || p.id) + '」金额：' + fmtWan(p.before) + ' 万元 → ' + fmtWan(p.after) + ' 万元，其余分项按原权重自动配平',
      fmtWan(p.before) + ' 万元', fmtWan(p.after) + ' 万元');
  }
  function handleBudgetTotalChange() {
    if (!state) return;
    var input = document.getElementById('budget-total-input');
    if (!input) return;
    var raw = parseFloat(input.value);
    var oldTotal = Number(state.brief && state.brief.budgetTotalWan) || 0;
    if (!isFinite(raw) || raw <= 0) {
      input.value = fmtWan(oldTotal || sumAmounts(state.budgetItems));
      toast('总预算必须为大于 0 的数字，已回退原值', 'warning');
      return;
    }
    var newTotal = Math.round(raw * 10) / 10;
    if (Math.abs(newTotal - oldTotal) < 0.001) { input.value = fmtWan(newTotal); return; }
    state.brief.budgetTotalWan = newTotal;
    if (state.proposal && state.proposal.brief) state.proposal.brief.budgetTotalWan = newTotal;
    var next;
    try { next = PF.core.rebalanceBudget(state.budgetItems, newTotal, null); } catch (e) { next = state.budgetItems; }
    if (Array.isArray(next)) state.budgetItems = next;
    syncBudgetIntoProposal();
    renderBudget();
    regenerateSlides();
    runConsistency();
    runRubric();
    addRevision('budget', '调整总预算：' + fmtWan(oldTotal) + ' 万元 → ' + fmtWan(newTotal) + ' 万元，分项按原权重自动配平', fmtWan(oldTotal) + ' 万元', fmtWan(newTotal) + ' 万元');
    renderPptMeta(); renderPptList(); renderPptPreview(); renderDeliveryMatrix();
    renderBriefSummary(); renderOverviewKpis();
    toast('总预算已调整为 ' + fmtWan(newTotal) + ' 万元并完成配平', 'success');
  }
  function applyTier(tier) {
    if (!state || !TIER_LABELS[tier]) return;
    if (state.budgetTier === tier) { renderBudget(); return; }
    var prevTier = state.budgetTier;
    state.budgetTier = tier;
    var oldTotal = Number(state.brief && state.brief.budgetTotalWan) || 0;
    try {
      if (state.brief && state.brief.budgetTotalWan !== oldTotal) state.brief.budgetTotalWan = oldTotal;
      var bObj = PF.core.buildBudget(state.brief, tier);
      if (bObj && Array.isArray(bObj.items)) state.budgetItems = bObj.items;
    } catch (e) { console.error(e); toast('档位切换失败：' + ((e && e.message) || e), 'error'); return; }
    if (state.proposal && state.proposal.budget) {
      state.proposal.budget.tier = tier;
      state.proposal.budget.priorityAdvice = state.proposal.budget.priorityAdvice;
    }
    syncBudgetIntoProposal();
    renderBudget();
    regenerateSlides();
    runConsistency();
    runRubric();
    addRevision('budget', '切换预算档位为「' + TIER_LABELS[tier] + '」，按该档权重重新生成分项配置', TIER_LABELS[prevTier] || prevTier, TIER_LABELS[tier]);
    renderPptMeta(); renderPptList(); renderPptPreview(); renderDeliveryMatrix(); renderOverviewKpis();
    toast('已切换预算档位：' + TIER_LABELS[tier], 'success');
  }

  /* ------------------------------------------------------------------ *
   * Rundown / 勾稽 / Rubric
   * ------------------------------------------------------------------ */
  function renderRundown() {
    var table = document.getElementById('rundown-table');
    var disp = document.getElementById('rundown-duration-display');
    var rd = state && state.proposal && state.proposal.rundown;
    var items = rd && Array.isArray(rd.items) ? rd.items : [];
    if (disp) {
      disp.textContent = items.length
        ? ('共 ' + (rd.totalMinutes != null ? rd.totalMinutes : 0) + ' 分钟（' + (rd.startTime || items[0].start) + '–' + (rd.endTime || items[items.length - 1].end) + '，连续无重叠）')
        : '共 0 分钟';
    }
    if (!table) return;
    var head = '<thead><tr><th>开始</th><th>时长</th><th>环节</th><th>内容要点</th><th>负责人</th><th>屏控 / 物料</th></tr></thead>';
    var body = '<tbody>' + items.map(function (it) {
      return '<tr class="rundown-row">' +
        '<td><strong>' + esc(it.start || '') + '</strong> – ' + esc(it.end || '') + '</td>' +
        '<td>' + esc(it.minutes != null ? (it.minutes + ' 分') : '') + '</td>' +
        '<td><strong>' + esc(it.segment || '') + '</strong></td>' +
        '<td style="font-size:12px">' + esc(it.content || '') + '</td>' +
        '<td>' + esc(it.owner || '') + '</td>' +
        '<td style="font-size:12px">' + esc(it.screenAv || '') + (it.material ? ' / ' + esc(it.material) : '') + '</td>' +
      '</tr>';
    }).join('') + '</tbody>';
    table.innerHTML = head + body;
  }
  function renderConsistency() {
    var box = document.getElementById('consistency-checks');
    if (!box) return;
    var res = lastConsistency || (state && state.proposal && state.proposal.lastConsistency) || null;
    if (!res) { res = runConsistency(); }
    var checks = res && Array.isArray(res.checks) ? res.checks : [];
    box.innerHTML = checks.map(function (c) {
      var pass = !!c.pass;
      return '<div class="consistency-item" data-check-id="' + esc(c.id || '') + '" data-pass="' + (pass ? 'true' : 'false') + '">' +
        '<div><strong>' + esc(c.label || c.id || '') + '</strong><div style="font-size:11.5px;color:#64748B;margin-top:2px">' + esc(c.detail || '') + '</div></div>' +
        '<span class="consistency-pass" style="font-weight:600;color:' + (pass ? '#16A34A' : '#DC2626') + '">' + (pass ? '通过' : '未通过') + '</span>' +
      '</div>';
    }).join('');
  }
  function renderRubric() {
    var panel = document.getElementById('rubric-panel');
    if (!panel) return;
    var rub = state && state.proposal && state.proposal.rubric;
    if (!rub) rub = runRubric();
    var scoreEl = document.getElementById('rubric-score');
    var items = rub && Array.isArray(rub.items) ? rub.items : [];
    var score = rub && rub.score != null ? Number(rub.score) : 0;
    var maxScore = (rub && Number(rub.maxScore)) || 100;
    if (scoreEl) {
      var grade = (rub && rub.grade) || gradeFromScore(score);
      scoreEl.textContent = score + ' / ' + maxScore + ' · ' + grade;
      scoreEl.setAttribute('data-score', String(score));
    }
    var box = panel.querySelector('.rubric-items') || document.getElementById('rubric-items');
    if (!box) {
      box = document.createElement('div');
      box.className = 'rubric-items';
      panel.appendChild(box);
    }
    box.innerHTML = items.map(function (it) {
      var pass = !!it.pass;
      return '<div class="rubric-item" data-pass="' + (pass ? 'true' : 'false') + '" data-rubric-id="' + esc(it.id || '') + '">' +
        '<div><strong>' + esc(it.label || it.id || '') + '</strong>' +
          (it.weight != null ? '<span style="font-size:11px;color:#94A3B8"> · 权重 ' + esc(it.weight) + '</span>' : '') +
          '<div style="font-size:11.5px;color:#64748B;margin-top:2px">' + esc(it.detail || '') + '</div></div>' +
        '<span class="rubric-pass">' + (pass ? '通过' : '未通过') + '</span>' +
      '</div>';
    }).join('');
  }

  /* ------------------------------------------------------------------ *
   * 视觉创意中心：色板 / 效果图库 / Prompt
   * ------------------------------------------------------------------ */
  function getVisuals() {
    return (PF_DATA && Array.isArray(PF_DATA.visuals)) ? PF_DATA.visuals : [];
  }
  function getVisualPrompt(v) {
    if (!v) return '';
    if (state && state.visualPrompts && typeof state.visualPrompts[v.id] === 'string' && state.visualPrompts[v.id]) return state.visualPrompts[v.id];
    return v.prompt || '';
  }
  function getPalette() {
    var p = state && state.proposal;
    return (p && p.palette) || { primary: '#4F46E5', secondary: '#7C3AED', accent: '#06B6D4', bg: '#F4F5FA', text: '#13162B' };
  }
  function renderPaletteSwatches() {
    var box = document.getElementById('palette-swatches');
    if (!box) return;
    var pal = getPalette();
    var defs = [
      ['primary', '主色 Primary'], ['secondary', '辅色 Secondary'], ['accent', '强调 Accent'],
      ['bg', '底色 Background'], ['text', '字色 Text']
    ];
    box.innerHTML = defs.map(function (d) {
      var hex = pal[d[0]] || '#4F46E5';
      var borderCls = (d[0] === 'bg') ? ' swatch-color-bordered' : '';
      return '<div class="swatch" data-color="' + esc(hex) + '">' +
        '<div class="swatch-color' + borderCls + '" style="background:' + esc(hex) + '"></div>' +
        '<div class="swatch-meta"><strong>' + esc(d[1]) + '</strong><span class="swatch-hex">' + esc(String(hex).toUpperCase()) + '</span></div>' +
      '</div>';
    }).join('');
  }
  function renderVisualGallery() {
    var box = document.getElementById('visual-gallery');
    if (!box) return;
    var list = getVisuals();
    var filter = (state && state.sceneFilter) || 'all';
    if (!list.length) { box.innerHTML = '<div class="visual-empty" style="padding:18px;color:#64748B;font-size:12.5px">暂无效果图。</div>'; return; }
    box.innerHTML = list.map(function (v) {
      var selected = state && String(state.selectedVisualId) === String(v.id);
      var prompt = getVisualPrompt(v);
      var hide = filter !== 'all' && v.scene !== filter;
      return '<div class="visual-card' + (selected ? ' is-selected' : '') + (hide ? ' is-filtered-out' : '') + '" data-visual-id="' + esc(v.id) + '" data-scene="' + esc(v.scene || '') + '"' + (hide ? ' hidden style="display:none"' : '') + '>' +
        '<div class="visual-card-img-wrap"><img class="visual-img" src="' + esc(v.file || '') + '" alt="' + esc(v.title || 'AI 概念效果图') + '" loading="lazy" draggable="false"></div>' +
        '<div class="visual-card-body">' +
          '<div class="visual-card-head"><span class="visual-card-title">' + esc(v.title || '') + '</span>' +
            '<span class="scene-tag tag" style="font-size:10.5px;white-space:nowrap">' + esc(SCENE_LABELS[v.scene] || v.scene || '效果图') + '</span></div>' +
          '<div class="visual-prompt" title="' + esc(prompt) + '">' + esc(truncate(prompt, 150)) + '</div>' +
          '<div class="visual-card-foot">AI 概念效果图 · 非实景照片</div>' +
        '</div></div>';
    }).join('');
  }
  function renderSceneFilters() {
    var btns = document.querySelectorAll('[data-scene-filter]');
    var cur = (state && state.sceneFilter) || 'all';
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('is-active', btns[i].getAttribute('data-scene-filter') === cur);
  }
  function setSceneFilter(f) {
    if (!state) return;
    state.sceneFilter = f || 'all';
    renderSceneFilters();
    renderVisualGallery();
    saveState();
  }
  function selectVisual(id) {
    if (!state) return;
    var list = getVisuals();
    var v = list.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!v) return;
    state.selectedVisualId = v.id;
    var cards = document.querySelectorAll('#visual-gallery .visual-card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('is-selected', cards[i].getAttribute('data-visual-id') === String(v.id));
    var titleEl = document.getElementById('selected-visual-title');
    if (titleEl) titleEl.textContent = v.title || '';
    var ta = document.getElementById('visual-prompt-input');
    if (ta) ta.value = getVisualPrompt(v);
    saveState();
  }
  function applyVisualPrompt() {
    if (!state) return;
    var ta = document.getElementById('visual-prompt-input');
    if (!ta) return;
    var val = String(ta.value || '').trim();
    if (!val) { toast('Prompt 不能为空', 'warning'); return; }
    var list = getVisuals();
    var v = list.filter(function (x) { return String(x.id) === String(state.selectedVisualId); })[0];
    if (!v) return;
    var before = getVisualPrompt(v);
    if (!state.visualPrompts) state.visualPrompts = {};
    state.visualPrompts[v.id] = val;
    v.prompt = val;
    var card = document.querySelector('#visual-gallery .visual-card[data-visual-id="' + String(v.id).replace(/"/g, '\\"') + '"] .visual-prompt');
    if (card) { card.textContent = truncate(val, 150); card.title = val; }
    addRevision('visual', '更新效果图「' + (v.title || v.id) + '」生成 Prompt', truncate(before, 80), truncate(val, 120));
    toast('视觉 Prompt 已更新', 'success');
  }
  function renderSelectedVisualPanel() {
    var list = getVisuals();
    var v = list.filter(function (x) { return String(x.id) === String(state && state.selectedVisualId); })[0] || list[0];
    if (!v) return;
    if (state) state.selectedVisualId = v.id;
    var titleEl = document.getElementById('selected-visual-title');
    if (titleEl) titleEl.textContent = v.title || '';
    var ta = document.getElementById('visual-prompt-input');
    if (ta) ta.value = getVisualPrompt(v);
  }

  /* ------------------------------------------------------------------ *
   * 5 张精确矢量业务图表（内联 SVG）
   * ------------------------------------------------------------------ */
  function svgText(x, y, str, size, fill, anchor, weight) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + (size || 12) + '" font-family="Microsoft YaHei, PingFang SC, sans-serif" fill="' + (fill || '#1E2235') +
      '" text-anchor="' + (anchor || 'middle') + '" font-weight="' + (weight || 400) + '">' + esc(str) + '</text>';
  }
  function svgEl(id, inner, label) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 380" width="100%" role="img" aria-label="' + esc(label || '矢量图表') +
      '" style="display:block;max-width:100%;background:#FFFFFF;border-radius:10px">' + inner + '</svg>';
  }
  function renderDiagramRoute() {
    var box = document.getElementById('diagram-route');
    if (!box) return;
    var pal = getPalette();
    var p = pal.primary || '#4F46E5', s = pal.secondary || '#7C3AED', a = pal.accent || '#06B6D4';
    var steps = ['入口安检签到', '外围博主/品牌市集', '8 大互动分区', '主盛典安检', '主舞台观演', '媒体/VIP 出口分流'];
    var zones = (state && state.proposal && Array.isArray(state.proposal.zones) ? state.proposal.zones : []).slice(0, 8).map(function (z) { return z.name || ''; });
    while (zones.length < 8) zones.push(['品牌互动区', '舞台观演区', '市集展售区', '粉丝打卡区', '博主内容区', 'VIP 接待区', '媒体采访区', '餐饮休憩区'][zones.length]);
    var inner = '';
    inner += '<defs><marker id="pf-arrow-route" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L0,6 L9,3 z" fill="' + a + '"/></marker>' +
      '<linearGradient id="pf-route-grad" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="' + p + '"/><stop offset="100%" stop-color="' + s + '"/></linearGradient></defs>';
    inner += '<rect x="8" y="8" width="884" height="364" rx="14" fill="#F8FAFF" stroke="#DDE3F5" stroke-width="1.5"/>';
    inner += svgText(24, 34, '空间动线与分区流线示意（含 8 大互动分区）', 15, '#1E2235', 'start', 700);
    inner += '<line x1="24" y1="44" x2="876" y2="44" stroke="#E5EAF7" stroke-width="1"/>';
    // 顶行 6 步流程框
    var boxW = 128, gap = 16, x0 = 24, y0 = 62, boxH = 54;
    for (var i = 0; i < steps.length; i++) {
      var bx = x0 + i * (boxW + gap);
      var fill = i === 0 ? p : (i === steps.length - 1 ? a : '#FFFFFF');
      var txtColor = (i === 0 || i === steps.length - 1) ? '#FFFFFF' : '#1E2235';
      inner += '<rect x="' + bx + '" y="' + y0 + '" width="' + boxW + '" height="' + boxH + '" rx="10" fill="' + fill + '" stroke="' + (i === 0 || i === steps.length - 1 ? 'none' : '#C7D2FE') + '" stroke-width="1.4"/>';
      inner += '<circle cx="' + (bx + 18) + '" cy="' + (y0 + 27) + '" r="11" fill="' + ((i === 0 || i === steps.length - 1) ? 'rgba(255,255,255,0.24)' : '#EEF2FF') + '"/>';
      inner += svgText(bx + 18, y0 + 31, String(i + 1), 11, (i === 0 || i === steps.length - 1) ? '#FFFFFF' : p, 'middle', 700);
      inner += svgText(bx + boxW / 2 + 10, y0 + 31, steps[i], 10.5, txtColor, 'middle', 600);
      if (i < steps.length - 1) {
        var ax1 = bx + boxW + 1, ax2 = bx + boxW + gap - 3;
        inner += '<line x1="' + ax1 + '" y1="' + (y0 + boxH / 2) + '" x2="' + ax2 + '" y2="' + (y0 + boxH / 2) + '" stroke="' + a + '" stroke-width="2" marker-end="url(#pf-arrow-route)"/>';
      }
    }
    // 中部 8 大互动分区（4×2）
    inner += svgText(24, 152, '8 大互动分区（外围市集 → 主舞台单向环线）', 12.5, '#475569', 'start', 700);
    var zw = 200, zh = 46, zgx = 16, zgy = 14, zx0 = 24, zy0 = 166;
    for (var z = 0; z < 8; z++) {
      var col = z % 4, row = Math.floor(z / 4);
      var zx = zx0 + col * (zw + zgx), zy = zy0 + row * (zh + zgy);
      inner += '<rect x="' + zx + '" y="' + zy + '" width="' + zw + '" height="' + zh + '" rx="9" fill="#FFFFFF" stroke="' + (z % 2 === 0 ? p : s) + '" stroke-width="1.2"/>';
      inner += '<rect x="' + zx + '" y="' + zy + '" width="6" height="' + zh + '" rx="3" fill="' + (z % 2 === 0 ? p : s) + '"/>';
      inner += svgText(zx + 16, zy + 20, 'Z' + (z + 1) + ' · ' + truncate(zones[z] || ('互动分区 ' + (z + 1)), 12), 11.5, '#1E2235', 'start', 600);
      inner += svgText(zx + 16, zy + 37, ['打卡集章 / 内容产出', '互动装置 / 排队缓冲', '品牌展位 / 试玩', '粉丝应援 / 合影', '创作者直播 / 连麦', 'VIP 接待 / 媒体', '采访通稿 / 素材', '餐饮补给 / 疏散'][z], 9.5, '#64748B', 'start', 400);
    }
    // 底部回流动线
    inner += '<path d="M24 340 H876" stroke="' + p + '" stroke-width="2" stroke-dasharray="7 5" fill="none"/>';
    inner += '<polygon points="876,334 888,340 876,346" fill="' + p + '"/>';
    inner += '<circle cx="60" cy="340" r="5" fill="' + a + '"/>';
    inner += '<circle cx="300" cy="340" r="5" fill="' + a + '"/>';
    inner += '<circle cx="540" cy="340" r="5" fill="' + a + '"/>';
    inner += '<circle cx="780" cy="340" r="5" fill="' + a + '"/>';
    inner += svgText(450, 364, '观众单向动线 · 排队缓冲带 · 应急疏散通道（宽度 ≥ 3m）', 10.5, '#64748B', 'middle', 400);
    box.innerHTML = svgEl('diagram-route', inner, '空间动线与分区 SVG');
  }
  function renderDiagramOrg() {
    var box = document.getElementById('diagram-org');
    if (!box) return;
    var pal = getPalette();
    var p = pal.primary || '#4F46E5', s = pal.secondary || '#7C3AED', a = pal.accent || '#06B6D4';
    var org = (state && state.proposal && state.proposal.org) || {};
    var teams = Array.isArray(org.teams) && org.teams.length ? org.teams.slice(0, 6) : [
      { name: '策划文案组', headcount: 8 }, { name: '视觉舞美组', headcount: 10 }, { name: '招商商务组', headcount: 6 },
      { name: '招募粉丝运营组', headcount: 8 }, { name: '现场执行与安保', headcount: 20 }, { name: '传播直播技术组', headcount: 12 }
    ];
    while (teams.length < 6) teams.push({ name: '支持组 ' + (teams.length + 1), headcount: 4 });
    var inner = '<defs><marker id="pf-arrow-org" markerWidth="9" markerHeight="9" refX="7" refY="3" orient="auto"><path d="M0,0 L0,6 L8,3 z" fill="' + s + '"/></marker></defs>';
    inner += '<rect x="8" y="8" width="884" height="364" rx="14" fill="#FAFAFF" stroke="#DDE3F5" stroke-width="1.5"/>';
    inner += svgText(24, 34, '项目组织架构（总指挥部 → 六大中心 → 现场编制）', 15, '#1E2235', 'start', 700);
    // 顶部总指挥部
    inner += '<rect x="300" y="52" width="300" height="52" rx="12" fill="' + p + '"/>';
    inner += svgText(450, 74, '项目总指挥部', 14, '#FFFFFF', 'middle', 800);
    inner += svgText(450, 93, '客户负责人 + 总导演（双负责人制）', 10.5, '#E0E7FF', 'middle', 500);
    // 连线到二层总线
    inner += '<line x1="450" y1="104" x2="450" y2="128" stroke="' + s + '" stroke-width="2"/>';
    inner += '<line x1="88" y1="128" x2="812" y2="128" stroke="' + s + '" stroke-width="2"/>';
    var cw = 132, ch = 74, cgap = 16, cx0 = 24, cy0 = 152;
    var colors = [p, s, a, '#0891B2', '#7C3AED', '#4338CA'];
    for (var i = 0; i < 6; i++) {
      var cx = cx0 + i * (cw + cgap);
      var cxMid = cx + cw / 2;
      inner += '<line x1="' + cxMid + '" y1="128" x2="' + cxMid + '" y2="152" stroke="' + s + '" stroke-width="1.8" marker-end="url(#pf-arrow-org)"/>';
      inner += '<rect x="' + cx + '" y="' + cy0 + '" width="' + cw + '" height="' + ch + '" rx="10" fill="#FFFFFF" stroke="' + colors[i] + '" stroke-width="1.5"/>';
      inner += '<rect x="' + cx + '" y="' + cy0 + '" width="' + cw + '" height="16" rx="8" fill="' + colors[i] + '"/>';
      inner += svgText(cxMid, cy0 + 36, truncate(teams[i].name || ('中心 ' + (i + 1)), 11), 11.5, '#1E2235', 'middle', 700);
      inner += svgText(cxMid, cy0 + 55, (teams[i].headcount != null ? teams[i].headcount + ' 人' : '编制待定'), 11, colors[i], 'middle', 700);
      inner += svgText(cxMid, cy0 + 69, ['方案 / 文案 / 台本', '舞美 / 空间 / 物料', '冠名 / 展位 / 权益', '博主 / 粉丝 / 媒体', '动线 / 安检 / 疏散', '导播 / 推流 / 切片'][i], 9.5, '#64748B', 'middle', 400);
    }
    // 底部编制条
    var total = (org.totalHeadcount != null) ? org.totalHeadcount : (teams.reduce(function (s2, t) { return s2 + (Number(t.headcount) || 0); }, 0) * 5);
    inner += '<rect x="24" y="252" width="852" height="46" rx="10" fill="url(#pf-org-bar)" stroke="#C7D2FE" stroke-width="1"/>';
    inner += '<defs><linearGradient id="pf-org-bar" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#EEF2FF"/><stop offset="100%" stop-color="#E0F2FE"/></linearGradient></defs>';
    inner += svgText(44, 280, '全周期团队总编制', 12, '#3730A3', 'start', 700);
    inner += svgText(178, 280, (total || '—') + ' 人（含现场执行、志愿者与安保配套）', 12.5, p, 'start', 800);
    inner += svgText(856, 280, '六阶段：' + (Array.isArray(org.phases) && org.phases.length ? org.phases.join(' / ') : '筹备期 / 招商期 / 预热期 / 搭建期 / 活动日 / 复盘期'), 10.5, '#475569', 'end', 500);
    // 阶段节点
    var phases = ['筹备期', '招商期', '预热期', '搭建期', '活动日', '复盘期'];
    for (var k = 0; k < phases.length; k++) {
      var px = 110 + k * 136;
      inner += '<circle cx="' + px + '" cy="336" r="15" fill="' + (k === 4 ? a : '#FFFFFF') + '" stroke="' + p + '" stroke-width="1.8"/>';
      inner += svgText(px, 340, String(k + 1), 11, k === 4 ? '#FFFFFF' : p, 'middle', 700);
      inner += svgText(px, 366, phases[k], 10.5, '#475569', 'middle', 500);
      if (k < phases.length - 1) inner += '<line x1="' + (px + 15) + '" y1="336" x2="' + (px + 121) + '" y2="336" stroke="' + '#C7D2FE' + '" stroke-width="2"/>';
    }
    box.innerHTML = svgEl('diagram-org', inner, '组织架构 SVG');
  }
  function renderDiagramGantt() {
    var box = document.getElementById('diagram-gantt');
    if (!box) return;
    var pal = getPalette();
    var p = pal.primary || '#4F46E5', s = pal.secondary || '#7C3AED', a = pal.accent || '#06B6D4';
    var phases = (state && state.proposal && state.proposal.schedule && Array.isArray(state.proposal.schedule.phases)) ? state.proposal.schedule.phases.slice(0, 6) : [];
    var fallback = [
      { name: '筹备期', startDate: '2027-02-01', endDate: '2027-02-28' },
      { name: '招商期', startDate: '2027-02-15', endDate: '2027-03-25' },
      { name: '预热期', startDate: '2027-03-01', endDate: '2027-04-16' },
      { name: '搭建期', startDate: '2027-04-14', endDate: '2027-04-16' },
      { name: '活动日', startDate: '2027-04-17', endDate: '2027-04-17' },
      { name: '复盘期', startDate: '2027-04-18', endDate: '2027-04-30' }
    ];
    while (phases.length < 6) phases.push(fallback[phases.length]);
    var times = phases.map(function (ph) { return [Date.parse(ph.startDate), Date.parse(ph.endDate)]; });
    var valid = times.every(function (t) { return isFinite(t[0]) && isFinite(t[1]); });
    if (!valid) {

      times = fallback.map(function (ph) { return [Date.parse(ph.startDate), Date.parse(ph.endDate)]; });
      phases = fallback;
    }
    var minT = Math.min.apply(null, times.map(function (t) { return t[0]; }));
    var maxT = Math.max.apply(null, times.map(function (t) { return t[1]; }));
    var span = Math.max(1, maxT - minT + 86400000);
    var chartX = 150, chartW = 700, chartY = 78, rowH = 42;
    var inner = '<defs><linearGradient id="pf-gantt-bar" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="' + p + '"/><stop offset="100%" stop-color="' + s + '"/></linearGradient></defs>';
    inner += '<rect x="8" y="8" width="884" height="364" rx="14" fill="#FBFBFF" stroke="#DDE3F5" stroke-width="1.5"/>';
    inner += svgText(24, 34, '全流程排期甘特图（相对活动日倒排）', 15, '#1E2235', 'start', 700);
    // 网格与日期刻度
    for (var g = 0; g <= 6; g++) {
      var gx = chartX + (chartW / 6) * g;
      inner += '<line x1="' + gx + '" y1="' + (chartY - 8) + '" x2="' + gx + '" y2="' + (chartY + rowH * 6 + 6) + '" stroke="#E8ECF8" stroke-width="1"/>';
      var gt = new Date(minT + (span / 6) * g);
      inner += svgText(gx, chartY - 14, (gt.getMonth() + 1) + '/' + gt.getDate(), 9.5, '#94A3B8', 'middle', 500);
    }
    var barColors = [p, s, a, '#0891B2', '#D97706', '#334155'];
    for (var r = 0; r < 6; r++) {
      var ry = chartY + r * rowH;
      inner += '<rect x="24" y="' + (ry + 5) + '" width="118" height="28" rx="7" fill="#FFFFFF" stroke="#E5EAF7" stroke-width="1"/>';
      inner += svgText(34, ry + 24, truncate(phases[r].name || ('阶段 ' + (r + 1)), 7), 11.5, '#1E2235', 'start', 700);
      var bx0 = chartX + ((times[r][0] - minT) / span) * chartW;
      var bw = Math.max(14, ((times[r][1] - times[r][0] + 86400000) / span) * chartW);
      var days = Math.max(1, Math.round((times[r][1] - times[r][0]) / 86400000) + 1);
      inner += '<rect x="' + bx0.toFixed(1) + '" y="' + (ry + 4) + '" width="' + bw.toFixed(1) + '" height="30" rx="8" fill="' + barColors[r] + '" opacity="0.92"/>';
      inner += svgText(Math.min(bx0 + bw / 2, 880), ry + 24, days + ' 天', 10.5, '#FFFFFF', 'middle', 700);
      inner += '<circle cx="' + (bx0 + bw).toFixed(1) + '" cy="' + (ry + 19) + '" r="4.5" fill="#FFFFFF" stroke="' + barColors[r] + '" stroke-width="2"/>';
      var ms = (Array.isArray(phases[r].milestones) && phases[r].milestones.length) ? String(phases[r].milestones[0]) : '';
      if (ms) inner += svgText(Math.min(bx0 + bw + 12, 770), ry + 23, truncate(ms, 14), 9.5, '#64748B', 'start', 400);
    }
    // 活动日里程碑菱形与轴线
    var actT = times[4] ? times[4][0] : maxT;
    var actX = chartX + ((actT - minT) / span) * chartW;
    inner += '<line x1="' + actX.toFixed(1) + '" y1="' + (chartY - 6) + '" x2="' + actX.toFixed(1) + '" y2="' + (chartY + rowH * 6 + 8) + '" stroke="#DC2626" stroke-width="1.6" stroke-dasharray="5 4"/>';
    inner += '<polygon points="' + actX.toFixed(1) + ',' + (chartY - 14) + ' ' + (actX + 9).toFixed(1) + ',' + (chartY - 5) + ' ' + actX.toFixed(1) + ',' + (chartY + 4) + ' ' + (actX - 9).toFixed(1) + ',' + (chartY - 5) + '" fill="#DC2626"/>';
    inner += svgText(Math.min(actX + 14, 820), 60, '活动日 ' + ((state && state.brief && state.brief.eventDate) || ''), 10, '#DC2626', 'start', 700);
    inner += svgText(24, 364, '数据来源：proposal.schedule.phases（相对活动日倒排，日期为规划建议，以馆方档期与报批确认为准）', 10, '#64748B', 'start', 400);
    box.innerHTML = svgEl('diagram-gantt', inner, '排期甘特图 SVG');
  }
  function renderDiagramBudget() {
    var box = document.getElementById('diagram-budget');
    if (!box) return;
    var pal = getPalette();
    var p = pal.primary || '#4F46E5', s = pal.secondary || '#7C3AED', a = pal.accent || '#06B6D4';
    var items = (state && Array.isArray(state.budgetItems) ? state.budgetItems : []).slice().sort(function (x, y) { return (Number(y.amountWan) || 0) - (Number(x.amountWan) || 0); }).slice(0, 8);
    var total = Number(state && state.brief && state.brief.budgetTotalWan) || sumAmounts(items) || 1;
    var maxAmt = Math.max.apply(null, items.map(function (it) { return Number(it.amountWan) || 0; }).concat([1]));
    var inner = '<rect x="8" y="8" width="884" height="364" rx="14" fill="#FFFFFF" stroke="#DDE3F5" stroke-width="1.5"/>';
    inner += svgText(24, 34, '预算结构占比 TOP 8（万元 · 占总额比例）', 15, '#1E2235', 'start', 700);
    inner += svgText(876, 34, '总预算 ' + fmtWan(total) + ' 万元', 11.5, p, 'end', 700);
    var x0 = 196, maxW = 480, y0 = 58, rowH = 38;
    items.forEach(function (it, i) {
      var y = y0 + i * rowH;
      var amt = Number(it.amountWan) || 0;
      var w = Math.max(6, (amt / maxAmt) * maxW);
      var pct = (amt / total * 100);
      var barColor = i === 0 ? p : (i === 1 ? s : (i === 2 ? a : '#818CF8'));
      inner += '<rect x="24" y="' + y + '" width="160" height="26" rx="6" fill="#F8FAFC" stroke="#E5EAF7" stroke-width="1"/>';
      inner += svgText(34, y + 18, truncate(it.category || ('科目 ' + (i + 1)), 9), 11, '#1E2235', 'start', 600);
      inner += '<rect x="' + x0 + '" y="' + y + '" width="' + maxW + '" height="26" rx="7" fill="#F1F5F9"/>';
      inner += '<rect x="' + x0 + '" y="' + y + '" width="' + w.toFixed(1) + '" height="26" rx="7" fill="' + barColor + '"/>';
      inner += svgText(x0 + w + 10, y + 18, fmtWan(amt) + ' 万 · ' + pct.toFixed(1) + '%', 11, '#334155', 'start', 700);
      inner += svgText(872, y + 18, it.priority || '', 9.5, '#64748B', 'end', 400);
    });
    if (!items.length) inner += svgText(450, 200, '暂无预算分项数据', 14, '#94A3B8', 'middle', 500);
    inner += '<line x1="24" y1="366" x2="876" y2="366" stroke="#E5EAF7" stroke-width="1"/>';
    box.innerHTML = svgEl('diagram-budget', inner, '预算结构占比 SVG');
  }
  function renderDiagramFunnel() {
    var box = document.getElementById('diagram-funnel');
    if (!box) return;
    var pal = getPalette();
    var p = pal.primary || '#4F46E5', s = pal.secondary || '#7C3AED', a = pal.accent || '#06B6D4';
    var people = Number(state && state.brief && state.brief.peopleTotal) || 2000;
    var metrics = (state && state.proposal && state.proposal.communication && Array.isArray(state.proposal.communication.metrics)) ? state.proposal.communication.metrics : [];
    var mt = metrics.map(function (m) { return String(m.target == null ? '' : m.target); });
    var layers = [
      { name: '内容曝光', value: mt[0] || ('≥ ' + (people * 1200).toLocaleString('en-US') + ' 次'), width: 500 },
      { name: '点击互动', value: mt[1] || ('≥ ' + (people * 120).toLocaleString('en-US') + ' 次'), width: 410 },
      { name: '预约报名', value: mt[2] || ('≥ ' + (people * 8).toLocaleString('en-US') + ' 人'), width: 320 },
      { name: '现场到场', value: (people + ' 人'), width: 230 },
      { name: '二次传播', value: mt[metrics.length - 1] || ('≥ ' + (people * 3).toLocaleString('en-US') + ' 条'), width: 140 }
    ];
    var colors = [p, s, a, '#0891B2', '#0E7490'];
    var cx = 300, topY = 56, layerH = 52, gapY = 10;
    var inner = '<rect x="8" y="8" width="884" height="364" rx="14" fill="#F8FAFF" stroke="#DDE3F5" stroke-width="1.5"/>';
    inner += svgText(24, 34, '传播转化漏斗（曝光 → 到场 → 二次传播）', 15, '#1E2235', 'start', 700);
    for (var i = 0; i < layers.length; i++) {
      var w = layers[i].width, nw = (i < layers.length - 1) ? layers[i + 1].width : Math.max(70, w - 70);
      var y = topY + i * (layerH + gapY);
      var x1 = cx - w / 2, x2 = cx + w / 2, nx1 = cx - nw / 2, nx2 = cx + nw / 2;
      inner += '<polygon points="' + x1 + ',' + y + ' ' + x2 + ',' + y + ' ' + nx2 + ',' + (y + layerH) + ' ' + nx1 + ',' + (y + layerH) + '" fill="' + colors[i] + '" opacity="0.92"/>';
      inner += svgText(cx, y + 31, layers[i].name, 13, '#FFFFFF', 'middle', 800);
      // 右侧指标条
      inner += '<rect x="606" y="' + (y + 8) + '" width="264" height="' + (layerH - 16) + '" rx="8" fill="#FFFFFF" stroke="' + colors[i] + '" stroke-width="1.2"/>';
      inner += '<rect x="606" y="' + (y + 8) + '" width="6" height="' + (layerH - 16) + '" rx="3" fill="' + colors[i] + '"/>';
      inner += svgText(622, y + 32, layers[i].value, 12, '#1E2235', 'start', 700);
      inner += svgText(858, y + 32, ['曝光层', '互动层', '转化层', '到场层', '裂变层'][i], 10.5, colors[i], 'end', 600);
      if (i < layers.length - 1) {
        inner += '<line x1="' + cx + '" y1="' + (y + layerH) + '" x2="' + cx + '" y2="' + (y + layerH + gapY) + '" stroke="#94A3B8" stroke-width="1.5"/>';
      }
    }
    inner += svgText(24, 364, '注：各层目标值为规划口径（详见传播指标测算假设），曝光/点击为多平台累计去重口径', 10, '#64748B', 'start', 400);
    box.innerHTML = svgEl('diagram-funnel', inner, '传播转化漏斗 SVG');
  }
  function renderDiagrams() {
    try { renderDiagramRoute(); } catch (e) { console.error(e); }
    try { renderDiagramOrg(); } catch (e) { console.error(e); }
    try { renderDiagramGantt(); } catch (e) { console.error(e); }
    try { renderDiagramBudget(); } catch (e) { console.error(e); }
    try { renderDiagramFunnel(); } catch (e) { console.error(e); }
  }

  /* ------------------------------------------------------------------ *
   * PPT 创作中心：大纲列表 / 预览 / 页操作 / 导出
   * ------------------------------------------------------------------ */
  function ensurePreviewShell() {
    var prev = document.getElementById('slide-preview');
    if (!prev) return null;
    if (!prev.querySelector('#slide-preview-title') || !prev.querySelector('#slide-preview-body')) {
      prev.innerHTML =
        '<div class="ppt-slide-topbar"></div>' +
        '<div class="ppt-slide-inner">' +
          '<div class="ppt-slide-section-tag"><span class="ppt-section-pill">封面</span><span class="ppt-section-line"></span></div>' +
          '<h2 id="slide-preview-title" class="slide-preview-title"></h2>' +
          '<div id="slide-preview-body" class="slide-preview-body"></div>' +
        '</div>' +
        '<div class="ppt-slide-footer">' +
          '<span class="ppt-footer-brand">创策工场 · 活动营销 AI 提案流水线</span>' +
          '<span class="ppt-footer-note">AI 概念效果图 · 非实景照片</span>' +
          '<span class="ppt-footer-page">01</span>' +
        '</div>';
    }
    return prev;
  }
  function renderPptMeta() {
    var el = document.getElementById('ppt-meta-info');
    if (!el) return;
    var n = Array.isArray(state && state.slides) ? state.slides.length : 0;
    el.innerHTML = '<span class="ppt-meta-count">共 ' + n + ' 页</span>' +
      '<span class="ppt-meta-divider">·</span>' +
      '<span>原生可编辑 PPTX</span>';
  }
  function renderPptList() {
    var box = document.getElementById('ppt-slide-list');
    if (!box) return;
    var slides = (state && Array.isArray(state.slides)) ? state.slides : [];
    var cur = state ? state.currentSlideIdx : 0;
    box.innerHTML = slides.map(function (s, i) {
      return '<div class="ppt-slide-item' + (i === cur ? ' is-active' : '') + '" data-slide-index="' + i + '" role="option" aria-selected="' + (i === cur ? 'true' : 'false') + '">' +
        '<span class="ppt-slide-index slide-num-badge" style="flex:0 0 auto;min-width:24px;height:20px;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;background:#E2E8F0;color:#475569;font-size:10.5px;font-weight:700;padding:0 5px">' + pad2(i + 1) + '</span>' +
        '<span class="ppt-slide-item-title">' + esc(s && s.title ? s.title : ('第 ' + (i + 1) + ' 页')) + '</span>' +
      '</div>';
    }).join('');
    var act = box.querySelector('.ppt-slide-item.is-active');
    if (act && act.scrollIntoView) { try { act.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
  }
  function renderPptPreview() {
    var prev = ensurePreviewShell();
    if (!prev || !state) return;
    var pal = getPalette();
    prev.style.setProperty('--ppt-primary', pal.primary || '#4F46E5');
    var slides = Array.isArray(state.slides) ? state.slides : [];
    var idx = Math.max(0, Math.min(state.currentSlideIdx || 0, Math.max(0, slides.length - 1)));
    var s = slides[idx] || { title: '暂无幻灯片', section: '', subtitle: '', bullets: [] };
    var pill = prev.querySelector('.ppt-section-pill');
    if (pill) pill.textContent = s.section || '内容页';
    var titleEl = prev.querySelector('#slide-preview-title');
    if (titleEl) titleEl.textContent = s.title || '';
    var bodyEl = prev.querySelector('#slide-preview-body');
    if (bodyEl) {
      var html = '';
      if (s.subtitle) html += '<p class="slide-preview-lead">' + esc(s.subtitle) + '</p>';
      if (Array.isArray(s.kpis) && s.kpis.length) {
        html += '<div class="ppt-preview-cards">' + s.kpis.slice(0, 3).map(function (k) {
          return '<div class="ppt-preview-card"><strong>' + esc(k && k.value != null ? k.value : '') + '</strong><span>' + esc(k && k.label ? k.label : '') + '</span></div>';
        }).join('') + '</div>';
      }
      if (Array.isArray(s.bullets) && s.bullets.length) {
        html += '<ul>' + s.bullets.slice(0, 6).map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>';
      }
      if (s.table && Array.isArray(s.table.rows) && s.table.rows.length) {
        var headers = Array.isArray(s.table.headers) ? s.table.headers.slice(0, 6) : [];
        html += '<table style="width:100%;margin-top:6px;border-collapse:collapse">' +
          (headers.length ? '<thead><tr>' + headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead>' : '') +
          '<tbody>' + s.table.rows.slice(0, 4).map(function (row) {
            return '<tr>' + (Array.isArray(row) ? row : [row]).slice(0, 6).map(function (c) { return '<td>' + esc(fmtCell(c)) + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody></table>';
      }
      if (s.image) {
        html += '<div style="margin-top:6px;display:flex;align-items:center;gap:8px">' +
          '<img src="' + esc(s.image) + '" alt="AI 概念效果图" style="max-height:84px;max-width:44%;border-radius:6px;object-fit:contain;border:1px solid #E5EAF7;background:#fff">' +
          '<span style="font-size:10.5px;color:#0E7490">' + esc(s.visualNote || 'AI 概念效果图 · 非实景照片') + '</span></div>';
      }
      if (!html) html = '<p class="slide-preview-lead">' + esc(indexFallbackText(s)) + '</p>';
      bodyEl.innerHTML = html;
    }
    var footerPage = prev.querySelector('.ppt-footer-page');
    if (footerPage) footerPage.textContent = pad2(idx + 1);
  }
  function indexFallbackText(s) {
    return (s && (s.subtitle || s.notes || s.title)) ? String(s.subtitle || s.notes || s.title) : '';
  }
  function reindexSlides() {
    if (!state || !Array.isArray(state.slides)) return;
    state.slides.forEach(function (s, i) { if (s) s.index = i + 1; });
  }
  function renderPptAll() {
    clampSlideIdx();
    renderPptMeta();
    renderPptList();
    renderPptPreview();
    renderDeliveryMatrix();
  }
  function setSlideIndex(idx) {
    if (!state || !Array.isArray(state.slides) || !state.slides.length) return;
    var i = Math.max(0, Math.min(Number(idx) || 0, state.slides.length - 1));
    state.currentSlideIdx = i;
    renderPptList();
    renderPptPreview();
    saveState();
  }
  function addSlide() {
    if (!state || !Array.isArray(state.slides)) return;
    var cur = state.slides[state.currentSlideIdx] || {};
    var pal = getPalette();
    var newSlide = deepClone(cur) || {};
    newSlide.id = 'custom-' + Date.now();
    newSlide.section = '增补内容';
    newSlide.layout = 'content';
    newSlide.title = truncate(String(cur.title || '新增内容页'), 20) + '（增补）';
    newSlide.subtitle = cur.subtitle || '人工增补页 · 可在导出 PPTX 中直接编辑';
    newSlide.bullets = Array.isArray(cur.bullets) ? cur.bullets.slice(0, 4).concat(['本页为人工增补内容页，可在 PPTX 中直接编辑文本与表格']) : ['本页为人工增补内容页，可在 PPTX 中直接编辑文本与表格'];
    newSlide.table = null;
    newSlide.kpis = null;
    newSlide.image = null;
    newSlide.notes = '人工增补页（' + hhmmss(new Date()) + '，' + (ROLE_LABELS[state.role] || state.role) + '）';
    newSlide.themeColor = pal.primary || '#4F46E5';
    newSlide.custom = true;
    var at = state.currentSlideIdx + 1;
    state.slides.splice(at, 0, newSlide);
    reindexSlides();
    state.currentSlideIdx = at;
    addRevision('slide', '新增幻灯片：第 ' + (at + 1) + ' 页「' + newSlide.title + '」（当前共 ' + state.slides.length + ' 页）', '', newSlide.title);
    renderPptAll();
    saveState();
    toast('已新增一页（第 ' + (at + 1) + ' 页）', 'success');
  }
  function removeSlide() {
    if (!state || !Array.isArray(state.slides)) return;
    if (state.slides.length <= 1) { toast('至少需要保留 1 页幻灯片', 'warning'); return; }
    var idx = Math.max(0, Math.min(state.currentSlideIdx, state.slides.length - 1));
    var removed = state.slides.splice(idx, 1)[0];
    reindexSlides();
    if (state.currentSlideIdx >= state.slides.length) state.currentSlideIdx = state.slides.length - 1;
    addRevision('slide', '删除幻灯片：原第 ' + (idx + 1) + ' 页「' + ((removed && removed.title) || '') + '」（当前共 ' + state.slides.length + ' 页）', (removed && removed.title) || '', '');
    renderPptAll();
    saveState();
    toast('已删除第 ' + (idx + 1) + ' 页', 'success');
  }
  function moveSlide(dir) {
    if (!state || !Array.isArray(state.slides)) return;
    var i = state.currentSlideIdx;
    var j = i + (dir < 0 ? -1 : 1);
    if (j < 0 || j >= state.slides.length) { toast('已到边界，无法继续移动', 'warning'); return; }
    var tmp = state.slides[i];
    state.slides[i] = state.slides[j];
    state.slides[j] = tmp;
    state.currentSlideIdx = j;
    reindexSlides();
    addRevision('slide', '移动幻灯片：第 ' + (i + 1) + ' 页「' + ((tmp && tmp.title) || '') + '」' + (dir < 0 ? '上移' : '下移') + '至第 ' + (j + 1) + ' 页', '第 ' + (i + 1) + ' 页', '第 ' + (j + 1) + ' 页');
    renderPptAll();
    saveState();
  }

  /* 本地图片 → base64 dataURL（fetch 优先，file:// 下回退 canvas） */
  function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(new Error('read failed')); };
      fr.readAsDataURL(file);
    });
  }
  function imageToDataURLByCanvas(path) {
    return new Promise(function (resolve) {
      try {
        var img = new Image();
        img.onload = function () {
          try {
            var cv = document.createElement('canvas');
            cv.width = 1600; cv.height = 900;
            var ctx = cv.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, cv.width, cv.height);
            ctx.drawImage(img, 0, 0, cv.width, cv.height);
            resolve(cv.toDataURL('image/png'));
          } catch (e) { resolve(null); }
        };
        img.onerror = function () { resolve(null); };
        img.src = path;
      } catch (e) { resolve(null); }
    });
  }
  function loadOneImageBase64(file) {
    var api = PF.ppt && PF.ppt.imagesBase64For ? PF.ppt.imagesBase64For : null;
    if (typeof api === 'function') {
      return Promise.resolve().then(function () { return api([file]); }).then(function (map) { return map && map[file] ? map[file] : null; }).catch(function () { return null; });
    }
    return fetch(file, { cache: 'force-cache' })
      .then(function (resp) {
        if (!resp || !resp.ok) throw new Error('fetch status ' + (resp && resp.status));
        return resp.blob();
      })
      .then(function (blob) { return readFileAsDataURL(blob); })
      .catch(function () { return imageToDataURLByCanvas(file); })
      .catch(function () { return null; });
  }
  function loadImagesBase64() {
    if (__imagesCache) return Promise.resolve(__imagesCache);
    var visuals = getVisuals();
    if (!visuals.length) { __imagesCache = {}; return Promise.resolve(__imagesCache); }
    var map = {};
    return Promise.all(visuals.map(function (v) {
      if (!v || !v.file) return Promise.resolve();
      var embedFile = v.file.replace('assets/visuals/', 'assets/visuals/embed/').replace(/\.png$/i, '.jpg');
      return loadOneImageBase64(embedFile).then(function (dataUrl) {
        if (dataUrl && /^data:image\//.test(dataUrl)) { map[v.file] = dataUrl; return; }
        return loadOneImageBase64(v.file).then(function (fallbackUrl) {
          if (fallbackUrl && /^data:image\//.test(fallbackUrl)) map[v.file] = fallbackUrl;
        });
      }).catch(function () {
        return loadOneImageBase64(v.file).then(function (fallbackUrl) {
          if (fallbackUrl && /^data:image\//.test(fallbackUrl)) map[v.file] = fallbackUrl;
        }).catch(function () {});
      });
    })).then(function () {
      __imagesCache = map;
      return map;
    });
  }
  function buildExportFileName(ext) {
    var name = (state.brief && state.brief.title) || ((state.proposal && state.proposal.meta && state.proposal.meta.projectName) || '活动方案');
    return '创策工场-' + sanitizeFilename(name) + '-提案.' + ext;
  }
  function exportPptx() {
    if (!state || !state.proposal) { toast('尚未生成提案', 'warning'); return Promise.resolve(); }
    if (!PF.ppt || typeof PF.ppt.downloadPptx !== 'function') {
      toast('PPT 导出模块未加载（assets/ppt-builder.js 缺失）', 'error');
      return Promise.resolve();
    }
    toast('正在生成 PPTX…', 'info');
    syncBudgetIntoProposal();
    var proposal = buildExportProposal();
    var slides = state.slides;
    var filename = buildExportFileName('pptx');
    return loadImagesBase64().then(function (imagesBase64) {
      return PF.ppt.downloadPptx(proposal, imagesBase64, filename, slides);
    }).then(function () {
      addRevision('export', '导出原生可编辑 PPTX：「' + filename + '」（共 ' + (slides ? slides.length : 0) + ' 页，含 AI 概念效果图）');
      toast('PPTX 已导出（原生可编辑）', 'success');
    }).catch(function (err) {
      console.error(err);
      toast('PPTX 导出失败：' + ((err && err.message) || err), 'error');
    });
  }

  /* ------------------------------------------------------------------ *
   * 交付与验收：对照矩阵
   * ------------------------------------------------------------------ */
  function getMatrixRows() {
    if (!state || !state.proposal) return [];
    var rows = [];
    try {
      rows = PF.pipeline.buildAcceptanceMatrix(state.proposal) || [];
    } catch (e) { console.error(e); rows = []; }
    rows = deepClone(rows);
    var anchors = state.matrixAnchors || null;
    var slides = Array.isArray(state.slides) ? state.slides : [];
    var maxPage = Math.max(1, slides.length);
    rows.forEach(function (row) {
      var refs = Array.isArray(row.slideRefs) ? row.slideRefs.slice() : [];
      if (anchors && anchors[String(row.code)]) {
        var mapped = [];
        anchors[String(row.code)].forEach(function (title) {
          for (var i = 0; i < slides.length; i++) {
            if (String(slides[i].title || '') === title) { mapped.push(i + 1); return; }
          }
        });
        if (mapped.length) refs = mapped;
      }
      refs = refs.map(function (n) { return Math.max(1, Math.min(maxPage, Number(n) || 1)); });
      row.slideRefs = refs.length ? refs : [1];
      if (typeof row.deliverable === 'string') {
        var sorted = row.slideRefs.slice().sort(function (x, y) { return x - y; });
        var segs = [], ii = 0;
        while (ii < sorted.length) {
          var jj = ii;
          while (jj + 1 < sorted.length && sorted[jj + 1] === sorted[jj] + 1) jj += 1;
          segs.push(jj > ii ? (sorted[ii] + '–' + sorted[jj]) : String(sorted[ii]));
          ii = jj + 1;
        }
        var refText = segs.join('、');
        if (String(row.code || '') === 'e1') {
          row.deliverable = row.deliverable.replace(/PPT 全稿文字（重点见第 [0-9–、]+ 页）/, 'PPT 全稿文字（重点见第 ' + refText + ' 页）');
        } else {
          row.deliverable = row.deliverable.replace(/^PPT 第 [0-9–、]+ 页/, 'PPT 第 ' + refText + ' 页');
        }
      }
    });
    return rows;
  }
  function renderDeliveryMatrix() {
    var wrap = document.getElementById('acceptance-matrix');
    if (!wrap) return;
    var rows = getMatrixRows();
    var table = wrap.tagName === 'TABLE' ? wrap : wrap.querySelector('table');
    if (!table) {
      wrap.innerHTML = '<table></table>';
      table = wrap.querySelector('table');
    }
    var head = '<thead><tr><th>编号</th><th>类型</th><th>任务书要求</th><th>原型位置</th><th>PPT 页码</th><th>交付物形态</th><th>状态</th></tr></thead>';
    var body = '<tbody>' + rows.map(function (r) {
      var refs = (r.slideRefs || []).map(function (n) { return 'P' + pad2(n); }).join('、');
      var status = r.status || '已覆盖';
      return '<tr data-code="' + esc(r.code || '') + '" data-type="' + esc(r.type || '') + '">' +
        '<td><strong>' + esc(r.code || '') + '</strong></td>' +
        '<td>' + esc(r.type || '') + '</td>' +
        '<td>' + esc(r.requirement || '') + '</td>' +
        '<td>' + esc(r.prototypeLocation || '') + '</td>' +
        '<td>' + esc(refs || 'P01') + '</td>' +
        '<td>' + esc(r.deliverable || '') + '</td>' +
        '<td><span class="badge badge-approved">' + esc(status) + '</span></td>' +
      '</tr>';
    }).join('') + '</tbody>';
    table.innerHTML = head + body;
  }

  /* ------------------------------------------------------------------ *
   * 创意方向切换（保留用户预算调整，联动色板 / 文案 / PPT / 交付）
   * ------------------------------------------------------------------ */
  function dirNameById(dirs, id) {
    for (var i = 0; i < dirs.length; i++) if (String(dirs[i].id) === String(id)) return dirs[i].name || String(id);
    return String(id || '');
  }
  function switchDirection(id) {
    if (!state || !id) return;
    if (String(id) === String(state.directionId)) { renderDirectionCards(); return; }
    var dirsBefore = asArray(state.proposal && state.proposal.directions);
    var beforeName = dirNameById(dirsBefore, state.directionId) || (state.proposal && state.proposal.direction && state.proposal.direction.name) || '';
    var keepBudget = deepClone(state.budgetItems) || [];
    var totalWan = Number(state.brief && state.brief.budgetTotalWan) || 0;
    var newProposal;
    try {
      newProposal = PF.pipeline.generateProposal(deepClone(state.brief || {}), id);
    } catch (e) { handleErr(e); return; }
    if (!newProposal) return;
    if (newProposal.brief) newProposal.brief.budgetTotalWan = totalWan || newProposal.brief.budgetTotalWan;
    if (state.brief) state.brief.budgetTotalWan = totalWan || state.brief.budgetTotalWan;
    state.proposal = newProposal;
    state.directionId = (newProposal.meta && newProposal.meta.directionId) || (newProposal.direction && newProposal.direction.id) || id;
    if (keepBudget.length) state.budgetItems = keepBudget;
    else state.budgetItems = deepClone((newProposal.budget && newProposal.budget.items) || []);
    syncBudgetIntoProposal();
    var afterName = (newProposal.direction && newProposal.direction.name) || dirNameById(asArray(newProposal.directions), state.directionId) || state.directionId;
    runConsistency();
    runRubric();
    try {
      state.slides = PF.pipeline.generateSlides(state.proposal) || [];
      reconcileSlidesWithModules(state.slides, state.proposal);
    } catch (e) { console.error(e); }
    state.currentSlideIdx = 0;
    rebuildMatrixAnchors();
    renderAll();
    addRevision('direction', '切换创意方向：「' + beforeName + '」 → 「' + afterName + '」，联动更新色板 / 文案 / 预算配平 / PPT 主题色', beforeName, afterName);
    toast('已切换创意方向：' + afterName, 'success');
  }

  /* ------------------------------------------------------------------ *
   * 模块切换与保存（联动 Markdown / 勾稽 / Rubric / PPT 大纲）
   * ------------------------------------------------------------------ */
  function switchModule(id) {
    if (!state || !id) return;
    state.activeModule = id;
    renderModuleTabs();
    renderModuleEditor(true);
    saveState();
  }
  function saveModuleEdit() {
    if (!state || !state.proposal) return;
    var mod = getActiveModule();
    if (!mod) return;
    var ta = document.getElementById('module-textarea');
    if (!ta) return;
    var val = String(ta.value || '');
    var before = mod.customNote || '';
    var blocks = moduleBlocks(mod, state.proposal);
    mod.blocks = blocks;
    var found = -1;
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i] && blocks[i].heading === CUSTOM_HEADING) { found = i; break; }
    }
    var customBlock = { type: 'text', heading: CUSTOM_HEADING, text: val };
    if (found >= 0) blocks[found] = customBlock; else blocks.push(customBlock);
    mod.customNote = val;
    refreshAfterContentChange({ regenerateSlides: true });
    renderModuleTabs();
    renderModuleEditor(true);
    renderConsistency();
    renderRubric();
    renderRundown();
    renderPptAll();
    renderOverviewKpis();
    addRevision('module', '保存模块「' + (mod.num ? mod.num + ' ' : '') + (mod.title || mod.id) + '」人工修订（' + val.length + ' 字符），并重新校验勾稽、Rubric 与 PPT 大纲',
      before ? truncate(before, 80) : '（默认生成文本）', truncate(val, 140));
    toast('已保存并重新校验', 'success');
  }

  /* ------------------------------------------------------------------ *
   * 全量渲染
   * ------------------------------------------------------------------ */
  function renderAll() {
    if (!state) return;
    renderBriefSummary();
    renderOverviewKpis();
    renderStructureOptions();
    renderDirectionCards();
    renderStructureCompare();
    renderModuleTabs();
    renderModuleEditor(true);
    renderBudget();
    renderRundown();
    renderConsistency();
    renderRubric();
    renderPaletteSwatches();
    renderSceneFilters();
    renderVisualGallery();
    renderSelectedVisualPanel();
    renderDiagrams();
    clampSlideIdx();
    renderPptMeta();
    renderPptList();
    renderPptPreview();
    renderDeliveryMatrix();
    renderRevisions();
    renderRole();
    renderGate();
    renderStageTimings();
    renderTimingReport();
    updateTimerButtonLabel();
    updateTimerDisplay();
  }

  /* ------------------------------------------------------------------ *
   * 事件绑定（一次性绑定，动态区域用事件委托）
   * ------------------------------------------------------------------ */
  function bindEvents() {
    // 主导航与快捷跳转
    var navBtns = document.querySelectorAll('#main-nav [data-view]');
    for (var i = 0; i < navBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { switchView(btn.getAttribute('data-view')); });
      })(navBtns[i]);
    }
    on('btn-goto-copy', 'click', function () { switchView('copy'); });
    on('btn-goto-visual', 'click', function () { switchView('visual'); });
    on('btn-goto-ppt', 'click', function () { switchView('ppt'); });

    // 角色切换
    var roleBtns = document.querySelectorAll('#role-switcher [data-role]');
    for (var r = 0; r < roleBtns.length; r++) {
      (function (btn) {
        btn.addEventListener('click', function () { setRole(btn.getAttribute('data-role')); });
      })(roleBtns[r]);
    }

    // 门禁
    var chipBtns = document.querySelectorAll('#gate-bar [data-gate-step]');
    for (var c = 0; c < chipBtns.length; c++) {
      (function (btn) {
        btn.addEventListener('click', function () { setActiveGateStep(btn.getAttribute('data-gate-step')); });
      })(chipBtns[c]);
    }
    on('btn-gate-submit', 'click', gateSubmit);
    on('btn-gate-approve', 'click', gateApprove);
    on('btn-gate-reject', 'click', gateReject);

    // Brief 与流水线
    on('btn-load-demo', 'click', loadDemoBrief);
    on('btn-load-second', 'click', loadSecondBrief);
    on('btn-import-brief', 'click', function () {
      var inp = document.getElementById('input-brief-file');
      if (inp) { try { inp.value = ''; } catch (e) { /* ignore */ } inp.click(); }
    });
    on('input-brief-file', 'change', function (e) {
      var input = e && e.target ? e.target : document.getElementById('input-brief-file');
      if (!input || !input.files || !input.files.length) return;
      var file = input.files[0];
      return handleBriefFile(file).then(function () {
        try { input.value = ''; } catch (err) { /* ignore */ }
      });
    });
    on('btn-run-pipeline', 'click', runPipelineFromUI);

    // 计时器
    on('btn-timer-toggle', 'click', toggleTimer);
    on('btn-timer-reset', 'click', resetTimer);

    // 方向卡 / 模块 tabs（委托）
    var dc = document.getElementById('direction-cards');
    if (dc) {
      dc.addEventListener('click', function (e) {
        var card = e.target && e.target.closest ? e.target.closest('.direction-card') : null;
        if (card) switchDirection(card.getAttribute('data-direction-id'));
      });
    }
    var mt = document.getElementById('module-tabs');
    if (mt) {
      mt.addEventListener('click', function (e) {
        var tab = e.target && e.target.closest ? e.target.closest('[data-module]') : null;
        if (tab) switchModule(tab.getAttribute('data-module'));
      });
    }
    on('btn-save-module', 'click', saveModuleEdit);

    // 预算面板
    var bt = document.getElementById('budget-table');
    if (bt) {
      bt.addEventListener('input', function (e) {
        var t = e.target;
        if (t && t.classList && t.classList.contains('budget-amount-input')) {
          handleBudgetAmountInput(t);
        }
      });
      bt.addEventListener('change', function (e) {
        var t = e.target;
        if (t && t.classList && t.classList.contains('budget-amount-input')) {
          handleBudgetAmountInput(t);
          flushBudgetCommit();
        }
      });
    }
    on('budget-total-input', 'change', handleBudgetTotalChange);
    var totalInp = document.getElementById('budget-total-input');
    if (totalInp) {
      totalInp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); handleBudgetTotalChange(); }
      });
    }
    var tierBtns = document.querySelectorAll('[data-tier]');
    for (var t2 = 0; t2 < tierBtns.length; t2++) {
      (function (btn) {
        btn.addEventListener('click', function () { applyTier(btn.getAttribute('data-tier')); });
      })(tierBtns[t2]);
    }

    // 视觉中心
    var sfBtns = document.querySelectorAll('[data-scene-filter]');
    for (var sf = 0; sf < sfBtns.length; sf++) {
      (function (btn) {
        btn.addEventListener('click', function () { setSceneFilter(btn.getAttribute('data-scene-filter')); });
      })(sfBtns[sf]);
    }
    var vg = document.getElementById('visual-gallery');
    if (vg) {
      vg.addEventListener('click', function (e) {
        var card = e.target && e.target.closest ? e.target.closest('.visual-card') : null;
        if (card) selectVisual(card.getAttribute('data-visual-id'));
      });
    }
    on('btn-apply-prompt', 'click', applyVisualPrompt);

    // PPT 中心
    var pl = document.getElementById('ppt-slide-list');
    if (pl) {
      pl.addEventListener('click', function (e) {
        var item = e.target && e.target.closest ? e.target.closest('.ppt-slide-item') : null;
        if (item) setSlideIndex(parseInt(item.getAttribute('data-slide-index'), 10));
      });
    }
    on('btn-add-slide', 'click', addSlide);
    on('btn-remove-slide', 'click', removeSlide);
    on('btn-move-slide-up', 'click', function () { moveSlide(-1); });
    on('btn-move-slide-down', 'click', function () { moveSlide(1); });
    on('btn-export-pptx', 'click', exportPptx);

    // 交付中心
    on('btn-export-json', 'click', exportProjectJson);
    on('btn-import-json', 'click', importProjectJson);
    on('btn-export-markdown', 'click', exportMarkdown);
  }

  /* ------------------------------------------------------------------ *
   * 重置与初始化
   * ------------------------------------------------------------------ */
  function resetAll() {
    stopTimerInterval();
    if (budgetCommitTimer) { clearTimeout(budgetCommitTimer); budgetCommitTimer = null; }
    pendingBudget = null;
    __imagesCache = null;
    clearSavedState();
    state = createInitialState();
    state.briefText = (PF_DATA && PF_DATA.officialBriefText) || '';
    runPipelineInternal(state.briefText, 'auto', { keepDirection: false });
    state.revisions = [];
    state.gates = createInitialState().gates;
    state.role = 'account';
    state.currentSlideIdx = 0;
    state.sceneFilter = 'all';
    state.activeModule = 'm1';
    state.selectedVisualId = 'kv-main';
    state.activeGateStep = 'copy';
    state.visualPrompts = {};
    addRevision('reset', '重置为官方初始演示状态并清空本地缓存（localStorage）');
    switchView('overview');
    renderAll();
    clearSavedState();
    toast('已重置为官方初始演示状态', 'success');
    return true;
  }

  function mountTestHooks() {
    if (hooksMounted) return;
    hooksMounted = true;
    var hooks = {
      appVersion: APP_VERSION,
      getState: function () { return deepClone(state); },
      runFullPipeline: function (input) {
        var text;
        if (input === 'official') text = (PF_DATA && PF_DATA.officialBriefText) || '';
        else if (input === 'second') text = (PF_DATA && PF_DATA.secondBriefText) || '';
        else if (typeof input === 'string') text = input;
        else if (input && typeof input === 'object') text = input.rawText || input.text || input.briefText || '';
        if (!text || !String(text).trim()) text = state.briefText || '';
        var keepPrompts = state.visualPrompts;
        state.directionId = '';
        var res = runPipelineInternal(String(text), 'auto', { keepDirection: false });
        state.visualPrompts = keepPrompts || state.visualPrompts;
        renderVisualGallery();
        addRevision('pipeline', '测试钩子 runFullPipeline：解析 Brief 并重新生成提案（' + (state.brief.peopleTotal || '') + ' 人 / ' + (state.brief.budgetTotalWan || '') + ' 万元，耗时 ' + res.durationMs.toFixed(1) + ' ms）');
        return { durationMs: Math.max(0.01, Number(res.durationMs) || 0.01), proposal: deepClone(res.proposal) };
      },
      lastPipelineDurationMs: function () { return Number(state && state.lastPipelineMs) || 0; },
      buildPptxBase64: function () {
        if (!state || !state.proposal) return Promise.reject(new Error('尚未生成提案'));
        if (!PF.ppt || typeof PF.ppt.buildPptxBase64 !== 'function') return Promise.reject(new Error('PPT 导出模块未加载'));
        syncBudgetIntoProposal();
        var proposal = buildExportProposal();
        var slides = deepClone(state.slides) || [];
        return loadImagesBase64().then(function (imagesBase64) {
          return PF.ppt.buildPptxBase64(proposal, imagesBase64 || {}, slides);
        });
      },
      switchView: function (viewName) { return switchView(viewName); },
      resetAll: function () { return resetAll(); }
    };
    global.__PF_TEST__ = hooks;
    PF.app = {
      version: APP_VERSION,
      getState: hooks.getState,
      switchView: switchView,
      runFullPipeline: hooks.runFullPipeline,
      resetAll: resetAll,
      toast: toast,
      renderAll: renderAll,
      addRevision: addRevision
    };
  }

  function init() {
    try {
      state = createInitialState();
      var official = (PF_DATA && PF_DATA.officialBriefText) || '';
      state.briefText = official;
      var saved = loadSavedState();
      if (saved) applySavedState(saved);
      if (!state.briefText || !String(state.briefText).trim()) state.briefText = official;
      if (!state.directionId) state.directionId = 'auto';

      if (!PF.core || !PF.pipeline || typeof PF.core.parseBrief !== 'function' || typeof PF.pipeline.generateProposal !== 'function') {
        console.error('核心引擎脚本（core.js / pipeline.js）未加载');
        toast('核心引擎脚本未加载，无法生成提案', 'error');
        mountTestHooks();
        global.__PF_READY = true;
        return;
      }

      var desiredSlideIdx = state.currentSlideIdx || 0;
      var desiredDir = state.directionId || 'auto';
      var savedSlides = (saved && Array.isArray(saved.slides)) ? saved.slides : null;

      // 初始化时自动执行一次完整流水线并记录真实耗时
      runPipelineInternal(state.briefText, desiredDir, {});

      // 若本地缓存的 slides 与当前页数一致，则沿用（保留人工增删改页）
      if (savedSlides && savedSlides.length === state.slides.length && state.slides.length > 0) {
        state.slides = deepClone(savedSlides);
        reindexSlides();
        reconcileSlidesWithModules(state.slides, state.proposal);
      }
      state.currentSlideIdx = Math.max(0, Math.min(desiredSlideIdx, Math.max(0, state.slides.length - 1)));

      // 恢复视觉 Prompt / 门禁 / 修订（applySavedState 已写入，pipeline 未覆盖）
      if (!Array.isArray(state.revisions)) state.revisions = [];
      if (!state.revisions.length) {
        addRevision('init', '初始化流水线：解析 Brief 并生成完整提案（含 ' + (state.slides.length || 0) + ' 页 PPT 大纲，实测耗时 ' + formatMs(state.lastPipelineMs) + '）');
      }
      bindEvents();
      renderAll();
      switchView(state.currentView || 'overview');
      renderAll();
      mountTestHooks();
      saveState();
      global.__PF_READY = true;
    } catch (err) {
      try { console.error(err); } catch (e) { /* ignore */ }
      try { toast('初始化异常：' + ((err && err.message) || err), 'error'); } catch (e2) { /* ignore */ }
      try { if (!global.__PF_TEST__) mountTestHooks(); } catch (e3) { /* ignore */ }
      global.__PF_READY = true;
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
