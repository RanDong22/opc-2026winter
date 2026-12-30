
const PITCH = process.argv[2];
global.fflate = require(PITCH + '/vendor/fflate.umd.js');
const PF_DATA = require(PITCH + '/data/briefs.js');
const core = require(PITCH + '/assets/core.js');
const pipeline = require(PITCH + '/assets/pipeline.js');
const ob = core.parseBrief(PF_DATA.officialBriefText);
const op = pipeline.generateProposal(ob, 'auto');
const os = pipeline.generateSlides(op);
const p34 = os[33];
const p22 = os[21], p23 = os[22];
console.log(JSON.stringify({
  p34: {title: p34.title, subtitle: p34.subtitle, bullets: p34.bullets, table: p34.table ? {headers: p34.table.headers, rows: p34.table.rows.length} : null, notes: (p34.notes||'').slice(0,300)},
  p22: {title: p22.title, subtitle: p22.subtitle, tableHeaders: p22.table && p22.table.headers, rowsLen: p22.table && p22.table.rows.length, bullets: p22.bullets},
  p23rows: p23.table && p23.table.rows.length,
  p11: {title: os[10].title, bullets: os[10].bullets},
  maxTitleLen: Math.max(...os.map(s => (s.title||'').length)),
  maxBullets: Math.max(...os.map(s => (s.bullets||[]).length)),
  maxBulletLen: Math.max(...os.flatMap(s => (s.bullets||[]).map(b => String(b).length))),
  maxTableRows: Math.max(...os.filter(s=>s.table).map(s => s.table.rows.length)),
  maxTableCols: Math.max(...os.filter(s=>s.table).map(s => s.table.headers.length)),
  tablePages: os.filter(s=>s.table).map((s,i)=>s.index+1 + ':' + s.table.rows.length + 'x' + s.table.headers.length),
  m9refs: pipeline.buildAcceptanceMatrix(op).find(m=>m.code==='m9'),
  e1refs: pipeline.buildAcceptanceMatrix(op).find(m=>m.code==='e1'),
}, null, 2));
