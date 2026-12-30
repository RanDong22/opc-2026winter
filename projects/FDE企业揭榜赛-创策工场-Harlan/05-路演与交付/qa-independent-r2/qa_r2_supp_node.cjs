
const fs = require('fs'), path = require('path');
const PITCH = process.argv[2];
global.fflate = require(PITCH + '/vendor/fflate.umd.js');
const PF_DATA = require(PITCH + '/data/briefs.js');
const core = require(PITCH + '/assets/core.js');
const pipeline = require(PITCH + '/assets/pipeline.js');
const ob = core.parseBrief(PF_DATA.officialBriefText), sb = core.parseBrief(PF_DATA.secondBriefText);
const op = pipeline.generateProposal(ob, 'auto'), sp = pipeline.generateProposal(sb, 'auto');
function m8Lines(p) {
  const m8 = p.modules.find(m => m.id === 'm8');
  const lines = [];
  for (const b of m8.blocks || []) {
    if (b.text) lines.push({ type: b.type, heading: b.heading, kind: 'text', content: b.text });
    if (b.items) b.items.forEach(it => lines.push({ type: b.type, heading: b.heading, kind: 'item', content: it }));
    if (b.rows) b.rows.forEach(r => lines.push({ type: b.type, heading: b.heading, kind: 'row', content: r.join(' | '), rawRow: r }));
  }
  return lines;
}
const expDir = path.join(PITCH, 'exports');
const expJsons = fs.readdirSync(expDir).filter(f => f.endsWith('.json')).map(f => {
  const j = JSON.parse(fs.readFileSync(path.join(expDir, f), 'utf-8'));
  return { file: f, topKeys: Object.keys(j), proposalType: typeof j.proposal, proposalKeys: j.proposal ? Object.keys(j.proposal) : null, hasBudgetItems: Array.isArray(j.budgetItems), hasProposalObj: !!(j.proposal && typeof j.proposal === 'object') };
});
console.log(JSON.stringify({ m8OfficialLines: m8Lines(op).filter(l => /\d{2}\.\d{2}/.test(l.content)), m8SecondLines: m8Lines(sp).filter(l => /\d{2}\.\d{2}/.test(l.content)), expJsons }, null, 2));
