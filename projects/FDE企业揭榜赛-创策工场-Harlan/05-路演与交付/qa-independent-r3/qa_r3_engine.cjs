/* QA-R3 独立复验 · Node 引擎脚本（独立编写，不引用任何旧 QA / 开发脚本） */
'use strict';
const fs = require('fs');
const path = require('path');
const PITCH = path.resolve(__dirname, '../../04-数据与原型/pitch-forge');
const PF_DATA = require(path.join(PITCH, 'data/briefs.js'));
const core = require(path.join(PITCH, 'assets/core.js'));
const pipeline = require(path.join(PITCH, 'assets/pipeline.js'));

const out = { generatedAt: new Date().toISOString(), checks: {} };
let fail = 0;
function ck(id, ok, detail) {
  out.checks[id] = { ok: !!ok, detail: detail };
  if (!ok) { fail++; }
  console.log((ok ? 'PASS ' : 'FAIL ') + id + (detail !== undefined ? ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''));
}
function count(hay, needle) {
  if (!needle) return 0;
  let c = 0, i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) { c++; i += needle.length; }
  return c;
}
function stripRawText(obj) {
  // deep clone minus brief.rawText, acceptanceMatrix[].requirement
  const s = JSON.stringify(obj);
  return s;
}

// ---------- 1. parseBrief regression ----------
const offText = PF_DATA.officialBriefText;
const secText = PF_DATA.secondBriefText;
const bOff = core.parseBrief(offText);
const bSec = core.parseBrief(secText);
ck('parseBrief.official', bOff.peopleTotal === 2000 && bOff.budgetTotalWan === 2000 &&
  bOff.audienceGroups.length === 4 && JSON.stringify(bOff.audienceGroups.map(g => g.count)) === '[1000,500,200,300]',
  { people: bOff.peopleTotal, budget: bOff.budgetTotalWan, groups: bOff.audienceGroups.map(g => g.count) });
ck('parseBrief.second', bSec.peopleTotal === 800 && bSec.budgetTotalWan === 800 &&
  bSec.audienceGroups.length === 4 && JSON.stringify(bSec.audienceGroups.map(g => g.count)) === '[360,220,120,100]',
  { people: bSec.peopleTotal, budget: bSec.budgetTotalWan, groups: bSec.audienceGroups.map(g => g.count) });
const bEmpty = (() => { try { return core.parseBrief(''); } catch (e) { return { err: String(e) }; } })();
ck('parseBrief.empty', !bEmpty.err, bEmpty.err || 'no throw');
const bShort = core.parseBrief('做个 500 人活动，预算 100 万');
ck('parseBrief.short', bShort.peopleTotal === 500 && bShort.budgetTotalWan === 100, { people: bShort.peopleTotal, budget: bShort.budgetTotalWan });
const longTxt = (offText + '\n').repeat(5).slice(0, 10000);
const bLong = (() => { try { return core.parseBrief(longTxt); } catch (e) { return { err: String(e) }; } })();
ck('parseBrief.long10000', !bLong.err, bLong.err || 'no throw');

// ---------- 2. docx original ----------
const docxPath = path.resolve(__dirname, '../../04-数据与原型/官方输入材料/测试场景-互联网平台博主粉丝年度大会盛典策划案需求.docx');
let docxInfo = null;
try {
  const buf = fs.readFileSync(docxPath);
  const txt = core.extractDocxText(buf);
  const bd = core.parseBrief(txt);
  docxInfo = { chars: txt.length, people: bd.peopleTotal, budget: bd.budgetTotalWan, groups: bd.audienceGroups.map(g => g.count), sum: bd.audienceGroups.reduce((a, g) => a + g.count, 0) };
  ck('docx.parseBrief', bd.peopleTotal === 2000 && bd.budgetTotalWan === 2000 && bd.audienceGroups.length === 4 && docxInfo.sum === 2000, docxInfo);
} catch (e) { ck('docx.parseBrief', false, 'ERR ' + String(e)); }

