
const fs = require('fs'), path = require('path');
const PITCH = process.argv[2];
global.fflate = require(PITCH + '/vendor/fflate.umd.js');
const PF_DATA = require(PITCH + '/data/briefs.js');
const core = require(PITCH + '/assets/core.js');
const pipeline = require(PITCH + '/assets/pipeline.js');
const ob = core.parseBrief(PF_DATA.officialBriefText), sb = core.parseBrief(PF_DATA.secondBriefText);
const op = pipeline.generateProposal(ob, 'auto'), sp = pipeline.generateProposal(sb, 'auto');
function m8Details(p, label) {
  const m8 = p.modules.find(m => m.id === 'm8');
  const allCities = ['上海','北京','深圳','广州','杭州','成都','武汉','西安','南京','重庆','苏州','青岛','厦门','长沙','天津','沈阳','宁波','三亚','昆明','海口','合肥','郑州','济南','大连','福州','无锡','佛山','东莞','常州','贵阳','南宁','哈尔滨','长春','南昌','石家庄','太原','兰州','乌鲁木齐','呼和浩特','银川','西宁','拉萨'];
  const m8Full = JSON.stringify({summary: m8.summary, blocks: m8.blocks});
  const decNums = [...new Set((m8Full.match(/\d{2}\.\d{2}/g) || []))];
  const lines = [];
  for (const b of m8.blocks || []) {
    if (b.text) lines.push(b.text);
    if (b.items) lines.push(...b.items);
    if (b.rows) for (const r of b.rows) lines.push(r.join(' | '));
  }
  const candLineChecks = p.cities.candidates.map(c => {
    const cl = lines.filter(l => l.includes(c.venue) || (c.city === '广州' && l.includes('广交会')) || (c.city === '成都' && l.includes('世纪城')));
    const wrong = cl.filter(l => (l.match(/\d{2}\.\d{2}/g) || []).some(n => p.cities.candidates.some(oc => oc.venue !== c.venue && Math.abs(Number(n) - oc.weightedScore) < 0.01)));
    return { venue: c.venue, expectedWs: c.weightedScore, lineCount: cl.length, wrongScoreLines: wrong };
  });
  return { label, m8Title: m8.title, m8Summary: m8.summary, citiesMentionedInM8: allCities.filter(c => m8Full.includes(c)), decNumsInM8: decNums, candLineChecks };
}
const tiersInfo = (op.sponsorship.tiers||[]).map(t => ({level: t.level, name: t.name, priceWan: t.priceWan, rightsLen: (t.rights||[]).length, naming: t.naming, exposure: t.exposure}));
const zFields = ['goal','participation','queue','staffing','equipment','mediaOutput','brandIntegration'];
const zonesStats = zFields.map(f => {
  const vals = op.zones.map(z => String(z[f]));
  const pj = [];
  for (let i=0;i<vals.length;i++) for (let j=i+1;j<vals.length;j++) {
    const sa = new Set(); for(let k=0;k+10<=vals[i].length;k+=5) sa.add(vals[i].slice(k,k+10));
    const sb = new Set(); for(let k=0;k+10<=vals[j].length;k+=5) sb.add(vals[j].slice(k,k+10));
    const inter = [...sa].filter(x=>sb.has(x)).length; const uni = new Set([...sa,...sb]).size || 1;
    pj.push(inter/uni);
  }
  return { field: f, minLen: Math.min(...vals.map(v=>v.length)), uniq: new Set(vals).size, maxPairJaccard: Number(Math.max(...pj).toFixed(3)) };
});
const expDir = path.join(PITCH, 'exports');
const expJsonSummary = fs.readdirSync(expDir).filter(f => f.endsWith('.json')).map(f => {
  try { const j = JSON.parse(fs.readFileSync(path.join(expDir, f), 'utf-8')); return { file: f, ok: true, people: j.brief && j.brief.peopleTotal, budgetWan: j.brief && j.brief.budgetTotalWan, dirId: j.directionId, slidesLen: Array.isArray(j.slides) ? j.slides.length : null, proposalModules: j.proposal && j.proposal.modules ? j.proposal.modules.length : null }; }
  catch (e) { return { file: f, ok: false, err: String(e) }; }
});
const expMdSummary = fs.readdirSync(expDir).filter(f => f.endsWith('.md')).map(f => {
  const t = fs.readFileSync(path.join(expDir, f), 'utf-8');
  return { file: f, chars: t.length, cjk: (t.match(/[\u4e00-\u9fa5]/g)||[]).length, ell: (t.split('…').length-1), todo: (t.split('TODO').length-1), hasAll9: ['活动定位','招募','传播','招商','活动形式','嘉宾','表演','城市','交通'].every(k => t.includes(k)) };
});
const offNoRaw = JSON.parse(JSON.stringify(op));
if (offNoRaw.brief) offNoRaw.brief.rawText = '';
const cjkJsonNoRaw = (JSON.stringify(offNoRaw).match(/[\u4e00-\u9fa5]/g)||[]).length;
const md = pipeline.buildMarkdown(op);
console.log(JSON.stringify({
  m8Official: m8Details(op, 'official'),
  m8Second: m8Details(sp, 'second'),
  tiersInfo, zonesStats, expJsonSummary, expMdSummary,
  cjkJsonTotal: (JSON.stringify(op).match(/[\u4e00-\u9fa5]/g)||[]).length,
  cjkJsonNoRaw, mdLen: md.length, mdCjk: (md.match(/[\u4e00-\u9fa5]/g)||[]).length,
  cjkExcludingBriefAndModules: (() => {
    const clone = JSON.parse(JSON.stringify(op)); if (clone.brief) clone.brief.rawText=''; clone.modules=[];
    return (JSON.stringify(clone).match(/[\u4e00-\u9fa5]/g)||[]).length;
  })(),
}, null, 2));
