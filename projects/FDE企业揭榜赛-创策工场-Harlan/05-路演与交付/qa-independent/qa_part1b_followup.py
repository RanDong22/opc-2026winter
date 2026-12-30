# -*- coding: utf-8 -*-
"""qa_part1b_followup.py — 对 part1 中需精确取证的 AC 项做补充验证并合并结果。"""
import json, os, subprocess, sys

QA_DIR = os.path.dirname(os.path.abspath(__file__))
P = os.path.abspath(os.path.join(QA_DIR, "..", ".."))
PF = os.path.join(P, "04-数据与原型", "pitch-forge")

JS = r"""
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
"""

def main():
    jsp = os.path.join(QA_DIR, "qa_part1b_node.cjs")
    open(jsp, "w", encoding="utf-8").write(JS)
    pr = subprocess.run(["node", jsp, PF.replace("\\", "/")], capture_output=True, text=True, encoding="utf-8")
    if pr.returncode != 0:
        print(pr.stderr[-3000:]); sys.exit(1)
    D = json.loads(pr.stdout)
    res_path = os.path.join(QA_DIR, "qa_part1_result.json")
    data = json.load(open(res_path, encoding="utf-8"))
    byid = {r["id"]: r for r in data["results"]}

    # AC-03.2 revised
    a = D["ac03_2"]
    cityContentDiff = a["cityContentDiff"]
    p2 = D["p2leak"]
    leakWords = ["获奖博主", "粉丝矛盾", "应援", "获奖博主专访"]
    leakCtx = [c for c in p2["contexts"] if any(w in c for w in ["获奖博主", "粉丝矛盾", "应援", "粉丝团", "博主招募", "粉丝招募"])]
    ac03_ok = all([a["directionNameDiff"], a["sloganDiff"], a["structureDiff"], a["budgetWeightsDiff"], a["guestsDiff"], cityContentDiff, a["rundownDiff"]]) and a["cityVenueNamesSame"]
    byid["AC-03.2"].update({
        "desc": "第二 Brief 提案在主题名/活动结构/预算权重/嘉宾/城市内容/rundown 均有实质差异（城市候选名单相同但内容全部差异化改写）",
        "pass": bool(ac03_ok),
        "detail": {**a, "p2LeakCounts": p2["counts"], "p2LeakCtx": leakCtx[:8], "p2rec": D["p2rec"], "p2awardsSample": D["p2awards"][:5]}})
    # new row AC-03.3b: template leak judgement
    data["results"].append({
        "id": "AC-03.3b",
        "desc": "第二 Brief 文案无官方场景模板残留词（要求不出现「博主粉丝年度盛典/平台博主荣誉」照抄错误）",
        "pass": len(leakCtx) == 0,
        "detail": {"p2LeakCounts": p2["counts"], "suspectContexts": leakCtx[:10]}})
    # AC-06.3 revised
    dir_ok = D["dirCheck"]["allDiff"] and D["dirPair"]["minDiff"] >= 5
    byid["AC-06.3"].update({
        "desc": "第二 Brief 3 个方向名称与官方 3 方向完全不同、相互至少 5 维差异（不照搬星河共鸣计划）",
        "pass": bool(dir_ok),
        "detail": D["dirCheck"] | {"minDiff": D["dirPair"]["minDiff"]}})
    # AC-10.2 / AC-10.3 tick-based
    t = D["ac10"]
    tick_ok = (t["rb300"]["ticks"] == t["rb300"]["targetTicks"] and t["rb1888"]["ticks"] == t["rb1888"]["targetTicks"]
               and t["rb300"]["neg"] == 0 and t["rb1888"]["neg"] == 0
               and t["rb300"]["pctTicks"] == 1000 and t["rb1888"]["pctTicks"] == 1000
               and t["rb300"]["changedKeep"] == 300.7 and t["rb1888"]["changedKeep"] == 300.7
               and t["random30"]["tickFails"] == 0 and t["random30"]["pctFails"] == 0)
    byid["AC-10.2"].update({
        "desc": "rebalanceBudget 改 300.7 / 总额 1888：0.1 万刻度下分项和严格=目标、无负数、pct 和=100.0、改行值保持（另记录 float 与 0.1pp 舍入说明）",
        "pass": bool(tick_ok and t["rb300"]["validateOk"] and t["rb1888"]["validateOk"]),
        "detail": {"rb300": t["rb300"], "rb1888": t["rb1888"], "random30": t["random30"],
                   "note": "floatSum 因 IEEE754 为 1999.9999999999998 / 1888.0000000000002，以 0.1 万 tick 计完全精确；rb300 有 1 行 pct 5.8 vs 期望 5.9（最大余数法保证合计=100.0 的取舍）"}})
    tier_ok = all(t[k]["ticks"] == 20000 and t[k]["pctTicks"] == 1000 and 10 <= t[k]["n"] <= 14 for k in ["lean", "standard", "flagship"]) and len({t[k]["weights"] for k in ["lean", "standard", "flagship"]}) == 3
    t2ok = all(D["ac10second"][k]["ticks"] == 8000 and D["ac10second"][k]["pctTicks"] == 1000 for k in ["lean", "standard", "flagship"])
    byid["AC-10.3"].update({
        "desc": "lean/standard/flagship 三档：0.1 万刻度下各自配平 2000 与 100.0%、权重互异；第二 Brief 三档配平 800",
        "pass": bool(tier_ok and t2ok),
        "detail": {k: {"ticks": t[k]["ticks"], "pctTicks": t[k]["pctTicks"], "n": t[k]["n"], "floatSum": t[k]["floatSum"]} for k in ["lean", "standard", "flagship"]} | {"secondBrief": D["ac10second"]}})
    # AC-12.3
    rb = D["rubric"]
    byid["AC-12.3"].update({
        "pass": bool(85 <= rb["goodScore"] <= 100 and rb["goodN"] >= 10 and not rb["goodFails"] and rb["propScore"] is not None and rb["badScore"] < rb["goodScore"] and rb["badFails"]),
        "detail": rb})
    # AC-13.2
    v = D["visuals"]
    byid["AC-13.2"].update({
        "pass": bool(v["n"] == 10 and not v["bad"] and not v["missingFile"]),
        "detail": v})
    # AC-09 rank consistency new row
    r1, r2 = D["rank1"], D["rank2"]
    def rank_bad(rr):
        return [x for x in rr if x["textRank"] and int(x["textRank"]) != x["scoreRank"]]
    rb1, rb2 = rank_bad(r1), rank_bad(r2)
    wsmax1 = max(x["minDiff"] for x in D["ws1"]["cands"])
    wsmax2 = max(x["minDiff"] for x in D["ws2"]["cands"])
    data["results"].append({
        "id": "AC-09.4",
        "desc": "城市候选 weightedScore 与「综合推荐排名第 N」文本一致（按加权分降序）；且第二 Brief 亦满足加权计算一致",
        "pass": len(rb1) == 0 and len(rb2) == 0,
        "detail": {"official": r1, "second": r2, "rankMismatchOfficial": rb1, "rankMismatchSecond": rb2, "wsMaxDiffOfficial": wsmax1, "wsMaxDiffSecond": wsmax2}})
    data["passed"] = sum(1 for r in data["results"] if r.get("pass"))
    data["total"] = len(data["results"])
    json.dump(data, open(res_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("== UPDATED PART1 ==")
    for r in data["results"]:
        print(("PASS" if r["pass"] else "FAIL"), r["id"], "-", r["desc"][:60])
    print("rank1:", json.dumps(r1, ensure_ascii=False))
    print("rank2:", json.dumps(r2, ensure_ascii=False))
    print("wsMaxDiff:", wsmax1, wsmax2)
    print("p2leak counts:", json.dumps(p2["counts"], ensure_ascii=False))
    print("p2 leak ctx:", json.dumps(leakCtx[:8], ensure_ascii=False))
    print("rubric:", json.dumps(rb, ensure_ascii=False))
    print("visuals:", json.dumps(v, ensure_ascii=False)[:400])
    print("zh:", json.dumps(D["zh"], ensure_ascii=False))
    print(f"TOTAL {data['passed']}/{data['total']}")

if __name__ == "__main__":
    main()
