
const PITCH = process.argv[2];
global.fflate = require(PITCH + '/vendor/fflate.umd.js');
const PF_DATA = require(PITCH + '/data/briefs.js');
const core = require(PITCH + '/assets/core.js');
const pipeline = require(PITCH + '/assets/pipeline.js');
const ob = core.parseBrief(PF_DATA.officialBriefText), sb = core.parseBrief(PF_DATA.secondBriefText);
const op = pipeline.generateProposal(ob, 'auto'), sp = pipeline.generateProposal(sb, 'auto');
const os = pipeline.generateSlides(op), ss = pipeline.generateSlides(sp);
function find(o, kw, path='', out=[]) {
  if (typeof o === 'string') { if (o.includes(kw)) out.push({path, snip: o.slice(Math.max(0,o.indexOf(kw)-25), o.indexOf(kw)+kw.length+35)}); }
  else if (Array.isArray(o)) o.forEach((v,i)=>find(v,kw,path+'['+i+']',out));
  else if (o && typeof o === 'object') Object.entries(o).forEach(([k,v])=>find(v,kw,path+'.'+k,out));
  return out;
}
console.log(JSON.stringify({
  offSmartCockpitProposal: find(op, '智能座舱').slice(0,10),
  offSmartCockpitSlides: find(os, '智能座舱').slice(0,10),
  secAnnualProposal: find(sp, '年度盛典').slice(0,10),
  secAnnualSlides: find(ss, '年度盛典').slice(0,10),
  offCheZhuSlides: find(os, '车主').slice(0,10),
  offCheZhuProposal: find(op, '车主').slice(0,10),
  offNestedOpen: find(op, '「「').map(x=>({path:x.path, snip:x.snip})),
  secNestedOpen: find(sp, '「「').map(x=>({path:x.path, snip:x.snip})),
  secBloggerSlides: find(ss, '博主').map(x=>({path:x.path, snip:x.snip})).slice(0,10),
}, null, 2));
