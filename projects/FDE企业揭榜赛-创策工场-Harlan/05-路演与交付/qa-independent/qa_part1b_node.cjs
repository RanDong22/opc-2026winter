
'use strict';
const fs=require('fs'), path=require('path');
const PF=process.argv[2];
const D=require(PF+'/data/briefs.js');
const core=require(PF+'/assets/core.js');
const pl=require(PF+'/assets/pipeline.js');
const b1=core.parseBrief(D.officialBriefText), b2=core.parseBrief(D.secondBriefText);
const p1=pl.generateProposal(b1,'galaxy'), p2=pl.generateProposal(b2);
const d1=core.generateDirections(b1), d2=core.generateDirections(b2);
const OUT={};
const sk=['brand','transport','venue','hotel','cost','appeal'];
function wsCheck(p,name){const w=p.cities.weights, wsum=sk.reduce((a,k)=>a+Number(w[k]||0),0);
  return {name, weights:w, wsum, cands:p.cities.candidates.map(c=>{
    const raw=sk.reduce((a,k)=>a+Number(w[k]||0)*(c.scores||{})[k],0)/(wsum||1);
    const raw10=raw*10;
    const wsNum=Number(c.weightedScore);
    const diff=Math.min(Math.abs(raw-wsNum),Math.abs(raw10-wsNum),Math.abs(raw/10-wsNum));
    return {city:c.city,venue:c.venue,scores:c.scores,weightedScore:c.weightedScore,calcRaw:raw,calcRaw10:raw10,minDiff:diff,rec:String(c.recommendation||'').slice(0,70),rankTag:(String(c.recommendation||'').match(/排名第\s*(\d+)/)||[])[1]||null};
  })};
}
OUT.ws1=wsCheck(p1,'official'); OUT.ws2=wsCheck(p2,'second');
// rank consistency
function rankCheck(ws){const arr=ws.cands.slice().sort((a,b)=>Number(b.weightedScore)-Number(a.weightedScore));
  const actualRank=[]; arr.forEach((c,i)=>{const orig=ws.cands.findIndex(x=>x.city===c.city); actualRank[orig]=i+1;});
  return ws.cands.map((c,i)=>({city:c.city,weightedScore:c.weightedScore,scoreRank:actualRank[i],textRank:c.rankTag}))}
OUT.rank1=rankCheck(OUT.ws1); OUT.rank2=rankCheck(OUT.ws2);
// templates leaks in p2
const s2=JSON.stringify(p2);
const leakRe=/博主|粉丝|应援|打榜|星河|盛典/g; let m, hits=[];
while((m=leakRe.exec(s2))!==null && hits.length<80){ hits.push(s2.slice(Math.max(0,m.index-22), m.index+26)); }
const byWord={}; ['博主','粉丝','应援','打榜','星河','盛典'].forEach(w=>byWord[w]=s2.split(w).length-1);
OUT.p2leak={counts:byWord, contexts:hits};
// p2 recruitment groups & modules
OUT.p2rec=(p2.recruitment||[]).map(r=>r.group+' | target '+(r.targetCount||''));
OUT.p2awards=(p2.awards||[]).map(a=>a.name);
OUT.p2modTitles=(p2.modules||[]).map(x=>x.title);
// AC-06.3 revised check
OUT.dirCheck={d1:d1.map(x=>x.name), d2:d2.map(x=>x.name), allDiff: d2.every(x=>!d1.some(y=>y.name===x.name))};
OUT.dirPair={};
for(const ds of [d2]){ let mn=99; for(let i=0;i<ds.length;i++)for(let j=i+1;j<ds.length;j++){let c=0; const a=ds[i],b=ds[j];
  ['name','slogan','concept','visualStyle','spaceTone','story'].forEach(k=>{if(a[k]!==b[k])c++;}); if(a.palette.primary!==b.palette.primary)c++; if(JSON.stringify(a.activityStructure)!==JSON.stringify(b.activityStructure))c++; mn=Math.min(mn,c);} OUT.dirPair.minDiff=mn; }
