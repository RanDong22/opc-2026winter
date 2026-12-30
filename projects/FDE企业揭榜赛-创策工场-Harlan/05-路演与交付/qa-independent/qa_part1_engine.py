# -*- coding: utf-8 -*-
"""qa_part1_engine.py — 独立 QA 逻辑层测试（AC-02/03/06/07/08/09/10/11/12/13）
独立编写，不参考任何开发自测断言。输出 qa_part1_result.json。
"""
import json, os, subprocess, sys

QA_DIR = os.path.dirname(os.path.abspath(__file__))
P = os.path.abspath(os.path.join(QA_DIR, "..", ".."))                       # ...-Harlan
PF = os.path.join(P, "04-数据与原型", "pitch-forge")
DOCX = os.path.join(P, "04-数据与原型", "官方输入材料", "测试场景-互联网平台博主粉丝年度大会盛典策划案需求.docx")

def fwd(p): return p.replace("\\", "/")

NODE_JS = r"""
'use strict';
const fs = require('fs');
const vm = require('vm');
const argv = process.argv.slice(2);
const PF = argv[0], DOCX = argv[1];
global.window = global;
vm.runInThisContext(fs.readFileSync(PF + '/data/briefs.js', 'utf8'), { filename: 'briefs.js' });
const core = require(PF + '/assets/core.js');
const pipeline = require(PF + '/assets/pipeline.js');
const DATA = global.PF_DATA;
const R = [];
function rec(id, desc, pass, detail) { R.push({ id, desc, pass: !!pass, detail }); }
function safe(fn) { try { return { ok: true, v: fn() }; } catch (e) { return { ok: false, e: String(e && e.stack || e) }; } }
function zhCount(s) { return (String(s).match(/[\u4e00-\u9fff]/g) || []).length; }
function nonzero(obj, keys) { return keys.filter(k => obj == null || obj[k] === undefined || obj[k] === null || obj[k] === ''); }

// ---------- AC-02 ----------
const b1 = core.parseBrief(DATA.officialBriefText);
rec('AC-02.1', 'parseBrief(official) peopleTotal=2000 & budgetTotalWan=2000', b1.peopleTotal === 2000 && b1.budgetTotalWan === 2000, { peopleTotal: b1.peopleTotal, budgetTotalWan: b1.budgetTotalWan, title: b1.title, dateText: b1.dateText, eventDate: b1.eventDate, industry: b1.industry });
const counts = (b1.audienceGroups || []).map(g => g.count);
rec('AC-02.2', 'audienceGroups 4 组 1000/500/200/300 且合计=2000', b1.audienceGroups && b1.audienceGroups.length === 4 && JSON.stringify(counts) === JSON.stringify([1000, 500, 200, 300]) && counts.reduce((a, b) => a + b, 0) === 2000, { names: (b1.audienceGroups || []).map(g => g.name), counts });
rec('AC-02.3', 'dateText 含 2027 与 4', /2027/.test(b1.dateText) && /4/.test(b1.dateText), b1.dateText);
const semText = ((b1.formTags || []).join(' ') + ' ' + (b1.goals || []).join(' '));
const semMiss = ['市集', '盛典', '互动', '直播'].filter(k => semText.indexOf(k) < 0);
rec('AC-02.4', 'formTags/goals 覆盖 市集/盛典/互动/直播 语义', semMiss.length === 0, { formTags: b1.formTags, goals: b1.goals, missing: semMiss });
rec('AC-02.5', 'requiredModules.length === 9', (b1.requiredModules || []).length === 9, b1.requiredModules);
// docx real file
let docxRes = { ok: false };
try {
  const buf = fs.readFileSync(DOCX);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const txt = core.extractDocxText(ab);
  const bd = core.parseBrief(txt);
  const dc = (bd.audienceGroups || []).map(g => g.count);
  docxRes = { ok: true, textLen: txt.length, head: txt.slice(0, 260), tail: txt.slice(-160), peopleTotal: bd.peopleTotal, budgetTotalWan: bd.budgetTotalWan, groups: bd.audienceGroups && bd.audienceGroups.length, counts: dc, sum: dc.reduce((a, b) => a + b, 0), dateText: bd.dateText, modules: (bd.requiredModules || []).length, title: bd.title };
  rec('AC-02.6', 'extractDocxText(官方原件 docx)→parseBrief: 2000 人/2000 万/4 组合计 2000', bd.peopleTotal === 2000 && bd.budgetTotalWan === 2000 && dc.length === 4 && dc.reduce((a, b) => a + b, 0) === 2000, docxRes);
} catch (e) { docxRes = { ok: false, error: String(e && e.stack || e) }; rec('AC-02.6', 'extractDocxText(官方原件 docx)→parseBrief', false, docxRes); }

// ---------- AC-03 ----------
const b2 = core.parseBrief(DATA.secondBriefText);
rec('AC-03.1', 'parseBrief(second) 800 人 / 800 万', b2.peopleTotal === 800 && b2.budgetTotalWan === 800, { peopleTotal: b2.peopleTotal, budgetTotalWan: b2.budgetTotalWan, title: b2.title, dateText: b2.dateText, groups: (b2.audienceGroups || []).map(g => g.name + ':' + g.count) });
const p1Res = safe(() => pipeline.generateProposal(b1, 'galaxy'));
const p2Res = safe(() => pipeline.generateProposal(b2));
const p1 = p1Res.ok ? p1Res.v : null, p2 = p2Res.ok ? p2Res.v : null;
if (p1 && p2) {
  const d1 = p1.direction || {}, d2 = p2.direction || {};
  const cmp = {
    directionNameDiff: d1.name !== d2.name, n1: d1.name, n2: d2.name,
    sloganDiff: d1.slogan !== d2.slogan, s1: d1.slogan, s2: d2.slogan,
    structureDiff: JSON.stringify((p1.structureOptions || []).map(s => s.name)) !== JSON.stringify((p2.structureOptions || []).map(s => s.name)), st1: (p1.structureOptions || []).map(s => s.name), st2: (p2.structureOptions || []).map(s => s.name),
    budgetWeightsDiff: JSON.stringify((p1.budget.items || []).map(i => i.category + ':' + i.pct)) !== JSON.stringify((p2.budget.items || []).map(i => i.category + ':' + i.pct)), bw1: (p1.budget.items || []).slice(0, 5).map(i => i.category + ':' + i.pct), bw2: (p2.budget.items || []).slice(0, 5).map(i => i.category + ':' + i.pct),
    guestsDiff: JSON.stringify(p1.guests) !== JSON.stringify(p2.guests), g1: (p1.guests.categories || []).map(g => g.name || g.profile).slice(0, 4), g2: (p2.guests.categories || []).map(g => g.name || g.profile).slice(0, 4),
    citiesDiff: JSON.stringify((p1.cities.candidates || []).map(c => c.city + '/' + c.venue)) !== JSON.stringify((p2.cities.candidates || []).map(c => c.city + '/' + c.venue)), c1: (p1.cities.candidates || []).map(c => c.city + '/' + c.venue), c2: (p2.cities.candidates || []).map(c => c.city + '/' + c.venue),
    rundownDiff: JSON.stringify((p1.rundown.items || []).map(i => i.segment)) !== JSON.stringify((p2.rundown.items || []).map(i => i.segment)), r1: (p1.rundown.items || []).map(i => i.segment).slice(0, 6), r2: (p2.rundown.items || []).map(i => i.segment).slice(0, 6)
  };
  const allDiff = cmp.directionNameDiff && cmp.sloganDiff && cmp.structureDiff && cmp.budgetWeightsDiff && cmp.guestsDiff && cmp.citiesDiff && cmp.rundownDiff;
  rec('AC-03.2', '第二 Brief 提案与官方提案：主题名/结构/预算权重/嘉宾/城市场馆/rundown 全部不同', allDiff, cmp);
  const s2 = JSON.stringify(p2);
  const badWords = ['博主粉丝年度盛典', '平台博主荣誉', '星河共鸣', '星河盛典'];
  const badHits = badWords.map(w => ({ w, n: s2.split(w).length - 1 })).filter(x => x.n > 0);
  const fz = [
    ['博主', s2.split('博主').length - 1],
    ['粉丝团', s2.split('粉丝团').length - 1],
    ['新能源', s2.split('新能源').length - 1],
    ['新车', s2.split('新车').length - 1],
    ['车主', s2.split('车主').length - 1],
    ['试驾', s2.split('试驾').length - 1]
  ];
  // sample contexts for 博主
  let ctx = []; let idx = -1; while ((idx = s2.indexOf('博主', idx + 1)) >= 0 && ctx.length < 6) { ctx.push(s2.slice(Math.max(0, idx - 25), idx + 25)); }
  rec('AC-03.3', '第二 Brief 文案贴合汽车语境（新能源/新车/车主/试驾），无「博主粉丝年度盛典/平台博主荣誉/星河」照抄', badHits.length === 0 && fz[2][1] > 0 && fz[3][1] > 0 && fz[4][1] > 0, { badHits, termCounts: fz, blogContexts: ctx });
} else {
  rec('AC-03.2', 'generateProposal 正常运行', false, { p1: p1Res.e, p2: p2Res.e });
}

// ---------- AC-06 ----------
const d1 = core.generateDirections(b1), d2 = core.generateDirections(b2);
function pairDiffs(ds) {
  const out = [];
  for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) {
    const a = ds[i], b = ds[j];
    const dims = {
      name: a.name !== b.name, slogan: a.slogan !== b.slogan, concept: a.concept !== b.concept,
      primary: a.palette.primary !== b.palette.primary, structure: JSON.stringify(a.activityStructure) !== JSON.stringify(b.activityStructure),
      visualStyle: a.visualStyle !== b.visualStyle, spaceTone: a.spaceTone !== b.spaceTone, story: a.story !== b.story
    };
    out.push({ pair: i + '-' + j, diffCount: Object.values(dims).filter(Boolean).length, dims });
  }
  return out;
}
const pd1 = pairDiffs(d1);
const fiveDims = ['name', 'slogan', 'concept', 'palette', 'activityStructure'].length;
const okD1 = d1.length === 3 && pd1.every(x => x.dims.name && x.dims.slogan && x.dims.concept && x.dims.primary && x.dims.structure && x.diffCount >= 5);
rec('AC-06.1', 'generateDirections(official) 返回 3 个方向，name/slogan/concept/palette.primary/activityStructure 互不相同且 ≥5 维显著差异', okD1, { count: d1.length, pairs: pd1, dirs: d1.map(x => ({ id: x.id, name: x.name, slogan: x.slogan, primary: x.palette.primary })) });
rec('AC-06.2', '官方首选方向 id=galaxy / 星河共鸣计划 / #4F46E5 #7C3AED #06B6D4', d1[0] && d1[0].id === 'galaxy' && d1[0].name === '星河共鸣计划' && d1[0].palette.primary === '#4F46E5' && d1[0].palette.secondary === '#7C3AED' && d1[0].palette.accent === '#06B6D4', d1[0] && { id: d1[0].id, name: d1[0].name, palette: d1[0].palette });
const pd2 = pairDiffs(d2);
rec('AC-06.3', '第二 Brief 3 个方向互异且与官方方向名称不同（不照搬星河/博主）', d2.length === 3 && pd2.every(x => x.diffCount >= 5) && d2.every(x => x.name !== '星河共鸣计划' && !/星河/.test(x.name + x.slogan)), { names: d2.map(x => x.name + ' | ' + x.slogan), pairs: pd2 });
const so1 = p1 ? p1.structureOptions : [], so2 = p2 ? p2.structureOptions : [];
const soOk = so1.length === 3 && so1.every(o => Array.isArray(o.pros) && o.pros.length > 0 && Array.isArray(o.cons) && o.cons.length > 0 && o.budgetFit !== undefined && o.budgetFit !== '');
rec('AC-06.4', 'structureOptions 为 3 套且每套含 pros/cons/budgetFit', soOk, { n: so1.length, items: so1.map(o => ({ name: o.name, pros: (o.pros || []).length, cons: (o.cons || []).length, budgetFit: String(o.budgetFit).slice(0, 30) })), secondN: so2.length });

// ---------- AC-07 ----------
if (p1) {
  const js = JSON.stringify(p1);
  const toks = ['【待填写', 'TODO', '待补充', 'Lorem', 'TBD'];
  const tokCounts = {};
  let tokSum = 0;
  toks.forEach(t => { const n = js.split(t).length - 1 + (t === 'Lorem' || t === 'TBD' ? js.split(t.toLowerCase()).length - 1 : 0); tokCounts[t] = n; tokSum += n; });
  rec('AC-07.1', '官方提案 JSON 序列化中 【待填写/TODO/待补充/Lorem/TBD 出现次数均为 0', tokSum === 0, tokCounts);
  const zh = zhCount(js);
  rec('AC-07.2', '提案中文字符总数 ≥ 15,000', zh >= 15000, { zhCount: zh, jsonLen: js.length });
  const md = pipeline.buildMarkdown(p1);
  rec('AC-07.3', 'buildMarkdown(proposal) 长度 ≥ 22,000 字符', md.length >= 22000, { mdLen: md.length, mdHead: md.slice(0, 120) });
  const modTitles = (p1.modules || []).map(m => m.title || '');
  const modKeys = [['活动定位', '创意主题'], ['招募'], ['传播'], ['招商', '赞助'], ['活动形式', '内容'], ['嘉宾'], ['表演'], ['城市', '场馆'], ['接待', '交通']];
  const modMiss = modKeys.map((ks, i) => ({ i: i + 1, title: modTitles[i] || '', ok: modTitles[i] && ks.some(k => modTitles[i].indexOf(k) >= 0) })).filter(x => !x.ok);
  rec('AC-07.4', 'proposal.modules 严格 9 项且标题对应原文 9 大模块', (p1.modules || []).length === 9 && modMiss.length === 0 && (p1.modules || []).every((m, i) => m.id === 'm' + (i + 1)), { titles: modTitles, miss: modMiss });
  const ex = (p1.extraSections || []).map(e => ({ id: e.id, title: e.title }));
  const exText = JSON.stringify(p1.extraSections || []);
  const exOk = (p1.extraSections || []).length >= 3 && /组织/.test(exText) && /预算/.test(exText) && /风险/.test(exText);
  rec('AC-07.5', 'extraSections 覆盖 团队组织架构 / 预算方案 / 风险清单', exOk, ex);
  const zs = p1.zones || [];
  const zFields = ['goal', 'participation', 'queue', 'staffing', 'equipment', 'mediaOutput', 'brandIntegration'];
  let zBad = [];
  zs.forEach((z, i) => zFields.forEach(f => { const v = String(z[f] == null ? '' : z[f]).trim(); if (v.length < 8) zBad.push({ zone: i, field: f, len: v.length, val: v }); }));
  // duplicate check: within a zone all 7 fields same string; and across zones identical field value
  let zDup = [];
  zs.forEach((z, i) => { const set = new Set(zFields.map(f => String(z[f]))); if (set.size < 7) zDup.push({ zone: i, unique: set.size }); });
  zFields.forEach(f => { const set = new Set(zs.map(z => String(z[f]))); if (set.size < zs.length) zDup.push({ field: f, uniqueAcrossZones: set.size }); });
  rec('AC-07.6', 'zones 严格 8 项、7 要素字段均非空且长度 ≥8 字、无重复同一句话', zs.length === 8 && zBad.length === 0 && zDup.length === 0, { n: zs.length, names: zs.map(z => z.name), bad: zBad.slice(0, 8), dup: zDup.slice(0, 8) });
  const rc = p1.recruitment || [];
  const rcGroups = rc.map(r => r.group || '');
  const rcTexts = rc.map(r => JSON.stringify(r));
  const rcJoin = rcTexts.join('\n');
  const has = (k) => rcJoin.indexOf(k) >= 0;
  const rcKeyMiss = [];
  if (!rcGroups.some(g => /博主/.test(g))) rcKeyMiss.push('group:博主');
  if (!rcGroups.some(g => /粉丝/.test(g))) rcKeyMiss.push('group:粉丝');
  if (!rcGroups.some(g => /媒体/.test(g))) rcKeyMiss.push('group:媒体');
  if (!rcGroups.some(g => /客户|合作伙伴/.test(g))) rcKeyMiss.push('group:客户伙伴');
  if (!rcGroups.some(g => /志愿者|工作人员/.test(g))) rcKeyMiss.push('group:志愿者工作人员');
  ['违约'].forEach(k => { if (!has(k)) rcKeyMiss.push('text:' + k); });
  ['防黄牛'].forEach(k => { if (!has(k)) rcKeyMiss.push('text:' + k); });
  ['新闻通稿'].forEach(k => { if (!has(k)) rcKeyMiss.push('text:' + k); });
  ['素材包'].forEach(k => { if (!has(k)) rcKeyMiss.push('text:' + k); });
  rec('AC-07.7', 'recruitment 5 组（博主/粉丝/媒体/客户伙伴/志愿者）+ 违约管理/防黄牛/新闻通稿/素材包', rc.length === 5 && rcKeyMiss.length === 0, { n: rc.length, groups: rcGroups, miss: rcKeyMiss });
} else { rec('AC-07', 'generateProposal 失败', false, p1Res.e); }

// ---------- AC-08 ----------
if (p1) {
  const com = p1.communication || {};
  const phaseRes = ['warmup', 'burst', 'longtail'].map(k => {
    const ph = com[k] || {};
    return { k, period: !!(ph.period && String(ph.period).trim()), theme: !!(ph.theme && String(ph.theme).trim()), actions: (ph.actions || []).length, channels: (ph.channels || []).length, kpis: (ph.kpis || []).length };
  });
  rec('AC-08.1', 'communication warmup/burst/longtail 均含 period/theme 非空、actions≥3、channels≥2、kpis≥2', phaseRes.every(x => x.period && x.theme && x.actions >= 3 && x.channels >= 2 && x.kpis >= 2), phaseRes);
  const mets = com.metrics || [];
  rec('AC-08.2', 'communication.metrics ≥5 且每项有 assumption', mets.length >= 5 && mets.every(m => m.assumption && String(m.assumption).trim().length > 0), { n: mets.length, metrics: mets.map(m => ({ metric: m.metric, target: m.target, hasAssumption: !!m.assumption })) });
  const sp = p1.sponsorship || {};
  const tiers = sp.tiers || [];
  const prices = tiers.map(t => Number(t.priceWan));
  const monoDesc = prices.every((v, i) => i === 0 || v <= prices[i - 1]);
  const monoAsc = prices.every((v, i) => i === 0 || v >= prices[i - 1]);
  const rightsOk = tiers.every(t => Array.isArray(t.rights) && t.rights.length >= 4);
  const spText = JSON.stringify(sp);
  const namingOk = /主舞台冠名/.test(spText);
  const exposureOk = /曝光/.test(spText);
  rec('AC-08.3', 'sponsorship.tiers ≥4 档、价格单调、每档 rights≥4，覆盖主舞台冠名与曝光资源', tiers.length >= 4 && (monoDesc || monoAsc) && rightsOk && namingOk && exposureOk, { n: tiers.length, levels: tiers.map(t => t.level + ':' + t.priceWan), rightsCounts: tiers.map(t => (t.rights || []).length), monoDesc, monoAsc, namingOk, exposureOk });
  const risks = p1.risks || [];
  const rBad = risks.filter(r => nonzero(r, ['trigger', 'prevention', 'emergency', 'owner']).length > 0);
  rec('AC-08.4', 'risks ≥10 且每项含 trigger/prevention/emergency/owner', risks.length >= 10 && rBad.length === 0, { n: risks.length, bad: rBad.length, sample: risks.slice(0, 3).map(r => r.risk + '[' + r.level + ']' + r.owner) });
  rec('AC-08.5', 'approvals ≥6 / suppliers ≥6 / reviewPlan 非空', (p1.approvals || []).length >= 6 && (p1.suppliers || []).length >= 6 && p1.reviewPlan && Object.keys(p1.reviewPlan).length > 0, { approvals: (p1.approvals || []).length, suppliers: (p1.suppliers || []).length, reviewPlanKeys: p1.reviewPlan ? Object.keys(p1.reviewPlan) : null });
  const disc = (p1.guests || {}).disclaimer || '';
  rec('AC-08.6', 'guests.disclaimer 含「拟邀」与「非已确认」', /拟邀/.test(disc) && /非已确认/.test(disc), disc);
  const aw = p1.awards || [];
  rec('AC-08.7', 'awards ≥10 项（含 name/rule/ceremony/trophyDesign）', aw.length >= 10 && aw.every(a => a.name && a.rule && a.ceremony && a.trophyDesign), { n: aw.length, sample: aw.slice(0, 3).map(a => a.name) });
  const pf = p1.performances || [];
  const pfKeys = ['form', 'performers', 'duration', 'stageTech', 'rehearsal', 'copyrightFeeWan', 'safety', 'backup'];
  const pfBad = pf.filter(x => nonzero(x, pfKeys).length > 0);
  rec('AC-08.8', 'performances ≥6 项且 7 要素字段非空', pf.length >= 6 && pfBad.length === 0, { n: pf.length, bad: pfBad.length, firstKeys: pf[0] ? Object.keys(pf[0]) : null, sample: pf.slice(0, 3).map(x => x.name) });
} else { rec('AC-08', 'generateProposal 失败', false, p1Res.e); }

// ---------- AC-09 ----------
if (p1) {
  const ct = p1.cities || {};
  const cs = ct.candidates || [];
  const cKeys = ['capacity', 'clearHeight', 'floorLoad', 'transport', 'hotel', 'approval', 'aprilWeather', 'rentalWan'];
  const cBad = cs.map(c => ({ city: c.city, venue: c.venue, missing: nonzero(c, cKeys) }));
  const sKeys = ['brand', 'transport', 'venue', 'hotel', 'cost', 'appeal'];
  const w = ct.weights || {};
  const wsum = sKeys.reduce((a, k) => a + Number(w[k] || 0), 0);
  const wsCheck = cs.map(c => {
    const manual = sKeys.reduce((a, k) => a + Number(w[k] || 0) * (Number((c.scores || {})[k] || 0)), 0) / (wsum || 1);
    return { venue: c.venue, weightedScore: c.weightedScore, manualRaw: manual, diffRaw: Math.abs(manual - Number(c.weightedScore)), scores: c.scores };
  });
  // also try /10 scale comparison (score may be out of 100 -> weighted could be 0-100 or 0-10)
  const wsCheck10 = cs.map(c => {
    const manual = sKeys.reduce((a, k) => a + Number(w[k] || 0) * (Number((c.scores || {})[k] || 0)), 0) / (wsum || 1) * 10;
    return { venue: c.venue, weightedScore: c.weightedScore, manual10: manual, diff10: Math.abs(manual - Number(c.weightedScore)) };
  });
  const wsOk = cs.every((c, i) => wsCheck[i].diffRaw <= 0.05 || wsCheck10[i].diff10 <= 0.05);
  const venueOk = cs.length === 3 && cs.every(c => /(上海|杭州|成都|广州|北京|深圳)/.test(String(c.city)) && /(会展|展览|博览|体育中心|体育场|中心|馆)/.test(String(c.venue)));
  const spaceNames = ['主会场', '市集', 'VIP', '媒体', '化妆', '道具', '仓储', '车辆'];
  const spBad = cs.map(c => ({ venue: c.venue, n: (c.spaces || []).length, miss: spaceNames.filter(k => !(c.spaces || []).some(s => (s.name || '').indexOf(k) >= 0)) }));
  const confirmNote = /确认/.test(JSON.stringify(ct));
  rec('AC-09.1', 'cities.candidates === 3，真实城市+大型场馆，8 字段齐全', cs.length === 3 && venueOk && cBad.every(x => x.missing.length === 0), { n: cs.length, cities: cs.map(c => c.city + '/' + c.venue), bad: cBad, capacity: cs.map(c => c.capacity), rentalWan: cs.map(c => c.rentalWan), aprilWeather: cs.map(c => c.aprilWeather) });
  rec('AC-09.2', '每候选 6 维 scores + weightedScore 与按 weights 加权结果误差 ≤0.05', cs.every(c => sKeys.every(k => c.scores && c.scores[k] !== undefined && c.scores[k] !== '')) && wsOk, { weights: w, wsum, checks: wsCheck, checks10: wsCheck10 });
  rec('AC-09.3', '8 类配套空间齐全 + 档期需以馆方确认为准说明', spBad.every(x => x.n >= 8 && x.miss.length === 0) && confirmNote, { spBad, confirmNote, scoringNote: ct.scoringNote });
} else { rec('AC-09', 'generateProposal 失败', false, p1Res.e); }

// ---------- AC-10 ----------
function isNum(x) { return typeof x === 'number' && isFinite(x); }
const bd = core.buildBudget(b1, 'standard');
const bdSum = bd.items.reduce((a, i) => a + i.amountWan, 0);
const bdPct = bd.items.reduce((a, i) => a + i.pct, 0);
const pctMismatch = bd.items.filter(i => Math.abs(Number(i.pct) - Math.round(i.amountWan / bd.totalWan * 1000) / 10) > 1e-9);
rec('AC-10.1', 'buildBudget(official,standard): items 10–14 个，ΣamountWan===2000 精确，Σpct===100.0，pct 与 amountWan/total*100 一致', bd.items.length >= 10 && bd.items.length <= 14 && bdSum === 2000 && bd.totalWan === 2000 && Math.abs(bdPct - 100) < 1e-6 && pctMismatch.length === 0, { n: bd.items.length, sum: bdSum, pctSum: bdPct, pctMismatch: pctMismatch.map(i => i.category + ':' + i.amountWan + ':' + i.pct), categories: bd.items.map(i => i.category) });
function rebalTest(label, total, changedVal) {
  let items = JSON.parse(JSON.stringify(bd.items));
  const cid = items[0].id || items[0].category;
  if (changedVal !== undefined) items[0].amountWan = changedVal;
  let out;
  try { out = core.rebalanceBudget(items, total, cid); } catch (e) { return { label, error: String(e) }; }
  const s = out.reduce((a, i) => a + i.amountWan, 0);
  const ps = out.reduce((a, i) => a + i.pct, 0);
  const neg = out.filter(i => !(typeof i.amountWan === 'number') || i.amountWan < 0);
  const badPct = out.filter(i => !isNum(i.pct));
  const changedRow = out.find(i => (i.id || i.category) === cid);
  const mismatch = out.filter(i => Math.abs(Number(i.pct) - Math.round(i.amountWan / total * 1000) / 10) > 1e-9);
  return { label, total, sum: s, pctSum: ps, negCount: neg.length, badPct: badPct.length, changedKeep: changedRow ? changedRow.amountWan : null, mismatch: mismatch.length, sumErr: Math.abs(s - total), pctErr: Math.abs(ps - 100) };
}
const r300 = rebalTest('changed=300.7 total=2000', 2000, 300.7);
const r1888 = rebalTest('changed=300.7 total=1888', 1888, 300.7);
const tiers = {};
['lean', 'standard', 'flagship'].forEach(t => { const r = core.buildBudget(b1, t); tiers[t] = { n: r.items.length, sum: r.items.reduce((a, i) => a + i.amountWan, 0), pctSum: r.items.reduce((a, i) => a + i.pct, 0), weights: r.items.map(i => i.category + ':' + i.pct).join(',') }; });
const tierSumOk = ['lean', 'standard', 'flagship'].every(t => tiers[t].sum === 2000 && Math.abs(tiers[t].pctSum - 100) < 1e-6 && tiers[t].n >= 10 && tiers[t].n <= 14);
const tierDiff = new Set(['lean', 'standard', 'flagship'].map(t => tiers[t].weights)).size === 3;
const rebalOk = [r300, r1888].every(r => r.sumErr === 0 && !r.error && r.negCount === 0 && r.badPct === 0 && Math.abs(r.pctSum - 100) < 1e-6 && r.changedKeep === 300.7 && r.mismatch === 0);
rec('AC-10.2', 'rebalanceBudget 改 300.7 / 总额 1888：分项和严格=目标、无负数、pct 和=100.0、改行值保持', rebalOk, { r300, r1888 });
rec('AC-10.3', 'lean/standard/flagship 三档：各自配平 2000 与 100.0%，权重互不相同', tierSumOk && tierDiff, tiers);
const vOk = core.validateBudget(bd.items, 2000).ok;
const bdBad = JSON.parse(JSON.stringify(bd.items)); bdBad[0].amountWan = bdBad[0].amountWan + 50;
const vBad = core.validateBudget(bdBad, 2000);
rec('AC-10.4', 'validateBudget：正常→ok=true；篡改→ok=false 并报错', vOk === true && vBad.ok === false && (vBad.errors || []).length > 0, { good: core.validateBudget(bd.items, 2000), bad: { ok: vBad.ok, sumWan: vBad.sumWan, errors: vBad.errors } });
const tc = (p1 && p1.budget && p1.budget.tiersComparison) || [];
rec('AC-10.5', 'tiersComparison 3 档含 highlights/fit 说明', tc.length === 3 && tc.every(x => Array.isArray(x.highlights) && x.highlights.length > 0 && x.fit), tc.map(x => ({ tier: x.tier, label: x.label, totalWan: x.totalWan, hl: (x.highlights || []).length, fit: String(x.fit).slice(0, 24) })));

// ---------- AC-11 ----------
function checkRundown(rd, label) {
  if (!rd || !Array.isArray(rd.items) || rd.items.length === 0) return { label, ok: false, err: 'no items' };
  const errs = [];
  const startM = /^(\d{1,2}):(\d{2})$/.exec(rd.items[0].start || '');
  if (!startM) errs.push('first start invalid: ' + rd.items[0].start);
  let sum = 0;
  rd.items.forEach((it, i) => {
    const tm = /^(\d{1,2}):(\d{2})$/.exec(it.start || ''), em = /^(\d{1,2}):(\d{2})$/.exec(it.end || '');
    if (!tm || !em) errs.push('item' + i + ' time fmt ' + it.start + '-' + it.end);
    const sm = tm ? (+tm[1] * 60 + +tm[2]) : NaN, em2 = em ? (+em[1] * 60 + +em[2]) : NaN;
    const d = em2 - sm;
    if (!(it.minutes === d && it.minutes > 0)) errs.push('item' + i + ' minutes=' + it.minutes + ' end-start=' + d);
    sum += it.minutes;
    if (i > 0 && rd.items[i - 1].end !== it.start) errs.push('gap/overlap at ' + i + ': ' + rd.items[i - 1].end + ' vs ' + it.start);
    nonzero(it, ['segment', 'content', 'owner', 'screenAv', 'material']).forEach(k => errs.push('item' + i + ' empty ' + k));
  });
  if (sum !== rd.totalMinutes) errs.push('sum ' + sum + ' != totalMinutes ' + rd.totalMinutes);
  const v = core.validateRundown(rd);
  if (!v.ok) errs.push('validateRundown not ok: ' + JSON.stringify(v.errors));
  return { label, ok: errs.length === 0, n: rd.items.length, start: rd.items[0].start, end: rd.items[rd.items.length - 1].end, totalMinutes: rd.totalMinutes, sum, errs: errs.slice(0, 6) };
}
const rdChecks = [];
d1.forEach(dir => { const r = checkRundown(core.buildRundown(b1, dir.id), 'official/' + dir.id); rdChecks.push(r); });
rdChecks.push(checkRundown(core.buildRundown(b2, d2[0].id), 'second/' + d2[0].id + '(' + d2[0].name + ')'));
if (p1 && p1.rundown) rdChecks.push(checkRundown(p1.rundown, 'proposal1.rundown'));
if (p2 && p2.rundown) rdChecks.push(checkRundown(p2.rundown, 'proposal2.rundown'));
rec('AC-11.1', '官方 3 方向 + 第二 Brief + 两个 proposal.rundown：相邻 end===start、minutes>0、Σminutes===totalMinutes、5 字段非空、validateRundown ok', rdChecks.every(x => x.ok), rdChecks);

// ---------- AC-12 (logic) ----------
if (p1) {
  const vcGood = core.validateConsistency(p1);
  const needChecks = ['audience_sum', 'budget_sum', 'budget_pct', 'rundown_continuous', 'rundown_duration', 'zones_7_elements', 'modules_coverage', 'guest_compliance', 'risk_count', 'sponsor_logic'];
  const ids = (vcGood.checks || []).map(c => c.id);
  const missChecks = needChecks.filter(k => ids.indexOf(k) < 0);
  const allPass = (vcGood.checks || []).every(c => c.pass === true);
  rec('AC-12.1', 'validateConsistency(good proposal): 覆盖 10 个必需 check id，全部 pass=true 且 ok=true', vcGood.ok === true && missChecks.length === 0 && allPass, { ok: vcGood.ok, nChecks: ids.length, ids, missChecks, failing: (vcGood.checks || []).filter(c => !c.pass), warnings: vcGood.warnings });
  function tamper(fn) { const c = JSON.parse(JSON.stringify(p1)); fn(c); return c; }
  const tBudget = tamper(c => { c.budget.items[0].amountWan = c.budget.items[0].amountWan + 77; });
  const tMod = tamper(c => { c.modules = c.modules.slice(0, 8); });
  const tZone = tamper(c => { c.zones[0].goal = ''; });
  const tAud = tamper(c => { c.brief.audienceGroups[0].count = 1234; c.audienceDetail.groups && (c.audienceDetail.groups[0].count = 1234); });
  const tr = {};
  [['budgetTamper', tBudget], ['moduleRemove', tMod], ['zoneEmpty', tZone], ['audienceTamper', tAud]].forEach(([k, v]) => {
    let o; try { o = core.validateConsistency(v); tr[k] = { ok: o.ok, failed: (o.checks || []).filter(c => !c.pass).map(c => c.id), errs: (o.errors || []).slice(0, 3) }; } catch (e) { tr[k] = { error: String(e) }; }
  });
  const tamperDetected = tr.budgetTamper.ok === false && tr.moduleRemove.ok === false && tr.zoneEmpty.ok === false;
  rec('AC-12.2', 'validateConsistency 篡改反例：预算/缺模块/空分区 能检出失败（非恒 true）', tamperDetected, tr);
} else { rec('AC-12.1', 'generateProposal 失败', false, p1Res.e); }

process.stdout.write(JSON.stringify({ results: R, docxRes }));
"""

