# -*- coding: utf-8 -*-
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

PROOT = Path(r"D:\xiaohuanxiong\opc-2026winter\.worktree\fde-01-mvp\projects\FDE企业揭榜赛-创策工场-Harlan")
PITCH = PROOT / "04-数据与原型" / "pitch-forge"
QA_DIR = PROOT / "05-路演与交付" / "qa-independent-r2"
CHROME = r"C:\Users\yx\.office-raccoon\agent\browsers\chromium-1226\chrome-win64\chrome.exe"

out = {}
html = (PITCH / "index.html").read_text(encoding="utf-8")
import re
out["comm_ids_in_html"] = [m for m in re.findall(r'id="([^"]*(?:comm|metric|phase|warm|burst|longtail)[^"]*)"', html, re.I)][:30]
out["details_tags_html"] = len(re.findall(r"<details", html, re.I))
out["tab_like_attrs_html"] = {k: len(re.findall(k, html)) for k in [r'data-phase', r'data-comm', r'data-stage', r'role="tab"']}

appjs = (PITCH / "assets" / "app.js").read_text(encoding="utf-8")
out["app_comm_refs"] = [l.strip()[:160] for l in appjs.splitlines() if re.search(r"comm|warmup|longtail", l, re.I)][:40]

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CHROME, headless=True, args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto((PITCH / "index.html").as_uri(), wait_until="load")
    pg.wait_for_function("() => window.__PF_READY === true")
    pg.wait_for_timeout(150)

    pg.click("#nav-ppt")
    pg.wait_for_timeout(120)
    pg.locator("#ppt-slide-list .ppt-slide-item").nth(0).click()
    pg.wait_for_timeout(60)
    pg.click("#btn-add-slide")
    pg.wait_for_timeout(150)
    after_add = pg.evaluate("""() => {
        const s = window.__PF_TEST__.getState();
        const matrix = PF.pipeline.buildAcceptanceMatrix(s.proposal) || [];
        const m1 = matrix.find(m => m.code === 'm1');
        const d7 = matrix.find(m => m.code === 'd7');
        const lastSlideTitles = s.slides.slice(-2).map(x => x.title);
        return { slidesLen: s.slides.length, m1Refs: m1 ? m1.slideRefs : null, d7Refs: d7 ? d7.slideRefs : null,
                 m1InBounds: m1 ? m1.slideRefs.every(r => r >= 1 && r <= s.slides.length) : false,
                 maxRef: matrix.reduce((mx, m) => Math.max(mx, ...(m.slideRefs || [0])), 0),
                 domRowM1: Array.from(document.querySelectorAll('#acceptance-matrix tbody tr')).map(tr => tr.innerText.slice(0, 120)).find(t => t.trim().startsWith('m1')) || null,
                 lastSlideTitles };
    }""")
    # click delivery nav and read DOM row text for m1 / d7 (matrix is rendered lazily?)
    pg.click("#nav-delivery")
    pg.wait_for_timeout(120)
    dom_after_add = pg.evaluate("""() => Array.from(document.querySelectorAll('#acceptance-matrix tbody tr')).map(tr => ({code: (tr.querySelector('td')?.innerText || '').trim(), refs: Array.from(tr.querySelectorAll('td'))[3]?.innerText.trim() || ''})).filter(x => ['m1','m2','m3','d7','e3'].includes(x.code))""")

    # remove the added slide then re-check
    pg.click("#nav-ppt")
    pg.wait_for_timeout(100)
    pg.locator("#ppt-slide-list .ppt-slide-item").nth(1).click()
    pg.wait_for_timeout(60)
    pg.click("#btn-remove-slide")
    pg.wait_for_timeout(120)
    after_rem = pg.evaluate("""() => { const s = window.__PF_TEST__.getState(); return { slidesLen: s.slides.length, firstTitles: s.slides.slice(0,3).map(x=>x.title) }; }""")

    # AC-08 E: check whether comm phases/metrics have clickable elements anywhere in copy view
    pg.click("#nav-copy")
    pg.wait_for_timeout(120)
    interactive = pg.evaluate("""() => {
        const root = document.getElementById('view-copy');
        const els = Array.from(root.querySelectorAll('button, summary, [role="button"], [data-phase], [data-comm], details, a[href="#"]'));
        return { count: els.length, sample: els.slice(0, 25).map(e => ({tag: e.tagName, id: e.id, cls: String(e.className).slice(0,40), text: e.innerText.trim().slice(0,24)})) };
    }""")
    # click m3 and check whether there are phase/metric clickable tabs
    pg.click('[data-module="m3"]')
    pg.wait_for_timeout(100)
    m3_interactive = pg.evaluate("""() => {
        const r = document.getElementById('module-render');
        const els = Array.from(r.querySelectorAll('button, summary, [role="button"], details, [data-phase], [data-comm]'));
        return { count: els.length, hasWarmup: r.innerText.includes('预热期'), hasMetrics: r.innerText.includes('指标'), tables: r.querySelectorAll('table').length };
    }""")
    out["matrix_after_add"] = after_add
    out["matrix_dom_after_add"] = dom_after_add
    out["after_remove"] = after_rem
    out["copy_interactive"] = interactive
    out["m3_interactive"] = m3_interactive
    out["pageerrors"] = errs
    ctx.close()
    br.close()

(QA_DIR / "final-checks.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(out, ensure_ascii=False, indent=2)[:5000])