// AC-10 tick-based
const bd=core.buildBudget(b1,'standard');
function ticks(o){return o.reduce((a,i)=>a+Math.round(i.amountWan*10),0);}
function pctTicks(o){return o.reduce((a,i)=>a+Math.round(i.pct*10),0);}
const tRes={};
['lean','standard','flagship'].forEach(t=>{const o=core.buildBudget(b1,t); tRes[t]={n:o.items.length, ticks:ticks(o.items), pctTicks:pctTicks(o.items), floatSum:o.items.reduce((a,i)=>a+i.amountWan,0), weights:o.items.map(i=>i.category+':'+i.pct).join(',')};});
const t2={}; ['lean','standard','flagship'].forEach(t=>{const o=core.buildBudget(b2,t); t2[t]={ticks:ticks(o.items), targetTicks:Math.round(b2.budgetTotalWan*10), pctTicks:pctTicks(o.items)};});
function rb(total, changed){
  let it=JSON.parse(JSON.stringify(bd.items)); it[0].amountWan=changed;
  const o=core.rebalanceBudget(it,total,it[0].id);
  const pctMis=o.map((x,i)=>{const exp=Math.round(x.amountWan/total*1000)/10; return Math.abs(x.pct-exp)>1e-9?{idx:i,cat:x.category,amt:x.amountWan,pct:x.pct,expected:exp}:null}).filter(Boolean);
  const neg=o.filter(x=>x.amountWan<0||!isFinite(x.amountWan)).length;
  const vb=core.validateBudget(o,total);
  return {total, changed, n:o.length, ticks:ticks(o), targetTicks:Math.round(total*10), pctTicks:pctTicks(o), floatSum:o.reduce((a,i)=>a+i.amountWan,0), changedKeep:o[0].amountWan, neg, pctMismatch:pctMis, validateOk:vb.ok, sumErrWan:Math.abs(ticks(o)/10-total)};
}
tRes.rb300=rb(2000,300.7); tRes.rb1888=rb(1888,300.7);
// random 30 ticks
let rf=0, rp=0; for(let k=0;k<30;k++){const T=1500+Math.floor(k*37.3); const cv=Math.round((100+((k*53.7)%400))*10)/10; let it=JSON.parse(JSON.stringify(bd.items)); it[0].amountWan=cv; const o=core.rebalanceBudget(it,T,it[0].id); if(ticks(o)!==Math.round(T*10))rf++; if(pctTicks(o)!==1000)rp++;}
tRes.random30={tickFails:rf,pctFails:rp};
OUT.ac10=tRes; OUT.ac10second=t2;
// AC-12.3 rubric
const good=pl.rubricCheck(p1);
const tam=JSON.parse(JSON.stringify(p1)); tam.budget.items[0].amountWan+=500; tam.modules=tam.modules.slice(0,8); tam.zones[0].goal=''; tam.budget.tiersComparison=[];
const bad=pl.rubricCheck(tam);
OUT.rubric={goodScore:good.score, goodN:(good.items||[]).length, goodFails:(good.items||[]).filter(i=>!i.pass).map(i=>i.id), propScore:p1.rubric&&p1.rubric.score, badScore:bad.score, badFails:(bad.items||[]).filter(i=>!i.pass).map(i=>i.id), itemIds:(good.items||[]).map(i=>i.id)};
// AC-13.2 visuals
const vis=D.visuals||[]; const legal=new Set(['kv','stage','market','zone','vip','material']);
OUT.visuals={n:vis.length, bad:vis.filter(v=>!(v.file&&legal.has(v.scene)&&v.prompt&&v.prompt.trim().length>10)).map(v=>v.id), missingFile:vis.filter(v=>!fs.existsSync(path.join(PF,v.file))).map(v=>v.file), scenes:vis.map(v=>v.scene), promptLen:vis.map(v=>String(v.prompt).length)};
// AC-03.2 revised: compare candidate content diff excluding city/venue names
const cA=p1.cities.candidates, cB=p2.cities.candidates;
OUT.ac03_2={
  directionNameDiff:p1.direction.name!==p2.direction.name,
  sloganDiff:p1.direction.slogan!==p2.direction.slogan,
  structureDiff:JSON.stringify(p1.structureOptions.map(s=>s.name))!==JSON.stringify(p2.structureOptions.map(s=>s.name)),
  budgetWeightsDiff:JSON.stringify(p1.budget.items.map(i=>i.category+':'+i.pct))!==JSON.stringify(p2.budget.items.map(i=>i.category+':'+i.pct)),
  guestsDiff:JSON.stringify(p1.guests)!==JSON.stringify(p2.guests),
  cityVenueNamesSame:JSON.stringify(cA.map(c=>c.city+'/'+c.venue))===JSON.stringify(cB.map(c=>c.city+'/'+c.venue)),
  cityContentDiff:JSON.stringify(cA)!==JSON.stringify(cB),
  rundownDiff:JSON.stringify(p1.rundown.items.map(i=>i.segment))!==JSON.stringify(p2.rundown.items.map(i=>i.segment)),
  cityNames:cA.map(c=>c.city+'/'+c.venue)
};
// zh count details
OUT.zh={zhCount:(JSON.stringify(p1).match(/[\u4e00-\u9fff]/g)||[]).length, mdLen:pl.buildMarkdown(p1).length, p2zh:(JSON.stringify(p2).match(/[\u4e00-\u9fff]/g)||[]).length};
process.stdout.write(JSON.stringify(OUT));