def main():
    js_path = os.path.join(QA_DIR, "qa_part1_node.cjs")
    with open(js_path, "w", encoding="utf-8") as f:
        f.write(NODE_JS)
    proc = subprocess.run(["node", js_path, fwd(PF), fwd(DOCX)], capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0:
        print("NODE FAILED", proc.returncode)
        print(proc.stdout[-3000:])
        print(proc.stderr[-3000:])
        sys.exit(1)
    out = json.loads(proc.stdout)
    results = out["results"]

    # ---- AC-12.3 rubric (run via second node eval is simpler: use pipeline.rubricCheck through small node -e) ----
    # ---- AC-13 PIL image checks ----
    from PIL import Image
    vdir = os.path.join(PF, "assets", "visuals")
    expected = ["kv-main.png", "stage-overview.png", "stage-award.png", "market-overview.png", "brand-booth.png",
                "fan-checkin.png", "creator-experience.png", "salon-meetup.png", "vip-lounge.png", "collateral-kit.png"]
    img_res = []
    for fn in expected:
        fp = os.path.join(vdir, fn)
        if not os.path.exists(fp):
            img_res.append({"file": fn, "exists": False}); continue
        im = Image.open(fp)
        w, h = im.size
        # bottom strip stats for watermark evidence
        bottom = im.convert("L").crop((0, int(h * 0.86), w, h))
        px = list(bottom.getdata())
        dark = sum(1 for v in px if v < 120)
        img_res.append({"file": fn, "exists": True, "w": w, "h": h, "ratio16x9": abs(w / h - 16 / 9) < 0.005,
                        "size_kb": round(os.path.getsize(fp) / 1024, 1),
                        "bottom_dark_ratio": round(dark / max(1, len(px)), 4)})
    extra = [f for f in os.listdir(vdir) if f.lower().endswith(".png") and f not in expected]
    results.append({"id": "AC-13.1", "desc": "assets/visuals 下 10 个契约 PNG 全部存在且均为 1600×900（精确 16:9）",
                    "pass": all(x.get("w") == 1600 and x.get("h") == 900 for x in img_res) and len(img_res) == 10,
                    "detail": {"images": img_res, "extra_png": extra}})

    # PF_DATA.visuals check via node one-liner
    js2 = "global.window=global;require('vm').runInThisContext(require('fs').readFileSync(process.argv[1]+'/data/briefs.js','utf8'));const v=global.PF_DATA.visuals;console.log(JSON.stringify(v));"
    p2 = subprocess.run(["node", "-e", js2, fwd(PF)], capture_output=True, text=True, encoding="utf-8")
    visuals = json.loads(p2.stdout) if p2.returncode == 0 else []
    legal_scene = {"kv", "stage", "market", "zone", "vip", "material"}
    vbad = [v.get("id") for v in visuals if not (v.get("file") and v.get("scene") in legal_scene and v.get("prompt") and len(v.get("prompt")) > 10)]
    files_match = all(os.path.exists(os.path.join(PF, v.get("file", ""))) for v in visuals)
    results.append({"id": "AC-13.2", "desc": "PF_DATA.visuals 恰 10 项，file/scene 合法，prompt 非空，file 均指向真实存在图片",
                    "pass": len(visuals) == 10 and not vbad and files_match,
                    "detail": {"n": len(visuals), "bad": vbad, "filesMatch": files_match, "ids": [v.get("id") for v in visuals], "scenes": [v.get("scene") for v in visuals]}})

    # ---- AC-12 rubric checks via node ----
    js3 = r"""
global.window=global;const fs=require('fs');require('vm').runInThisContext(fs.readFileSync(process.argv[1]+'/data/briefs.js','utf8'));
const core=require(process.argv[1]+'/assets/core.js');const pl=require(process.argv[1]+'/assets/pipeline.js');
const b=core.parseBrief(global.PF_DATA.officialBriefText);const p=pl.generateProposal(b,'galaxy');
const good=pl.rubricCheck(p);
const t1=JSON.parse(JSON.stringify(p));t1.budget.items[0].amountWan+=500;t1.modules=t1.modules.slice(0,8);t1.zones[0].goal='';t1.budget.tiersComparison=[];
let bad;try{bad=pl.rubricCheck(t1);}catch(e){bad={error:String(e)};}
const score=p.rubric&&p.rubric.score;
console.log(JSON.stringify({goodScore:good.score,max:good.maxScore,grade:good.grade,nItems:(good.items||[]).length,failGood:(good.items||[]).filter(i=>!i.pass).map(i=>i.id),badScore:bad.score,badFail:(bad.items||[]).filter(i=>!i.pass).map(i=>i.id),badErr:bad.error,propRubricScore:score,itemIds:(good.items||[]).map(i=>i.id)}));
"""
    p3 = subprocess.run(["node", "-e", js3, fwd(PF)], capture_output=True, text=True, encoding="utf-8")
    rb = json.loads(p3.stdout) if p3.returncode == 0 else {"error": p3.stderr[-800:]}
    results.append({"id": "AC-12.3", "desc": "rubricCheck：默认 ≥85 分、≥10 项且全部 pass；篡改数据后 score 下降/出现失败项（非恒真）；proposal.rubric 存在",
                    "pass": isinstance(rb.get("goodScore"), (int, float)) and 85 <= rb["goodScore"] <= 100 and rb.get("nItems", 0) >= 10 and len(rb.get("failGood", [])) == 0 and rb.get("propRubricScore") is not None and (isinstance(rb.get("badScore"), (int, float)) and (rb["badScore"] < rb["goodScore"] or len(rb.get("badFail", [])) > 0)),
                    "detail": rb})

    # ---- summarize ----
    passed = sum(1 for r in results if r.get("pass"))
    out_final = {"generatedAt": "2026-12-30", "total": len(results), "passed": passed,
                 "results": results, "docxRes": out.get("docxRes")}
    with open(os.path.join(QA_DIR, "qa_part1_result.json"), "w", encoding="utf-8") as f:
        json.dump(out_final, f, ensure_ascii=False, indent=2)
    for r in results:
        print(("PASS" if r.get("pass") else "FAIL"), r["id"], "-", r["desc"][:70])
        if not r.get("pass"):
            print("   detail:", json.dumps(r.get("detail"), ensure_ascii=False)[:900])
    print(f"\n== PART1: {passed}/{len(results)} ==")

if __name__ == "__main__":
    main()