// ---------- 3. proposals & slides ----------
const pOff = pipeline.generateProposal(bOff);
const sOff = pipeline.generateSlides(pOff);
const pSec = pipeline.generateProposal(bSec);
const sSec = pipeline.generateSlides(pSec);
out.slideCounts = { official: sOff.length, second: sSec.length };
ck('slides.count335', sOff.length >= 33 && sOff.length <= 38 && sSec.length >= 33 && sSec.length <= 38, out.slideCounts);

// official forbidden core words
const jOffP = JSON.stringify(pOff);
const jOffS = JSON.stringify(sOff);
const coreWords = ['智能座舱', '车主', '试驾'];
for (const w of coreWords) {
  ck('official.proposal.no_' + w, count(jOffP, w) === 0, count(jOffP, w));
  ck('official.slides.no_' + w, count(jOffS, w) === 0, count(jOffS, w));
}
// second brief forbidden
const jSecP = JSON.stringify(pSec);
const jSecS = JSON.stringify(sSec);
const secWords = ['博主', '年度盛典', '粉丝团', '应援'];
// For proposal: exclude rawText and acceptanceMatrix.requirement. Build scrubbed clone
function scrubProposal(p) {
  const c = JSON.parse(JSON.stringify(p));
  if (c.brief) c.brief.rawText = '';
  if (Array.isArray(c.modules)) c.modules.forEach(m => { if (m) m.requirement = ''; });
  return c;
}
function scrubSlides(sl) {
  const c = JSON.parse(JSON.stringify(sl));
  c.forEach(x => { if (x) x.requirement = ''; });
  return c;
}
// check any "requirement" fields in slides / proposal
const jSecPscr = JSON.stringify(scrubProposal(pSec));
const jSecSscr = JSON.stringify(scrubSlides(sSec));
for (const w of secWords) {
  if (w === '博主') {
    ck('second.slides.no_' + w, count(jSecSscr, w) === 0, count(jSecSscr, w));
    // proposal.modules only as allowed scope
    const jMods = JSON.stringify(pSec.modules);
    ck('second.modules.no_' + w, count(jMods, w) === 0, count(jMods, w));
    // overall proposal scrubbed (report only, optional gate)
    out.secondProposalWordCounts = out.secondProposalWordCounts || {};
    out.secondProposalWordCounts[w] = { scrubbed: count(jSecPscr, w), full: count(jSecP, w) };
  } else {
    ck('second.proposal.no_' + w, count(jSecPscr, w) === 0, { scrubbed: count(jSecPscr, w), full: count(jSecP, w) });
    ck('second.slides.no_' + w, count(jSecSscr, w) === 0, { scrubbed: count(jSecSscr, w), full: count(jSecS, w) });
  }
}
ck('second.proposal.no_应援', count(jSecPscr, '应援') === 0, { scrubbed: count(jSecPscr, '应援'), full: count(jSecP, '应援') });

// nested quote / punctuation artifacts
const artifactWords = ['「「', 'getUser', '。。', '。；', '…', 'dietary', 'campaigns', '峰值峰值', '像素像素'];
for (const w of artifactWords) {
  const offPc = count(jOffP, w), offSc = count(jOffS, w), secPc = count(jSecPscr, w), secSc = count(jSecSscr, w);
  ck('artifact.' + w, offPc === 0 && offSc === 0 && secPc === 0 && secSc === 0, { offP: offPc, offS: offSc, secP: secPc, secS: secSc });
}

// ---------- 4. slides[20].notes & slides[33].notes ----------
const n20Off = String((sOff[20] || {}).notes || '');
const n20Sec = String((sSec[20] || {}).notes || '');
ck('slides20.notes.official.han_sha_long', n20Off.indexOf('将博主沙龙') >= 0, n20Off.slice(0, 60));
ck('slides20.notes.second.che_zhu_long', n20Sec.indexOf('将车主沙龙') >= 0, n20Sec.slice(0, 60));

