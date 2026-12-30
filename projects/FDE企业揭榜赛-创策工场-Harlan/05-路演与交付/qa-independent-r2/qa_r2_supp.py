# -*- coding: utf-8 -*-
import json, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

PROOT = Path(r"D:\xiaohuanxiong\opc-2026winter\.worktree\fde-01-mvp\projects\FDE企业揭榜赛-创策工场-Harlan")
PITCH = PROOT / "04-数据与原型" / "pitch-forge"
QA_DIR = PROOT / "05-路演与交付" / "qa-independent-r2"
CHROME = r"C:\Users\yx\.office-raccoon\agent\browsers\chromium-1226\chrome-win64\chrome.exe"

out = {}
node_js = r"""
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
"""
npath = QA_DIR / "qa_r2_supp_node.cjs"
npath.write_text(node_js, encoding="utf-8")
nr = subprocess.run(["node", str(npath), str(PITCH)], capture_output=True, text=True, encoding="utf-8", timeout=60)
out["node"] = json.loads(nr.stdout) if nr.returncode == 0 else {"err": nr.stderr}
print("m8Official score lines:")
for l in out["node"].get("m8OfficialLines", []):
    print("  ", l["kind"], l.get("heading"), "=>", l["content"][:260])
print("m8Second score lines:")
for l in out["node"].get("m8SecondLines", []):
    print("  ", l["kind"], l.get("heading"), "=>", l["content"][:260])
print("expJsons:", json.dumps(out["node"].get("expJsons"), ensure_ascii=False))

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CHROME, headless=True, args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto((PITCH / "index.html").as_uri(), wait_until="load")
    pg.wait_for_function("() => window.__PF_READY === true")
    pg.click("#nav-visual")
    pg.locator("#view-visual .visual-card").nth(1).click()
    pg.wait_for_timeout(80)
    orig_prompt = pg.locator("#visual-prompt-input").input_value()
    test_prompt = "QA-R2短Prompt全量替换验证：靛青主色 + 星河主舞台 + AI 生成"
    rev0 = pg.evaluate("() => window.__PF_TEST__.getState().revisions.length")
    pg.fill("#visual-prompt-input", test_prompt)
    pg.click("#btn-apply-prompt")
    pg.wait_for_timeout(150)
    res_prompt = pg.evaluate("""(tp) => {
        const card = document.querySelector('#view-visual .visual-card[data-visual-id="stage-overview"]');
        const pel = card ? card.querySelector('.visual-prompt') : null;
        const s = window.__PF_TEST__.getState();
        return {
            cardPromptText: pel ? pel.innerText : null,
            cardPromptTitle: pel ? pel.getAttribute('title') : null,
            taVal: document.getElementById('visual-prompt-input').value,
            visualPromptsState: s.visualPrompts,
            revisionsLen: s.revisions.length,
            revHasPromptText: s.revisions.slice(0,3).some(r => JSON.stringify(r).includes('QA-R2短Prompt')),
            metaPromptUpdated: (window.PF_DATA.visuals || []).find(v => v.id === 'stage-overview')?.prompt === tp,
        };
    }""", test_prompt)
    res_prompt["revDelta"] = res_prompt["revisionsLen"] - rev0

    pg.fill("#visual-prompt-input", orig_prompt + " [QA-R2 尾部追加标记]")
    pg.click("#btn-apply-prompt")
    pg.wait_for_timeout(100)
    res_prompt2 = pg.evaluate("""() => {
        const card = document.querySelector('#view-visual .visual-card[data-visual-id="stage-overview"]');
        const pel = card ? card.querySelector('.visual-prompt') : null;
        const s = window.__PF_TEST__.getState();
        return {
            titleAttrEndsWithMark: pel ? pel.getAttribute('title').endsWith('[QA-R2 尾部追加标记]') : false,
            statePromptEndsWithMark: s.visualPrompts?.['stage-overview']?.endsWith('[QA-R2 尾部追加标记]'),
            textLen: pel ? pel.innerText.length : 0,
            textEqualsTruncate150: pel ? pel.innerText === s.visualPrompts['stage-overview'].slice(0, 150) || pel.innerText.length <= 155 : false,
            domTextEndsWith: pel ? pel.innerText.slice(-15) : null,
        };
    }""")
    print("Prompt full replace verify:", json.dumps(res_prompt, ensure_ascii=False))
    print("Prompt title-attr verify:", json.dumps(res_prompt2, ensure_ascii=False))

    pg.click("#nav-copy")
    pg.wait_for_timeout(100)
    struct_info = pg.evaluate("""() => ({
        compareTableText: document.getElementById('structure-compare-table')?.innerText.slice(0, 800),
        structureOptionsCount: document.querySelectorAll('#structure-options .structure-card').length,
        structureOptionsText: document.getElementById('structure-options')?.innerText.slice(0, 400),
    })""")
    print("Structure compare:", json.dumps(struct_info, ensure_ascii=False)[:1600])
    print("pageerrors:", errs)

    out["promptFullReplace"] = res_prompt
    out["promptTitleAttr"] = res_prompt2
    out["structureCompare"] = struct_info
    out["pageerrors"] = errs
    ctx.close()
    br.close()

# Also check AC-08 "5 个传播阶段/指标等在页面上可点击查看" - click m3 and inspect all tabs/sub-buttons in module-render
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CHROME, headless=True, args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.goto((PITCH / "index.html").as_uri(), wait_until="load")
    pg.wait_for_function("() => window.__PF_READY === true")
    pg.click("#nav-copy")
    for m in ["m3", "m4", "m6"]:
        pg.click(f'[data-module="{m}"]')
        pg.wait_for_timeout(80)
        info = pg.evaluate("""() => {
            const r = document.getElementById('module-render');
            const btns = Array.from(r.querySelectorAll('button, summary, [role="button"], [data-subtab], details'));
            const html = r.innerHTML;
            return {
                textLen: r.innerText.length,
                interactiveCount: btns.length,
                detailsCount: r.querySelectorAll('details').length,
                tagsSample: Array.from(r.querySelectorAll('*')).slice(0, 15).map(e => e.tagName + '.' + String(e.className).slice(0, 20)),
                hasTable: r.querySelectorAll('table').length,
            };
        }""")
        print(f"Module {m} render structure:", json.dumps(info, ensure_ascii=False)[:500])
        out[f"{m}_renderInfo"] = info
    ctx.close()
    br.close()

(QA_DIR / "supplementary-results.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
print("Saved supplementary-results.json")
