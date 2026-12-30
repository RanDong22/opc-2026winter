/* QA-R2 independent engine test script (written from scratch by QA-R2; no selfcheck/qa_part reuse). */
const fs = require('fs');
const path = require('path');

const PROOT = path.resolve(__dirname, '..', '..');
const PITCH = path.join(PROOT, '04-数据与原型', 'pitch-forge');
const QA_DIR = path.join(PROOT, '05-路演与交付', 'qa-independent-r2');
const OFFICIAL_DIR = path.join(PROOT, '04-数据与原型', '官方输入材料');

global.fflate = require(path.join(PITCH, 'vendor', 'fflate.umd.js'));
global.window = global;
global.window.PF_DATA = undefined;
const PF_DATA = require(path.join(PITCH, 'data', 'briefs.js'));
global.PF_DATA = PF_DATA;
global.window.PF_DATA = PF_DATA;
const core = require(path.join(PITCH, 'assets', 'core.js'));
const pipeline = require(path.join(PITCH, 'assets', 'pipeline.js'));

const R = { meta: { startedAt: new Date().toISOString(), pitch: PITCH }, checks: {}, details: {} };
function check(name, pass, data) {
  R.checks[name] = { pass: !!pass, ...(data || {}) };
  if (!pass) console.log('FAIL_CHECK:', name, JSON.stringify(data).slice(0, 600));
}
const deepClone = (x) => JSON.parse(JSON.stringify(x));
const countOcc = (str, sub) => {
  if (!str || !sub) return 0;
  let n = 0, i = 0;
  while ((i = str.indexOf(sub, i)) !== -1) { n++; i += sub.length; }
  return n;
};
const cjkCount = (s) => (String(s).match(/[\u4e00-\u9fa5]/g) || []).length;
const allStrings = (obj, out = []) => {
  if (typeof obj === 'string') out.push(obj);
  else if (Array.isArray(obj)) obj.forEach((v) => allStrings(v, out));
  else if (obj && typeof obj === 'object') Object.values(obj).forEach((v) => allStrings(v, out));
  return out;
};
const round1 = (x) => Math.round((x + Number.EPSILON) * 10) / 10;
const isGrid01 = (x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x * 10 - Math.round(x * 10)) < 1e-6;