function parenBalance(str) {
  let a = 0, b = 0, c = 0, d = 0;
  for (const ch of str) {
    if (ch === '（') a++; else if (ch === '）') b++;
    else if (ch === '「') c++; else if (ch === '」') d++;
  }
  return { round: [a, b], corner: [c, d] };
}
for (const [tag, s] of [['official', sOff], ['second', sSec]]) {
  const n33 = String((s[33] || {}).notes || '');
  const pb = parenBalance(n33);
  const badTail = /[…]$/.test(n33) || /[（「]$/.test(n33) || /（\s*$/.test(n33);
  ck('slides33.notes.' + tag, n33.length <= 260 && !badTail && pb.round[0] === pb.round[1] && pb.corner[0] === pb.corner[1],
    { len: n33.length, tail: n33.slice(-50), balance: pb });
  out['slides33notes_' + tag] = n33;
}

// ---------- 5. table rows <=7, titles, rundown coverage ----------
let maxRows = 0, maxInfo = [];
for (const [tag, s] of [['official', sOff], ['second', sSec]]) {
  s.forEach((sl, i) => {
    if (sl && sl.table && Array.isArray(sl.table.rows)) {
      if (sl.table.rows.length > maxRows) maxRows = sl.table.rows.length;
      if (sl.table.rows.length > 7) maxInfo.push({ tag, idx: i + 1, rows: sl.table.rows.length });
    }
  });
}
ck('tables.all_rows_le_7', maxInfo.length === 0, { maxRows, violations: maxInfo });
const t21 = (sOff[21] || {}).title || '';
const t22 = (sOff[22] || {}).title || '';
ck('slides21.title.1-7', t21.indexOf('第 1–7 环节') >= 0 || t21.indexOf('第1–7') >= 0 || t21.indexOf('1–7') >= 0, t21);
ck('slides22.title.8-16', t22.indexOf('第 8–16 环节') >= 0 || t22.indexOf('第8–16') >= 0 || t22.indexOf('8–16') >= 0, t22);
const b22 = JSON.stringify((sOff[22] || {}).bullets || []);
ck('slides22.bullets.2148_or_2156', b22.indexOf('21:48') >= 0 || b22.indexOf('21:56') >= 0, JSON.stringify((sOff[22] || {}).bullets || []).slice(0, 300));