try {
  // 0. Environment / exports surface
  R.meta.coreVersion = core.VERSION;
  R.meta.coreKeys = Object.keys(core);
  R.meta.pipelineKeys = Object.keys(pipeline);

  // 1. AC-02 parseBrief official & docx
  const ob = core.parseBrief(PF_DATA.officialBriefText);
  const ogCounts = (ob.audienceGroups || []).map((g) => g.count);
  const ogSum = ogCounts.reduce((a, b) => a + b, 0);
  const formGoalText = JSON.stringify({ formTags: ob.formTags, goals: ob.goals });
  const formTagText = (ob.formTags || []).join('|');
  check('AC02_official_parseBrief', ob.peopleTotal === 2000 && ob.budgetTotalWan === 2000 &&
    (ob.audienceGroups || []).length === 4 && JSON.stringify(ogCounts) === JSON.stringify([1000, 500, 200, 300]) &&
    ogSum === 2000 && String(ob.dateText).includes('2027') && String(ob.dateText).includes('4') &&
    ['市集', '盛典', '互动', '直播'].every((w) => formGoalText.includes(w)) && (ob.requiredModules || []).length === 9, {
    peopleTotal: ob.peopleTotal, budgetTotalWan: ob.budgetTotalWan, audienceCounts: ogCounts, ogSum,
    dateText: ob.dateText, eventDate: ob.eventDate, formTags: ob.formTags,
    formTagsCoverAll4: ['市集', '盛典', '互动', '直播'].every((w) => formTagText.includes(w)),
    goalsSample: (ob.goals || []).slice(0, 4), requiredModulesLen: (ob.requiredModules || []).length,
    requiredModules: ob.requiredModules, title: ob.title, industry: ob.industry
  });

  const docxFiles = fs.readdirSync(OFFICIAL_DIR).filter((f) => f.endsWith('.docx'));
  R.meta.docxFiles = docxFiles;
  const docxPath = path.join(OFFICIAL_DIR, docxFiles[0]);
  const docxBuf = fs.readFileSync(docxPath);
  const ab = docxBuf.buffer.slice(docxBuf.byteOffset, docxBuf.byteOffset + docxBuf.byteLength);
  let docxText = '', docxParse = null, docxErr = null;
  try {
    docxText = core.extractDocxText(ab);
    docxParse = core.parseBrief(docxText);
  } catch (e) { docxErr = String(e && e.stack || e); }
  const dCounts = docxParse ? (docxParse.audienceGroups || []).map((g) => g.count) : [];
  check('AC02_official_docx', !docxErr && docxParse && docxParse.peopleTotal === 2000 && docxParse.budgetTotalWan === 2000 &&
    dCounts.length === 4 && dCounts.reduce((a, b) => a + b, 0) === 2000, {
    err: docxErr, textLen: docxText.length, textHead: docxText.slice(0, 200),
    peopleTotal: docxParse && docxParse.peopleTotal, budgetTotalWan: docxParse && docxParse.budgetTotalWan,
    audienceCounts: dCounts, dateText: docxParse && docxParse.dateText
  });

  // 2. Second brief parse & AC-03 differences (D part)
  const sb = core.parseBrief(PF_DATA.secondBriefText);
  const sgCounts = (sb.audienceGroups || []).map((g) => g.count);
  check('AC03_second_parseBrief', sb.peopleTotal === 800 && sb.budgetTotalWan === 800 &&
    sgCounts.length === 4 && JSON.stringify(sgCounts) === JSON.stringify([360, 220, 120, 100]) &&
    sgCounts.reduce((a, b) => a + b, 0) === 800, {
    peopleTotal: sb.peopleTotal, budgetTotalWan: sb.budgetTotalWan, audienceCounts: sgCounts,
    dateText: sb.dateText, industry: sb.industry, formTags: sb.formTags
  });

  const t0 = Date.now();
  const op = pipeline.generateProposal(ob, 'auto');
  const sp = pipeline.generateProposal(sb, 'auto');
  R.meta.genMs = { official: 0, second: 0 };
  const g1 = Date.now();
  const op2 = pipeline.generateProposal(ob, 'auto');
  const g2 = Date.now();
  const sp2 = pipeline.generateProposal(sb, 'auto');
  const g3 = Date.now();
  R.meta.genMs = { officialMs: g2 - g1, secondMs: g3 - g2 };

  // Deep comparison official vs second
  const fieldStr = (v) => typeof v === 'string' ? v : JSON.stringify(v || '');
  const recText = (p, kw) => {
    const r = (p.recruitment || []).find((x) => (x.group || '').includes(kw));
    return r ? JSON.stringify(r) : '';
  };
  const diffDims = {
    themeName: op.meta.projectName !== sp.meta.projectName && (op.direction?.name || op.meta.projectName) !== (sp.direction?.name || sp.meta.projectName),
    activityStructure: (op.direction?.activityStructure?.id || JSON.stringify(op.direction?.activityStructure)) !== (sp.direction?.activityStructure?.id || JSON.stringify(sp.direction?.activityStructure)),
    budgetWeights: JSON.stringify((op.budget?.items || []).map((i) => [i.id || i.category, i.pct])) !== JSON.stringify((sp.budget?.items || []).map((i) => [i.id || i.category, i.pct])),
    guestTypes: JSON.stringify((op.guests?.categories || []).map((c) => c.category || c.name || c.profile)) !== JSON.stringify((sp.guests?.categories || []).map((c) => c.category || c.name || c.profile)),
    citiesVenues: JSON.stringify((op.cities?.candidates || []).map((c) => c.city + c.venue)) !== JSON.stringify((sp.cities?.candidates || []).map((c) => c.city + c.venue)),
    rundownContent: JSON.stringify((op.rundown?.items || []).map((i) => i.segment + i.content)) !== JSON.stringify((sp.rundown?.items || []).map((i) => i.segment + i.content))
  };
  // quantify textual overlap of module summaries
  const mSummariesO = new Set((op.modules || []).map((m) => m.summary));
  const mSameSummaries = (sp.modules || []).filter((m) => mSummariesO.has(m.summary)).map((m) => m.id);
  check('AC03_proposal_diff', Object.values(diffDims).every(Boolean) && mSameSummaries.length === 0, {
    diffDims, mSameSummaries,
    officialName: op.direction?.name, secondName: sp.direction?.name,
    officialProject: op.meta.projectName, secondProject: sp.meta.projectName,
    officialSlogan: op.direction?.slogan, secondSlogan: sp.direction?.slogan,
    officialStruct: op.direction?.activityStructure?.name, secondStruct: sp.direction?.activityStructure?.name,
    officialGuests: (op.guests?.categories || []).map((c) => c.category || c.name || c.profile),
    secondGuests: (sp.guests?.categories || []).map((c) => c.category || c.name || c.profile),
    officialCities: (op.cities?.candidates || []).map((c) => `${c.city}/${c.venue}`),
    secondCities: (sp.cities?.candidates || []).map((c) => `${c.city}/${c.venue}`)
  });

  // Cross-industry leakage
  const offTerms = ['试驾', '车主', '经销商'];
  const secTerms = ['获奖博主专访', '粉丝团', '应援失控', '博主差旅', '分粉丝团批次入场', '圈层应援'];
  const offJson = JSON.stringify(op);
  const secJson = JSON.stringify(sp);
  const osSlides = pipeline.generateSlides(op);
  const ssSlides = pipeline.generateSlides(sp);
  R.details.slideCounts = { official: osSlides.length, second: ssSlides.length };
  const slideFullStr = (arr) => JSON.stringify(arr.map((s) => ({ title: s.title, subtitle: s.subtitle, bullets: s.bullets, table: s.table, notes: s.notes, kpis: s.kpis, visualNote: s.visualNote })));
  const osSlideStr = slideFullStr(osSlides);
  const ssSlideStr = slideFullStr(ssSlides);
  const osModStr = JSON.stringify(op.modules);
  const ssModStr = JSON.stringify(sp.modules);

  const countMap = (s, terms) => Object.fromEntries(terms.map((t) => [t, countOcc(s, t)]));
  const secExtra = {};
  for (const t of ['博主', '应援', '粉丝团', '年度盛典', '星河']) {
    secExtra[t] = countOcc(secJson, t);
  }
  // find contexts for 博主 / 应援 / 粉丝团 in second proposal strings
  const secStrings = allStrings(sp);
  const contextsFor = (kw, limit = 8) => {
    const out = [];
    for (const s of secStrings) {
      let idx = s.indexOf(kw);
      while (idx !== -1 && out.length < limit) {
        out.push(s.slice(Math.max(0, idx - 18), idx + kw.length + 22));
        idx = s.indexOf(kw, idx + kw.length);
      }
      if (out.length >= limit) break;
    }
    return out;
  };
  R.details.secondBroaderTerms = { counts: secExtra, contexts: Object.fromEntries(['博主', '应援', '粉丝团'].map((k) => [k, contextsFor(k)])) };

  check('AC03_crossIndustry_official', offTerms.every((t) => countOcc(offJson, t) === 0 && countOcc(osSlideStr, t) === 0 && countOcc(osModStr, t) === 0), {
    proposal: countMap(offJson, offTerms), slides: countMap(osSlideStr, offTerms), modules: countMap(osModStr, offTerms)
  });
  check('AC03_crossIndustry_second', secTerms.every((t) => countOcc(secJson, t) === 0 && countOcc(ssSlideStr, t) === 0 && countOcc(ssModStr, t) === 0) && !secJson.includes('平台博主荣誉'), {
    proposal: countMap(secJson, secTerms), slides: countMap(ssSlideStr, secTerms), modules: countMap(ssModStr, secTerms),
    platformBloggerHonor: countOcc(secJson, '平台博主荣誉')
  });

  // m8 city/venue consistency & AC-09
  const knownVenues = ['杭州大会展中心', '上海世博展览馆', '国家会展中心（上海）', '国家会展中心', '杭州国际博览中心', '上海新国际博览中心', '广州广交会展馆（琶洲展馆）', '广交会展馆', '琶洲展馆', '成都世纪城新国际会展中心', '西博城', '中国西部国际博览城', '深圳国际会展中心', '北京国家会议中心', '上海世博中心'];
  function m8Check(p, label, forbiddenList) {
    const m8 = (p.modules || []).find((m) => m.id === 'm8') || (p.modules || [])[7];
    const m8Str = m8 ? JSON.stringify({ summary: m8.summary, blocks: m8.blocks }) : '';
    const cands = p.cities?.candidates || [];
    const weights = p.cities?.weights || {};
    const candChecks = cands.map((c) => {
      const wSum = Object.keys(weights).reduce((acc, k) => acc + (Number(weights[k]) || 0) * (Number(c.scores?.[k]) || 0), 0);
      // try weights normalized or raw
      const wTotal = Object.values(weights).reduce((a, b) => a + (Number(b) || 0), 0);
      const wNorm = wTotal && Math.abs(wTotal - 1) > 1e-6 ? wSum / wTotal : wSum;
      const requiredFields = ['capacity', 'clearHeight', 'floorLoad', 'transport', 'hotel', 'approval', 'aprilWeather', 'rentalWan'];
      const missingFields = requiredFields.filter((f) => c[f] === undefined || c[f] === null || c[f] === '');
      const spaceNames = (c.spaces || []).map((s) => s.name);
      const reqSpaces = ['主会场', '市集区', 'VIP', '媒体工作', '化妆', '道具', '仓储', '车辆'];
      const missingSpaces = reqSpaces.filter((kw) => !spaceNames.some((n) => String(n).includes(kw)));
      const scoreErrRaw = Math.abs(Number(c.weightedScore) - wSum);
      const scoreErrNorm = Math.abs(Number(c.weightedScore) - wNorm);
      return {
        city: c.city, venue: c.venue, weightedScore: c.weightedScore,
        scoreSumRaw: Number(wSum.toFixed(4)), scoreSumNorm: Number(wNorm.toFixed(4)),
        scoreErr: Math.min(scoreErrRaw, scoreErrNorm),
        missingFields, scoresKeys: Object.keys(c.scores || {}), spacesCount: (c.spaces || []).length,
        spaceNames, missingSpaces,
        inM8Venue: m8Str.includes(c.venue), inM8City: m8Str.includes(c.city),
        inM8Score: m8Str.includes(Number(c.weightedScore).toFixed(2)) || m8Str.includes(String(c.weightedScore)),
        venueInSlidesNotes: osSlides.length ? null : null
      };
    });
    const sortedDesc = cands.every((c, i) => i === 0 || cands[i - 1].weightedScore >= c.weightedScore);
    const forbiddenHits = forbiddenList.filter((f) => m8Str.includes(f));
    const otherKnownVenuesInM8 = knownVenues.filter((v) => m8Str.includes(v) && !cands.some((c) => c.venue.includes(v) || v.includes(c.venue)));
    // Check score-venue pairing in m8 text: for each candidate venue occurrence, look at nearby 30 chars for wrong score numbers
    const slidesTarget = label === 'official' ? osSlides : ssSlides;
    const p10 = slidesTarget[9];
    const citySlides = slidesTarget.filter((s) => /城市|场馆/.test(s.title || '') || (s.table && JSON.stringify(s.table).includes('新国际')));
    const citySlidesStr = JSON.stringify(citySlides.map((s) => ({ idx: s.index, title: s.title, subtitle: s.subtitle, table: s.table, notes: s.notes, bullets: s.bullets })));
    const slidesForbidden = forbiddenList.filter((f) => citySlidesStr.includes(f) || JSON.stringify(p10?.notes || '').includes(f));
    const scoringNoteStr = String(p.cities?.scoringNote || '') + JSON.stringify(cands.map((c) => c.estimateNote || '')) + JSON.stringify(cands.map((c) => c.approval || ''));
    const slotNoteOk = (scoringNoteStr.includes('档期') && (scoringNoteStr.includes('确认') || scoringNoteStr.includes('馆方'))) && !scoringNoteStr.includes('已锁定');
    return {
      m8Id: m8?.id, m8Title: m8?.title, m8Len: m8Str.length, m8Snippet: m8Str.slice(0, 500),
      candChecks, sortedDesc, forbiddenHits, otherKnownVenuesInM8,
      p10Title: p10?.title, p10Notes: p10?.notes, slidesForbidden, slotNoteOk, scoringNoteSample: scoringNoteStr.slice(0, 200),
      pass: sortedDesc && forbiddenHits.length === 0 && otherKnownVenuesInM8.length === 0 &&
        candChecks.every((c) => c.scoreErr <= 0.05 && c.missingFields.length === 0 && c.missingSpaces.length === 0 && c.inM8Venue && c.inM8City && c.inM8Score) &&
        slidesForbidden.length === 0 && slotNoteOk
    };
  }
  const m8off = m8Check(op, 'official', []);
  const m8sec = m8Check(sp, 'second', ['杭州大会展中心', '上海世博展览馆']);
  // also explicit check official m8 forbidden if candidates do not include them (m8 must match candidates)
  m8off.forbiddenHits = knownVenues.filter((v) => m8off.m8Snippet.includes(v)); // not used
  const m8offObj = (() => {
    const m8 = (op.modules || []).find((m) => m.id === 'm8');
    const m8Str = JSON.stringify({ summary: m8.summary, blocks: m8.blocks });
    const cands = op.cities.candidates || [];
    const alien = knownVenues.filter((v) => m8Str.includes(v) && !cands.some((c) => c.venue === v || c.venue.includes(v) || v.includes(c.venue)));
    return { alienVenuesInOfficialM8: alien };
  })();
  R.details.m8 = { official: { ...m8off, ...m8offObj, pass: m8off.pass && m8offObj.alienVenuesInOfficialM8.length === 0 }, second: m8sec };
  check('AC09_official_cities_m8', R.details.m8.official.pass, { alien: m8offObj.alienVenuesInOfficialM8, forbiddenHits: m8off.forbiddenHits, otherKnownVenuesInM8: m8off.otherKnownVenuesInM8, slidesForbidden: m8off.slidesForbidden, cands: m8off.candChecks.map(c => ({ venue: c.venue, ws: c.weightedScore, err: c.scoreErr, inM8Venue: c.inM8Venue, inM8Score: c.inM8Score, missingSpaces: c.missingSpaces })) });
  check('AC09_second_cities_m8_consistency', m8sec.pass, {
    forbiddenHits: m8sec.forbiddenHits, otherKnownVenuesInM8: m8sec.otherKnownVenuesInM8, slidesForbidden: m8sec.slidesForbidden,
    cands: m8sec.candChecks.map((c) => ({ city: c.city, venue: c.venue, ws: c.weightedScore, err: c.scoreErr, inM8Venue: c.inM8Venue, inM8City: c.inM8City, inM8Score: c.inM8Score, missingFields: c.missingFields, missingSpaces: c.missingSpaces }))
  });
  // prompt-specific expectation for second candidates
  const secCandSummary = (sp.cities.candidates || []).map((c) => ({ city: c.city, venue: c.venue, weightedScore: c.weightedScore }));
  R.details.secondCandidatesExpectedMatch = {
    actual: secCandSummary,
    matchesPromptTrio: JSON.stringify(secCandSummary.map(c => [c.venue, c.weightedScore])) === JSON.stringify([
      ['上海新国际博览中心', 91.28], ['广州广交会展馆（琶洲展馆）', 91.24], ['成都世纪城新国际会展中心', 90.84]
    ])
  };

  // Directions & structures (AC-06 D)
  function dirCheck(brief, p, label) {
    const dirs = core.generateDirections(brief);
    const uniq = (arr) => new Set(arr).size;
    const aNames = dirs.map((d) => d.name), aSlog = dirs.map((d) => d.slogan), aCon = dirs.map((d) => d.concept),
      aPrim = dirs.map((d) => d.palette?.primary), aStruct = dirs.map((d) => d.activityStructure?.name || d.activityStructure?.id);
    const distinctDims = [uniq(aNames) === 3, uniq(aSlog) === 3, uniq(aCon) === 3, uniq(aPrim) === 3, uniq(aStruct) === 3].filter(Boolean).length;
    const structs = p.structureOptions || [];
    const structOk = structs.length === 3 && structs.every((s) => {
      const txt = JSON.stringify(s);
      const sObj = s.activityStructure || s;
      return (Array.isArray(sObj.pros) ? sObj.pros.length > 0 : !!sObj.pros || txt.includes('优势')) &&
        (Array.isArray(sObj.cons) ? sObj.cons.length > 0 : !!sObj.cons || txt.includes('劣势') || txt.includes('风险')) &&
        !!(sObj.budgetFit || s.budgetFit || txt.includes('预算'));
    });
    return {
      label, count: dirs.length, distinctDims, aNames, aSlog, aCon, aPrim, aStruct,
      structOptionsCount: structs.length, structOk,
      structSampleKeys: structs[0] ? Object.keys(structs[0]) : [],
      structProsConsSample: structs[0] ? JSON.stringify(structs[0]).slice(0, 300) : '',
      galaxyFirst: label === 'official' ? dirs[0].id === 'galaxy' && dirs[0].palette?.primary === '#4F46E5' : true,
      pass: dirs.length === 3 && distinctDims >= 5 && uniq(aCon) === 3 && structOk
    };
  }
  const dOff = dirCheck(ob, op, 'official');
  const dSec = dirCheck(sb, sp, 'second');
  const crossDirDisjoint = dOff.aNames.every((n) => !dSec.aNames.includes(n)) && dOff.aCon.every((c) => !dSec.aCon.includes(c));
  check('AC06_directions_structures_D', dOff.pass && dSec.pass && crossDirDisjoint, {
    official: { count: dOff.count, distinctDims: dOff.distinctDims, aNames: dOff.aNames, aPrim: dOff.aPrim, aStruct: dOff.aStruct, structOk: dOff.structOk, galaxyFirst: dOff.galaxyFirst },
    second: { count: dSec.count, distinctDims: dSec.distinctDims, aNames: dSec.aNames, aPrim: dSec.aPrim, aStruct: dSec.aStruct, structOk: dSec.structOk },
    crossDirDisjoint, structSampleKeys: dOff.structSampleKeys, structProsConsSample: dOff.structProsConsSample
  });

  // AC-07 depth, placeholders, cleanliness, zones, recruitment
  const forbiddenPh = ['【待填写', 'TODO', '待补充', 'Lorem', 'TBD'];
  const phCounts = Object.fromEntries(forbiddenPh.map((w) => [w, countOcc(offJson, w)]));
  const phExtra = { undefined: countOcc(offJson, 'undefined'), NaN: countOcc(offJson, 'NaN') };
  const md = pipeline.buildMarkdown(op);
  const md2 = pipeline.buildMarkdown(sp);
  const cjkInJson = cjkCount(offJson);
  const cjkInValues = cjkCount(allStrings(op).join('\n'));
  const expectedModKeywords = ['定位', '招募', '传播', '招商', '形式', '嘉宾', '表演', '城市', '交通'];
  const modTitles = (op.modules || []).map((m) => m.title);
  const modIdsOk = (op.modules || []).length === 9 && (op.modules || []).every((m, i) => m.id === 'm' + (i + 1));
  const modTitleKeywordsOk = expectedModKeywords.every((kw, i) => (modTitles[i] || '').includes(kw) || (ob.requiredModules[i] && modTitles[i].includes(ob.requiredModules[i].slice(0, 4))));
  const exIds = (op.extraSections || []).map((s) => s.id);
  const exOk = ['org', 'budget', 'risks'].every((id) => exIds.includes(id));

  const zFields = ['goal', 'participation', 'queue', 'staffing', 'equipment', 'mediaOutput', 'brandIntegration'];
  const zones = op.zones || [];
  const zoneFieldStats = {};
  let zoneFieldsOk = zones.length === 8;
  for (const f of zFields) {
    const vals = zones.map((z) => String(z[f] ?? '').trim());
    const shortCount = vals.filter((v) => v.length < 8).length;
    const uniqVals = new Set(vals).size;
    // sentence-level repetition: split by 。；\n and check duplicate full sentences
    const sents = vals.flatMap((v) => v.split(/[。；\n]+/).map((s) => s.trim()).filter((s) => s.length >= 8));
    const dupSents = sents.length - new Set(sents).size;
    zoneFieldStats[f] = { shortCount, uniqVals, minLen: Math.min(...vals.map((v) => v.length)), totalSents: sents.length, dupSents };
    if (shortCount > 0 || uniqVals < 8 || dupSents > 0) zoneFieldsOk = false;
  }
  const recGroups = (op.recruitment || []).map((r) => r.group);
  const recBlog = recText(op, '博主'), recFan = recText(op, '粉丝'), recMedia = recText(op, '媒体');
  const recCover = ['博主', '粉丝', '媒体', '客户', '志愿者'].every((k) => recGroups.some((g) => String(g).includes(k)));
  // Check 5 groups cover requirements in second too
  const secRecFan = recText(sp, '粉丝'), secRecMedia = recText(sp, '媒体');
  const fanAntiScalpText = JSON.stringify((op.recruitment || []).find((r) => (r.group || '').includes('粉丝')) || {});
  const policeTerms = ['属地公安', '公安报案', '向公安', '报案', '风控日志', '公安专线联动', '公安专线'];
  const policeCounts = Object.fromEntries(policeTerms.map((t) => [t, countOcc(fanAntiScalpText, t)]));
  const policePhrases = [];
  for (const m of fanAntiScalpText.matchAll(/.{0,12}公安.{0,16}/g)) policePhrases.push(m[0]);

  check('AC07_depth_zeroPlaceholder', forbiddenPh.every((w) => phCounts[w] === 0) && phExtra.undefined === 0 && phExtra.NaN === 0 &&
    cjkInJson >= 15000 && cjkInValues >= 15000 && md.length >= 22000 &&
    modIdsOk && modTitleKeywordsOk && exOk && zones.length === 8 && zoneFieldsOk &&
    (op.recruitment || []).length === 5 && recCover && recBlog.includes('违约') && recFan.includes('防黄牛') && recMedia.includes('新闻通稿') && recMedia.includes('素材包'), {
    phCounts, phExtra, cjkInJson, cjkInValues, mdLength: md.length, md2Length: md2.length,
    modulesLen: (op.modules || []).length, modIdsOk, modTitles, modTitleKeywordsOk, obRequiredModules: ob.requiredModules,
    exIds, zonesLen: zones.length, zoneFieldStats, recGroups,
    recChecks: { blogWeiyue: recBlog.includes('违约'), fanHuangniu: recFan.includes('防黄牛'), mediaNews: recMedia.includes('新闻通稿'), mediaPack: recMedia.includes('素材包') },
    fanPoliceCounts: policeCounts, fanPolicePhrases: policePhrases,
    secondRecChecks: { fanHuangniu: secRecFan.includes('防黄牛'), mediaNews: secRecMedia.includes('新闻通稿'), mediaPack: secRecMedia.includes('素材包') }
  });
  // separate clean police wording sub-check (per prompt expectation)
  check('Clean_police_wording', !fanAntiScalpText.includes('公安专线') && (policeCounts['属地公安'] + policeCounts['报案'] + policeCounts['风控日志'] > 0), { policeCounts, policePhrases });

  // Cleanliness checks across both proposals, slides and markdown
  const cleanTerms = ['getUser', '峰值峰值', '像素像素', '采用「采用「', 'dietary', '。。', '。；', '…'];
  const cleanTargets = {
    officialProposalJson: offJson, secondProposalJson: secJson,
    officialSlides: osSlideStr, secondSlides: ssSlideStr,
    officialMarkdown: md, secondMarkdown: md2
  };
  const cleanMatrix = {};
  for (const [k, s] of Object.entries(cleanTargets)) cleanMatrix[k] = countMap(s, cleanTerms);
  // general nested corner brackets & ABAB repeats
  const nestedQuote = (offJson.match(/「[^」\n]{0,40}「/g) || []).slice(0, 10);
  const nestedQuote2 = (secJson.match(/「[^」\n]{0,40}「/g) || []).slice(0, 10);
  // three consecutive identical chars or obvious reduplication artifacts
  const tripleChar = [...new Set((offJson + secJson).match(/(.)\1\1/gu) || [])].slice(0, 20);
  // `...` count in JSON
  const dot3 = { officialProposal: countOcc(offJson, '...'), secondProposal: countOcc(secJson, '...'), officialSlides: countOcc(osSlideStr, '...'), secondSlides: countOcc(ssSlideStr, '...') };
  check('Clean_copy_cleanliness', Object.values(cleanMatrix).every((m) => cleanTerms.every((t) => m[t] === 0)) && nestedQuote.length === 0 && nestedQuote2.length === 0, {
    cleanMatrix, nestedQuote, nestedQuote2, tripleChar, dot3
  });

  // AC-08 official blank items filled
  const comm = op.communication || {};
  const commPhases = {};
  for (const k of ['warmup', 'burst', 'longtail']) {
    const p = comm[k] || {};
    commPhases[k] = {
      hasPeriod: !!p.period, hasTheme: !!p.theme,
      actionsLen: (p.actions || []).length, channelsLen: (p.channels || []).length, kpisLen: (p.kpis || []).length,
      ok: !!p.period && !!p.theme && (p.actions || []).length >= 3 && (p.channels || []).length >= 2 && (p.kpis || []).length >= 2
    };
  }
  const metrics = comm.metrics || [];
  const metricsNoAssump = metrics.filter((m) => !m.assumption || !String(m.assumption).trim()).length;
  const tiers = op.sponsorship?.tiers || [];
  const tierPrices = tiers.map((t) => t.priceWan);
  const tierMonotonicDesc = tierPrices.every((p, i) => i === 0 || tierPrices[i - 1] > p) || tierPrices.every((p, i) => i === 0 || tierPrices[i - 1] < p);
  const tierRightsLens = tiers.map((t) => (t.rights || []).length);
  const tiersRightsOk = tierRightsLens.every((n) => n >= 4);
  const tiersAllText = JSON.stringify({ tiers, naming: op.sponsorship?.namingPackage });
  const sponsorCoverNaming = tiersAllText.includes('冠名');
  const sponsorCoverExposure = tiersAllText.includes('曝光');
  const risks = op.risks || [];
  const risksFieldsOk = risks.every((r) => ['trigger', 'prevention', 'emergency', 'owner'].every((f) => r[f] !== undefined && r[f] !== null && String(r[f]).length > 0));
  const perfFields = ['name', 'form', 'performers', 'duration', 'stageTech', 'rehearsal', 'copyrightFeeWan', 'safety', 'backup'];
  const perfs = op.performances || [];
  const perfBad = perfs.map((p, i) => ({ i, missing: perfFields.filter((f) => p[f] === undefined || p[f] === null || p[f] === '') })).filter((x) => x.missing.length > 0);
  const awards = op.awards || [];
  const disclaimer = op.guests?.disclaimer || '';
  const secSponsorPrices = (sp.sponsorship?.tiers || []).map((t) => t.priceWan);
  const ac08CoreOk = Object.values(commPhases).every((p) => p.ok) && metrics.length >= 5 && metricsNoAssump === 0 &&
    tiers.length >= 4 && tierMonotonicDesc && tiersRightsOk && sponsorCoverNaming && sponsorCoverExposure &&
    risks.length >= 10 && risksFieldsOk && (op.approvals || []).length >= 6 && (op.suppliers || []).length >= 6 &&
    !!op.reviewPlan && disclaimer.includes('拟邀') && disclaimer.includes('非已确认') && awards.length >= 10 && perfs.length >= 6 && perfBad.length === 0;
  check('AC08_official_blank_filled_D', ac08CoreOk, {
    commPhases, metricsLen: metrics.length, metricsNoAssump,
    tierPrices, tierMonotonicDesc, tierRightsLens, sponsorCoverNaming, sponsorCoverExposure,
    secondSponsorPrices: secSponsorPrices,
    risksLen: risks.length, risksGte12: risks.length >= 12, risksFieldsOk,
    approvalsLen: (op.approvals || []).length, suppliersLen: (op.suppliers || []).length, hasReviewPlan: !!op.reviewPlan,
    disclaimer, awardsLen: awards.length, awardsGte12: awards.length >= 12,
    perfsLen: perfs.length, perfBad
  });

  // AC-10 budget
  const budgetCases = [];
  function evalBudget(items, target, tag, extra) {
    const sum = items.reduce((a, b) => a + b.amountWan, 0);
    const pctSum = items.reduce((a, b) => a + b.pct, 0);
    const allNonNeg = items.every((it) => typeof it.amountWan === 'number' && Number.isFinite(it.amountWan) && it.amountWan >= 0);
    const noNaN = items.every((it) => typeof it.amountWan === 'number' && !Number.isNaN(it.amountWan) && !Number.isNaN(it.pct));
    const allGrid = items.every((it) => isGrid01(it.amountWan));
    const sumGrid = Math.abs(sum * 10 - Math.round(sum * 10)) < 1e-6;
    const strictSumEq = sum === target;
    const sumEq1e9 = Math.abs(sum - target) < 1e-9;
    const pctStrict100 = Math.abs(pctSum - 100) < 1e-6;
    const pctStrictEq = pctSum === 100;
    const pctRoundMismatches = items.map((it) => {
      const expected = Math.round((it.amountWan / target) * 1000) / 10;
      return Math.abs(it.pct - expected) > 1e-9 ? { id: it.id, amountWan: it.amountWan, pct: it.pct, round1Expected: expected } : null;
    }).filter(Boolean);
    let vb = null;
    try { vb = core.validateBudget(items, target); } catch (e) { vb = { ok: false, err: String(e) }; }
    const row = {
      tag, target, n: items.length, sum, sumMinusTarget: Number((sum - target).toFixed(10)),
      strictSumEq, sumEq1e9, sumGrid, allGrid, allNonNeg, noNaN,
      pctSum, pctStrictEq, pctStrict100, pctRoundMismatchCount: pctRoundMismatches.length,
      pctRoundMismatchSample: pctRoundMismatches.slice(0, 4),
      validateOk: !!vb.ok, validateErrors: vb.errors || null,
      okStandard: allNonNeg && noNaN && strictSumEq && pctStrict100 && !!vb.ok
    };
    budgetCases.push(row);
    return { ...row, items };
  }
  const stdB = core.buildBudget(ob, 'standard');
  const stdItems = stdB.items;
  const defEval = evalBudget(stdItems, stdB.totalWan, 'default_standard_2000');
  R.details.defaultBudget = { ...defEval, items: stdItems.map((i) => ({ id: i.id, category: i.category, amountWan: i.amountWan, pct: i.pct })), priorityAdvice: stdB.priorityAdvice, overrunRule: stdB.overrunRule };

  // modified single item 300.7
  const it300 = deepClone(stdItems);
  it300[0].amountWan = 300.7;
  evalBudget(core.rebalanceBudget(it300, 2000, it300[0].id), 2000, 'change_row0_to_300.7_target_2000');
  // also without changedId argument (contract: developer writes then passes or reads current)
  evalBudget(core.rebalanceBudget(it300, 2000), 2000, 'change_row0_to_300.7_no_changedId_target_2000');
  // total 1888
  evalBudget(core.rebalanceBudget(deepClone(stdItems), 1888, null), 1888, 'target_1888');

  // lean / standard / flagship
  const tierBudgets = {};
  for (const t of ['lean', 'standard', 'flagship']) {
    const tb = core.buildBudget(ob, t);
    tierBudgets[t] = { totalWan: tb.totalWan, items: tb.items.map((i) => ({ id: i.id, amountWan: i.amountWan, pct: i.pct })) };
    evalBudget(tb.items, tb.totalWan, `tier_${t}_default`);
    const modT = deepClone(tb.items);
    modT[1].amountWan = 300.7;
    evalBudget(core.rebalanceBudget(modT, tb.totalWan, modT[1].id), tb.totalWan, `tier_${t}_row1_300.7`);
    evalBudget(core.rebalanceBudget(deepClone(tb.items), 1888, null), 1888, `tier_${t}_target_1888`);
  }
  // 30 random inputs
  let seed = 20261230;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let r = 0; r < 30; r++) {
    const target = round1(100 + rand() * 4900);
    const arr = deepClone(r % 2 === 0 ? stdItems : core.buildBudget(ob, ['lean', 'standard', 'flagship'][r % 3]).items);
    const idx = Math.floor(rand() * arr.length);
    const newVal = r % 3 === 0 ? 300.7 : round1(rand() * target * 0.6);
    arr[idx].amountWan = newVal;
    evalBudget(core.rebalanceBudget(arr, target, arr[idx].id), target, `random_${r}_target_${target}_idx_${idx}_val_${newVal}`);
  }
  // negative / abc inputs
  const edgeInputs = [];
  for (const badVal of [-50, -300.7, 'abc', NaN, undefined]) {
    for (const target of [2000, 0, -100]) {
      const arr = deepClone(stdItems);
      arr[2].amountWan = badVal;
      let out = null, err = null;
      try { out = core.rebalanceBudget(arr, target, arr[2].id); } catch (e) { err = String(e); }
      if (err || !Array.isArray(out)) {
        edgeInputs.push({ badVal: String(badVal), target, err, noNaN: false, ok: false });
      } else {
        const noNaN = out.every((it) => typeof it.amountWan === 'number' && !Number.isNaN(it.amountWan) && Number.isFinite(it.amountWan));
        const sum = out.reduce((a, b) => a + b.amountWan, 0);
        edgeInputs.push({ badVal: String(badVal), target, noNaN, allNonNeg: out.every((it) => it.amountWan >= 0), sum, strictSumEq: sum === target, absSumEqTarget: Math.abs(sum - target) < 1e-6, sampleOut2: out[2].amountWan });
      }
    }
  }
  // tiersComparison & tier difference
  const tc = op.budget?.tiersComparison || [];
  const tierItemDiffs = ['lean', 'flagship'].map((t) => {
    const a = core.buildBudget(ob, 'standard').items.map((i) => i.amountWan);
    const b = core.buildBudget(ob, t).items.map((i) => i.amountWan);
    return { tier: t, differingItems: a.filter((v, i) => v !== b[i]).length };
  });
  R.details.budgetSummary = {
    totalCases: budgetCases.length,
    passCount: budgetCases.filter((c) => c.okStandard).length,
    strictSumPassCount: budgetCases.filter((c) => c.strictSumEq).length,
    gridPassCount: budgetCases.filter((c) => c.allGrid && c.sumGrid).length,
    pctSumPassCount: budgetCases.filter((c) => c.pctStrict100).length,
    pctRoundExactPassCount: budgetCases.filter((c) => c.pctRoundMismatchCount === 0).length,
    validatePassCount: budgetCases.filter((c) => c.validateOk).length,
    failures: budgetCases.filter((c) => !c.okStandard || !c.strictSumEq),
    pctMismatchCasesSample: budgetCases.filter((c) => c.pctRoundMismatchCount > 0).slice(0, 5).map((c) => ({ tag: c.tag, cnt: c.pctRoundMismatchCount, sample: c.pctRoundMismatchSample })),
    edgeInputs, tiersComparisonLen: tc.length, tiersComparisonSample: tc.map((x) => ({ tier: x.tier, label: x.label, totalWan: x.totalWan })), tierItemDiffs,
    validateBudgetSrc: String(core.validateBudget).slice(0, 1800)
  };
  const ac10CasesOk = R.details.budgetSummary.passCount === R.details.budgetSummary.totalCases;
  const ac10PctRoundOk = R.details.budgetSummary.pctRoundExactPassCount === R.details.budgetSummary.totalCases;
  const edgeNoNaNOk = edgeInputs.every((e) => e.noNaN);
  check('AC10_budget_rebalance_strictSum', defEval.strictSumEq && defEval.pctStrict100 && defEval.pctRoundMismatchCount === 0 && ac10CasesOk && edgeNoNaNOk && tc.length === 3 && tierItemDiffs.every((d) => d.differingItems > 0) && tierPrices.every((v, i, a) => true), {
    defaultStrictSum: defEval.strictSumEq, defaultPctSum: defEval.pctSum, defaultPctRoundMismatchCount: defEval.pctRoundMismatchCount,
    passCount: R.details.budgetSummary.passCount, totalCases: R.details.budgetSummary.totalCases,
    strictSumPassCount: R.details.budgetSummary.strictSumPassCount, gridPassCount: R.details.budgetSummary.gridPassCount,
    pctRoundExactPassCount: R.details.budgetSummary.pctRoundExactPassCount,
    failuresCount: R.details.budgetSummary.failures.length, edgeNoNaNOk
  });
  R.details.ac10Flags = { ac10CasesOk, ac10PctRoundOk, edgeNoNaNOk, strictSumAllPass: R.details.budgetSummary.strictSumPassCount === R.details.budgetSummary.totalCases };

  // AC-11 rundown across 3 directions of both briefs
  const rundownRows = [];
  for (const [label, brief] of [['official', ob], ['second', sb]]) {
    const dirs = core.generateDirections(brief);
    for (const d of dirs) {
      for (const mode of ['buildRundown', 'proposal']) {
        let r = null, err = null;
        try {
          r = mode === 'buildRundown' ? core.buildRundown(brief, d.id) : pipeline.generateProposal(brief, d.id).rundown;
        } catch (e) { err = String(e); }
        if (err || !r) { rundownRows.push({ label, dir: d.id, mode, ok: false, err }); continue; }
        const items = r.items || [];
        let continuous = items.length > 0, minOk = items.length > 0, fieldsOk = items.length > 0, timeFmtOk = items.length > 0;
        const re = /^([01]\d|2[0-3]):[0-5]\d$/;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (!re.test(it.start) || !re.test(it.end)) timeFmtOk = false;
          if (!(it.minutes === core.timeToMin(it.end) - core.timeToMin(it.start) && it.minutes > 0)) minOk = false;
          if (i > 0 && it.start !== items[i - 1].end) continuous = false;
          if (!['segment', 'content', 'owner', 'screenAv', 'material'].every((f) => it[f] !== undefined && it[f] !== null && String(it[f]).trim().length > 0)) fieldsOk = false;
        }
        const sumMin = items.reduce((a, b) => a + b.minutes, 0);
        const vr = core.validateRundown(r);
        const ok = continuous && minOk && fieldsOk && timeFmtOk && sumMin === r.totalMinutes && !!vr.ok;
        rundownRows.push({ label, dir: d.id, mode, n: items.length, firstStart: items[0]?.start, lastEnd: items[items.length - 1]?.end, totalMinutes: r.totalMinutes, sumMin, continuous, minOk, fieldsOk, timeFmtOk, vrOk: vr.ok, vrErrors: vr.errors, ok });
      }
    }
  }
  check('AC11_rundown_all_directions', rundownRows.every((r) => r.ok), { rows: rundownRows });

  // AC-12 Rubric & validateConsistency tamper tests (D)
  const rubBase = pipeline.rubricCheck(op);
  const rubItems = rubBase.items || [];
  function runTamper(name, fn, consMode) {
    const p = deepClone(op);
    fn(p);
    const rb = pipeline.rubricCheck(p);
    let vc;
    try {
      vc = consMode === 'state' ? core.validateConsistency({ proposal: p, brief: p.brief, budgetItems: p.budget?.items, directionId: p.direction?.id, modules: p.modules }) : core.validateConsistency(p);
    } catch (e) { vc = { ok: 'THREW', err: String(e) }; }
    const failedItems = (rb.items || []).filter((i) => !i.pass).map((i) => i.id + ':' + i.label);
    return {
      name, score: rb.score, scoreDrop: rubBase.score - rb.score, failedItems,
      vcOk: vc.ok, vcErrors: (vc.errors || []).slice(0, 6), vcFailedChecks: (vc.checks || []).filter((c) => !c.pass).map((c) => c.id),
      ok: rb.score < rubBase.score && failedItems.length > 0 && vc.ok === false
    };
  }
  const tampers = [
    runTamper('budget_plus_500', (p) => { p.budget.items[0].amountWan += 500; }, 'direct'),
    runTamper('budget_plus_500_stateWrap', (p) => { p.budget.items[0].amountWan += 500; }, 'state'),
    runTamper('delete_one_module', (p) => { p.modules.splice(3, 1); }, 'direct'),
    runTamper('delete_one_module_stateWrap', (p) => { p.modules.splice(3, 1); }, 'state'),
    runTamper('clear_zones_empty_array', (p) => { p.zones = []; }, 'direct'),
    runTamper('clear_zones_fields_empty_str', (p) => { p.zones.forEach((z) => { for (const f of zFields) z[f] = ''; }); }, 'direct'),
    runTamper('clear_zones_fields_empty_str_stateWrap', (p) => { p.zones.forEach((z) => { for (const f of zFields) z[f] = ''; }); }, 'state'),
    runTamper('audience_sum_mismatch', (p) => { p.brief.audienceGroups[0].count += 123; }, 'direct')
  ];
  R.details.consistencyChecksSample = (core.validateConsistency(op).checks || []).map((c) => ({ id: c.id, pass: c.pass }));
  check('AC12_rubric_and_consistency_D', rubItems.length >= 10 && rubBase.maxScore === 100 && rubBase.score >= 0 && rubBase.score <= 100 &&
    tampers.filter((t) => !t.name.includes('stateWrap') || t.name === 'clear_zones_fields_empty_str_stateWrap' || t.name === 'budget_plus_500_stateWrap' || t.name === 'delete_one_module_stateWrap').slice(0, 5).every((t) => t.scoreDrop > 0 || t.vcOk === false), {
    rubScore: rubBase.score, rubMax: rubBase.maxScore, rubItemsLen: rubItems.length, rubItems: rubItems.map((i) => ({ id: i.id, label: i.label, pass: i.pass, weight: i.weight })),
    tampers
  });
  // Strict per-prompt tamper assertion (score drops AND corresponding item fails AND validateConsistency ok=false)
  const promptTamperKeys = ['budget_plus_500', 'delete_one_module', 'clear_zones_fields_empty_str'];
  const promptTamperStrict = promptTamperKeys.map((k) => tampers.find((t) => t.name === k));
  R.details.promptTamperStrict = {
    results: promptTamperStrict,
    allPassStrict: promptTamperStrict.every((t) => t && t.scoreDrop > 0 && t.failedItems.length > 0 && t.vcOk === false)
  };

  // AC-15 D part: slides & acceptance matrix
  const matrix = pipeline.buildAcceptanceMatrix(op);
  const mCodes = new Set(matrix.map((m) => m.code));
  const expCodes = [...Array.from({ length: 9 }, (_, i) => 'm' + (i + 1)), ...Array.from({ length: 10 }, (_, i) => 'd' + (i + 1)), ...Array.from({ length: 3 }, (_, i) => 'e' + (i + 1))];
  const missingCodes = expCodes.filter((c) => !mCodes.has(c));
  const badRefs = matrix.filter((m) => !Array.isArray(m.slideRefs) || m.slideRefs.length === 0 || m.slideRefs.some((r) => typeof r !== 'number' || r < 1 || r > osSlides.length)).map((m) => ({ code: m.code, slideRefs: m.slideRefs }));
  // layout constraints from contract
  const slideLayoutIssues = osSlides.map((s, i) => {
    const issues = [];
    const titleLen = (s.title || '').length;
    if (titleLen > 28) issues.push(`titleLen=${titleLen}`);
    const bullets = s.bullets || [];
    if (bullets.length > 6) issues.push(`bulletsCount=${bullets.length}`);
    const longB = bullets.filter((b) => String(b).length > 65);
    if (longB.length) issues.push(`longBullets=${longB.map((b) => String(b).length).join(',')}`);
    if (s.table) {
      if ((s.table.rows || []).length > 7) issues.push(`tableRows=${s.table.rows.length}`);
      if ((s.table.headers || []).length > 6) issues.push(`tableCols=${s.table.headers.length}`);
    }
    return issues.length ? { page: i + 1, title: s.title, layout: s.layout, issues, hasImage: !!s.image, hasTable: !!s.table } : null;
  }).filter(Boolean);
  check('AC15_slides_matrix_D', osSlides.length >= 33 && osSlides.length <= 38 && ssSlides.length >= 33 && ssSlides.length <= 38 &&
    matrix.length >= 22 && missingCodes.length === 0 && badRefs.length === 0, {
    officialSlides: osSlides.length, secondSlides: ssSlides.length, matrixLen: matrix.length, missingCodes, badRefs,
    slideLayouts: osSlides.map((s, i) => ({ page: i + 1, title: s.title, layout: s.layout, hasTable: !!s.table, hasImage: !!s.image, bulletsLen: (s.bullets || []).length, maxBulletLen: Math.max(0, ...(s.bullets || []).map((b) => String(b).length)), subtitleLen: (s.subtitle || '').length })),
    slideLayoutIssues
  });

  // AC-22 boundary parse & rebalance edge
  const edgeParse = {};
  for (const [tag, txt] of [['empty', ''], ['short500_100', '做个 500 人活动，预算 100 万'], ['long10000', '活动方案需求测试文本，预算规模与人数待定。'.repeat(360).slice(0, 10000)]]) {
    const tA = Date.now();
    let out = null, err = null;
    try { out = core.parseBrief(txt); } catch (e) { err = String(e); }
    edgeParse[tag] = { err, ms: Date.now() - tA, peopleTotal: out?.peopleTotal, budgetTotalWan: out?.budgetTotalWan, audienceLen: out?.audienceGroups?.length };
  }
  R.details.edgeParse = edgeParse;
  check('AC22_boundary_D', !edgeParse.empty.err && !edgeParse.short500_100.err && !edgeParse.long10000.err &&
    edgeParse.short500_100.peopleTotal === 500 && edgeParse.short500_100.budgetTotalWan === 100 &&
    edgeInputs.every((e) => e.noNaN), { edgeParse, edgeNoNaNOk: edgeInputs.every((e) => e.noNaN) });

} catch (e) {
  R.fatalError = String(e && e.stack || e);
  console.error('FATAL:', R.fatalError);
}

fs.writeFileSync(path.join(QA_DIR, 'engine-results.json'), JSON.stringify(R, null, 2), 'utf8');
console.log('=== QA-R2 ENGINE CHECKS SUMMARY ===');
let pass = 0, fail = 0;
for (const [k, v] of Object.entries(R.checks)) {
  if (v.pass) pass++; else fail++;
  console.log(`${v.pass ? 'PASS' : 'FAIL'} ${k}`);
}
console.log(`TOTAL pass=${pass} fail=${fail}; fatal=${R.fatalError || 'none'}`);
console.log('genMs:', JSON.stringify(R.meta.genMs), 'secondCandidatesExpectedMatch:', JSON.stringify(R.details.secondCandidatesExpectedMatch?.matchesPromptTrio));