// rundown 16 segments coverage in slides 21+22: table rows (7+7) + notes/bullets (times or segment prefix)
function coverage16(slides, proposal, tag) {
  const items = proposal.rundown.items;
  const hay = JSON.stringify([slides[21], slides[22]]);
  const tableHay = JSON.stringify([(slides[21] || {}).table, (slides[22] || {}).table]);
  const missing = [];
  let tableHit = 0, textOnly = 0;
  for (const it of items) {
    const seg = String(it.segment || '');
    const prefix = seg.split(/[：:·（(]/)[0];
    const inTable = tableHay.indexOf(it.start) >= 0 || tableHay.indexOf(seg) >= 0;
    const inText = hay.indexOf(it.start) >= 0 || hay.indexOf(seg) >= 0 || (prefix.length >= 2 && hay.indexOf(prefix) >= 0);
    if (inTable) tableHit++;
    else if (inText) textOnly++;
    else missing.push({ seg, start: it.start, end: it.end });
  }
  ck('rundown16.covered.' + tag, missing.length === 0 && items.length === 16, { total: items.length, inTable: tableHit, coveredByBulletsOrNotes: textOnly, missing });
  return missing;
}
coverage16(sOff, pOff, 'official');
coverage16(sSec, pSec, 'second');

// ---------- 6. acceptance matrix ----------
function fmtRefs(arr) {
  const nums = (arr || []).map(Number).filter(n => n >= 1).sort((a, b) => a - b);
  const segs = []; let i = 0;
  while (i < nums.length) { let j = i; while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++; segs.push(j > i ? nums[i] + '–' + nums[j] : String(nums[i])); i = j + 1; }
  return segs.join('、');
}
for (const [tag, p, s] of [['official', pOff, sOff], ['second', pSec, sSec]]) {
  const m = pipeline.buildAcceptanceMatrix(p);
  ck('matrix.rows.' + tag, m.length === 22, m.length);
  const oob = m.filter(r => !Array.isArray(r.slideRefs) || !r.slideRefs.length || r.slideRefs.some(n => n < 1 || n > s.length));
  ck('matrix.refs_in_range.' + tag, oob.length === 0, oob.map(r => r.code + ':' + JSON.stringify(r.slideRefs)));
  const mism = [];
  for (const r of m) {
    const refsTxt = fmtRefs(r.slideRefs);
    const txt = r.deliverable || '';
    let m1 = txt.match(/第\s*([0-9]+(?:\s*[–、][0-9]+)*)\s*页/);
    // find first PPT page-range string: handle "PPT 全稿文字（重点见第 4–5、24、30 页）"
    let firstRange = null;
    const re = /第\s*([0-9]+(?:[–、][0-9]+)*)\s*页/g;
    let mm; const found = [];
    while ((mm = re.exec(txt)) !== null) found.push(mm[1]);
    firstRange = found.length ? found[0] : null;
    if (firstRange !== refsTxt) mism.push({ code: r.code, refsTxt, firstRange, deliverableHead: txt.slice(0, 60) });
  }
  ck('matrix.deliverable_matches_refs.' + tag, mism.length === 0, mism);
}

// ---------- 7. rubric + cities + budget ----------
const rbOff = pipeline.rubricCheck(pOff);
const rbSec = pipeline.rubricCheck(pSec);
ck('rubric.official100', rbOff.score === 100, { score: rbOff.score, grade: rbOff.grade, max: rbOff.maxScore });
out.rubricSecond = { score: rbSec.score, grade: rbSec.grade };
// directions/cities descending
const dirsOff = core.generateDirections(bOff);
ck('directions.official3', dirsOff.length === 3 && new Set(dirsOff.map(d => d.name + '|' + d.slogan + '|' + d.concept + '|' + d.palette.primary + '|' + (d.activityStructure && d.activityStructure.name))).size === 3, dirsOff.map(d => d.name));
const candOff = pOff.cities.candidates;
const ascOff = candOff.every((c, i) => i === 0 || candOff[i - 1].weightedScore >= c.weightedScore);
ck('cities.official.desc', candOff.length === 3 && ascOff, candOff.map(c => c.city + '/' + c.venue + '/' + c.weightedScore));
const candSec = pSec.cities.candidates;
const ascSec = candSec.every((c, i) => i === 0 || candSec[i - 1].weightedScore >= c.weightedScore);
ck('cities.second.desc', candSec.length === 3 && ascSec, candSec.map(c => c.city + '/' + c.venue + '/' + c.weightedScore));
// weightedScore consistency
function weighted(c, w) { return c.scores.brand * w.brand + c.scores.transport * w.transport + c.scores.venue * w.venue + c.scores.hotel * w.hotel + c.scores.cost * w.cost + c.scores.appeal * w.appeal; }
const wOff = pOff.cities.weights, wSec = pSec.cities.weights;
const errs = [];
for (const c of candOff) { const e = Math.abs(weighted(c, wOff) - c.weightedScore); if (e > 0.05) errs.push({ t: 'off', v: c.venue, e }); }
for (const c of candSec) { const e = Math.abs(weighted(c, wSec) - c.weightedScore); if (e > 0.05) errs.push({ t: 'sec', v: c.venue, e }); }
ck('cities.weighted_within_0.05', errs.length === 0, errs);
// m8 uses dynamic venue names
const m8Off = JSON.stringify(pOff.modules.find(m => m.id === 'm8') || {});
const m8Sec = JSON.stringify(pSec.modules.find(m => m.id === 'm8') || {});
ck('m8.official.venue_names', m8Off.indexOf(candOff[0].venue) >= 0, null);
ck('m8.second.dynamic', m8Sec.indexOf(candSec[0].venue) >= 0 && m8Sec.indexOf('杭州大会展中心') < 0 && m8Sec.indexOf('上海世博展览馆') < 0,
  { hasTop: m8Sec.indexOf(candSec[0].venue) >= 0, hz: m8Sec.indexOf('杭州大会展中心'), sh: m8Sec.indexOf('上海世博展览馆') });
// slides of second brief must not contain old venue names
ck('second.slides.no_old_venues', jSecS.indexOf('杭州大会展中心') < 0 && jSecS.indexOf('上海世博展览馆') < 0,
  { hz: count(jSecS, '杭州大会展中心'), sh: count(jSecS, '上海世博展览馆') });

// ---------- 8. rebalanceBudget 8 cases ----------
const groups = [
  { total: 2000, rows: [300.7] },
  { total: 1888, rows: [] },
  { total: 2000, rows: [0, 0] },
  { total: 2000, rows: [1.1, 2.2, 3.3] },
  { total: 2000, rows: [999.9, 0.1] },
  { total: 800, rows: [77.7] },
  { total: 2000, rows: [-5] },
  { total: 2000, rows: [300.7, 42.3] }
];
let rebFail = 0; const rebDetail = [];
for (const g of groups) {
  let items = core.buildBudget(bOff, 'standard').items.map(x => Object.assign({}, x));
  let changedIds = [];
  for (const v of g.rows) {
    const target = items.find(x => !changedIds.includes(x.id) && x.amountWan > v);
    if (!target) continue;
    target.amountWan = v; changedIds.push(target.id);
    items = core.rebalanceBudget(items, g.total, target.id).map(x => Object.assign({}, x));
  }
  if (!changedIds.length) items = core.rebalanceBudget(items, g.total, null).map(x => Object.assign({}, x));
  // final rebalance if total differs
  const sum = Math.round(items.reduce((a, x) => a + x.amountWan, 0) * 10) / 10;
  const pctSum = Math.round(items.reduce((a, x) => a + x.pct, 0) * 1e6) / 1e6;
  const ok = sum === g.total && Math.abs(pctSum - 100) < 1e-6 && items.every(x => x.amountWan >= 0 && Number.isFinite(x.amountWan));
  if (!ok) rebFail++;
  rebDetail.push({ total: g.total, rows: g.rows, sum, pctSum, ok });
}
ck('rebalance.8groups', rebFail === 0, rebDetail);

// ---------- 9. rundown validate ----------
const vals = [];
for (const [tag, p] of [['official', pOff], ['second', pSec]]) {
  const v = core.validateRundown(p.rundown);
  vals.push({ tag, ok: v.ok, items: p.rundown.items.length, total: p.rundown.totalMinutes, sumMinutes: v.sumMinutes });
}
ck('rundown.validate_all', vals.every(v => v.ok) && vals.every(v => v.items === 16), vals);

// ---------- 10. m8 second brief cities field; slides 10 titles ----------
out.slide10 = { official: (sOff[9] || {}).title, second: (sSec[9] || {}).title };

// save
out.failCount = fail;
out.passed = Object.keys(out.checks).filter(k => out.checks[k].ok).length;
out.total = Object.keys(out.checks).length;
fs.writeFileSync(path.join(__dirname, 'engine-results.json'), JSON.stringify(out, null, 2), 'utf8');
console.log('\n==== SUMMARY: ' + out.passed + '/' + out.total + ' pass, fail=' + fail + ' ====');
process.exit(fail ? 1 : 0);
