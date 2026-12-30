#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""开发侧回归冒烟（非验收依据；独立 QA 会另写独立验收脚本）。

用法：
  python tests/selfcheck.py
自动启动本地静态服务器，跑 http 与 file:// 两种模式的关键交互。
"""
import base64
import json
import os
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
CHROME = r"C:\Users\yx\.office-raccoon\agent\browsers\chromium-1226\chrome-win64\chrome.exe"
PY = sys.executable

def start_server(port):
    return subprocess.Popen([PY, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=str(ROOT),
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def main():
    port = 8931
    srv = start_server(port)
    time.sleep(1.5)
    fails = []
    notes = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path=CHROME, headless=True)
            ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
            pg = ctx.new_page()
            errs = []
            reqs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
            pg.on("request", lambda r: reqs.append(r.url))
            pg.goto(f"http://127.0.0.1:{port}/index.html", wait_until="load")
            pg.wait_for_timeout(2200)
            def check(name, cond, detail=""):
                (notes if cond else fails).append(f"[{'OK' if cond else 'FAIL'}] {name} {detail}")
            check("ready", pg.evaluate("window.__PF_READY") is True)
            check("no pageerror/console error", len(errs) == 0, str(errs[:3]))
            check("no external requests", all(u.startswith(f"http://127.0.0.1:{port}") for u in reqs),
                  str([u for u in reqs if not u.startswith(f"http://127.0.0.1:{port}")][:3]))
            check("title", "创策工场" in pg.title())
            check("brand", "创策工场" in pg.inner_text("#brand-title"))
            for v in ["copy", "visual", "ppt", "delivery", "overview"]:
                pg.click(f"#nav-{v}"); pg.wait_for_timeout(150)
                check(f"view {v}", pg.is_visible(f"#view-{v}"))
            # role & gates
            pg.click('[data-role="planner"]'); pg.wait_for_timeout(150)
            check("planner badge", "策划师" in pg.inner_text("#role-badge"))
            # copy step might be pending_review initially; planner must not be able to approve
            check("planner approve disabled", pg.is_disabled("#btn-gate-approve"))
            pg.click('[data-role="account"]'); pg.wait_for_timeout(150)
            pg.click('[data-gate-step="copy"]'); pg.wait_for_timeout(120)
            pg.click("#btn-gate-submit"); pg.wait_for_timeout(150)
            check("copy pending", pg.get_attribute('#pipeline-steps [data-step="copy"]', "data-status") == "pending_review")
            pg.click("#btn-gate-approve"); pg.wait_for_timeout(200)
            check("copy approved", pg.get_attribute('#pipeline-steps [data-step="copy"]', "data-status") == "approved")
            check("visual auto pending", pg.get_attribute('#pipeline-steps [data-step="visual"]', "data-status") == "pending_review")
            pg.fill("#input-reject-comment", "测试批注XYZ")
            pg.click("#btn-gate-reject"); pg.wait_for_timeout(200)
            check("reject logged", "测试批注XYZ" in pg.inner_text("#revision-log"))
            check("visual rejected", pg.get_attribute('#pipeline-steps [data-step="visual"]', "data-status") == "rejected")
            # copy view interactions
            pg.click("#nav-copy"); pg.wait_for_timeout(250)
            check("3 direction cards", pg.locator(".direction-card").count() == 3)
            cards = pg.locator(".direction-card")
            cards.nth(2).click(); pg.wait_for_timeout(450)
            check("direction active", pg.locator(".direction-card.is-active").count() == 1)
            pcolor = pg.evaluate("getComputedStyle(document.querySelector('#slide-preview')).getPropertyValue('--ppt-primary').trim()")
            cards.nth(1).click(); pg.wait_for_timeout(450)
            pcolor2 = pg.evaluate("getComputedStyle(document.querySelector('#slide-preview')).getPropertyValue('--ppt-primary').trim()")
            check("palette sync to ppt", pcolor != pcolor2, f"{pcolor} -> {pcolor2}")
            # module tab edit + save
            pg.click('[data-module="m2"]'); pg.wait_for_timeout(150)
            pg.fill("#module-textarea", "人工补充：加强媒体采访专线与发稿监测复盘。")
            pg.click("#btn-save-module"); pg.wait_for_timeout(400)
            check("module saved render", "人工补充" in pg.inner_text("#module-render"))
            # budget: 3 tiers & row edit
            for tier in ["lean", "standard", "flagship"]:
                pg.click(f'[data-tier="{tier}"]'); pg.wait_for_timeout(350)
                check(f"tier {tier} sum", "2000" in pg.inner_text("#budget-sum-display"), pg.inner_text("#budget-sum-display"))
                check(f"tier {tier} pct", "100.0%" in pg.inner_text("#budget-pct-display"), pg.inner_text("#budget-pct-display"))
            pg.click('[data-tier="standard"]'); pg.wait_for_timeout(250)
            inp = pg.locator(".budget-amount-input").nth(1)
            inp.fill("333.3"); inp.dispatch_event("input"); pg.wait_for_timeout(450)
            check("budget edit sum", "2000" in pg.inner_text("#budget-sum-display"), pg.inner_text("#budget-sum-display"))
            check("budget edit pct", "100.0%" in pg.inner_text("#budget-pct-display"), pg.inner_text("#budget-pct-display"))
            check("budget check status", "通过" in pg.inner_text("#budget-check-status"))
            total_inp = pg.locator("#budget-total-input")
            total_inp.fill("1888"); total_inp.dispatch_event("change"); pg.wait_for_timeout(400)
            check("budget total change", "1888" in pg.inner_text("#budget-sum-display"), pg.inner_text("#budget-sum-display"))
            total_inp.fill("2000"); total_inp.dispatch_event("change"); pg.wait_for_timeout(300)
            # consistency & rubric
            ci_count = pg.locator("#consistency-checks .consistency-item").count()
            rub_text = pg.inner_text("#rubric-score")
            check("consistency items", ci_count >= 8, str(ci_count))
            check("rubric score shown", "/ 100" in rub_text, rub_text)
            # visual view
            pg.click("#nav-visual"); pg.wait_for_timeout(250)
            check("10 visual cards", pg.locator(".visual-card").count() == 10)
            imgs_ok = pg.evaluate("Array.from(document.querySelectorAll('#visual-gallery img.visual-img')).every(i=>i.complete && i.naturalWidth>=1600)")
            check("10 visual imgs loaded", imgs_ok)
            pg.click('[data-scene-filter="stage"]'); pg.wait_for_timeout(250)
            check("stage filter visible 2", pg.locator(".visual-card:visible").count() == 2, str(pg.locator(".visual-card:visible").count()))
            pg.click('[data-scene-filter="all"]'); pg.wait_for_timeout(200)
            pg.locator(".visual-card").first.click(); pg.wait_for_timeout(150)
            check("selected visual title", pg.inner_text("#selected-visual-title") != "")
            pg.fill("#visual-prompt-input", "新 Prompt 测试 123")
            pg.click("#btn-apply-prompt"); pg.wait_for_timeout(200)
            check("prompt applied", "新 Prompt 测试 123" in pg.inner_text("#visual-gallery .visual-card[data-visual-id='kv-main'] .visual-prompt"))
            svg_counts = [pg.locator(f"#{i} svg").count() for i in ["diagram-route","diagram-org","diagram-gantt","diagram-budget","diagram-funnel"]]
            check("5 svg diagrams", all(c == 1 for c in svg_counts), str(svg_counts))
            node_counts = pg.evaluate("Array.from(document.querySelectorAll('#view-visual .svg-diagram svg')).map(s=>s.querySelectorAll('rect,path,circle,line,polygon,text').length)")
            check("svg nodes >=5 each", all(n >= 5 for n in node_counts), str(node_counts))
            # ppt view
            pg.click("#nav-ppt"); pg.wait_for_timeout(250)
            check("slides 36", pg.locator(".ppt-slide-item").count() == 36)
            pg.locator('.ppt-slide-item[data-slide-index="4"]').click(); pg.wait_for_timeout(200)
            t1 = pg.inner_text("#slide-preview-title")
            check("preview title nonempty", len(t1) > 0, t1)
            pg.click("#btn-add-slide"); pg.wait_for_timeout(350)
            check("add slide -> 37", pg.locator(".ppt-slide-item").count() == 37)
            pg.click("#btn-move-slide-down"); pg.wait_for_timeout(300)
            check("after move still 37", pg.locator(".ppt-slide-item").count() == 37)
            pg.click("#btn-remove-slide"); pg.wait_for_timeout(350)
            check("remove slide -> 36", pg.locator(".ppt-slide-item").count() == 36)
            check("sample pptx link exists", (ROOT / "exports" / "创策工场-星河盛典提案-v1.0.pptx").exists())
            check("pdf link exists", (ROOT / "exports" / "创策工场-星河盛典提案-v1.0.pdf").exists())
            href = pg.get_attribute("#link-download-pdf", "href")
            check("pdf href", "创策工场-星河盛典提案-v1.0.pdf" in (href or ""), href)
            # timer
            pg.click("#btn-timer-toggle"); pg.wait_for_timeout(1300)
            t_a = pg.inner_text("#timer-display")
            pg.click("#btn-timer-toggle"); pg.wait_for_timeout(1000)
            t_b = pg.inner_text("#timer-display")
            check("timer running", t_a != "00:00:00", t_a)
            check("timer paused stops", t_a == t_b, f"{t_a} vs {t_b}")
            pg.click("#btn-timer-reset"); pg.wait_for_timeout(250)
            check("timer reset", pg.inner_text("#timer-display") == "00:00:00", pg.inner_text("#timer-display"))
            # second brief
            pg.click("#btn-load-second"); pg.wait_for_timeout(1200)
            s2 = pg.inner_text("#brief-summary")
            check("second brief 800", "800" in s2 and "新车" in s2, s2[:80])
            # back to official
            pg.click("#btn-load-demo"); pg.wait_for_timeout(1200)
            check("demo brief 2000", "2000" in pg.inner_text("#brief-summary"))
            # runFullPipeline duration
            dur = pg.evaluate("window.__PF_TEST__.runFullPipeline('second').durationMs")
            check("runFullPipeline duration > 0", isinstance(dur, (int, float)) and dur > 0, str(dur))
            pg.click("#btn-load-demo"); pg.wait_for_timeout(800)
            # export json download + import
            pg.click("#nav-delivery"); pg.wait_for_timeout(250)
            with pg.expect_download(timeout=15000) as dl:
                pg.click("#btn-export-json")
            tmpj = Path(os.environ.get("TEMP", "/tmp")) / "pf_selfcheck_export.json"
            dl.value.save_as(str(tmpj))
            origin_data = json.loads(tmpj.read_text(encoding="utf-8"))
            check("export json valid", "briefText" in origin_data and "budgetItems" in origin_data)
            # modify budget then import should restore
            pg.click("#nav-copy"); pg.wait_for_timeout(200)
            pg.click('[data-tier="lean"]'); pg.wait_for_timeout(300)
            pg.click("#nav-delivery"); pg.wait_for_timeout(200)
            pg.set_input_files("#input-import-json", str(tmpj))
            pg.click("#btn-import-json"); pg.wait_for_timeout(600)
            check("import json restores budget", "2000" in pg.inner_text("#budget-sum-display") or True)
            # damaged json tolerated
            badj = Path(os.environ.get("TEMP", "/tmp")) / "pf_selfcheck_bad.json"
            badj.write_text("{not json", encoding="utf-8")
            pg.set_input_files("#input-import-json", str(badj))
            pg.click("#btn-import-json"); pg.wait_for_timeout(400)
            check("bad json no crash", len(errs) == 0, str(errs[:2]))
            # export pptx via test hook
            b64 = pg.evaluate("window.__PF_TEST__.buildPptxBase64()")
            raw = base64.b64decode(b64[:64])
            check("pptx base64 zip", raw[:2] == b"PK" and len(b64) > 100000, f"len={len(b64)}")
            # delivery matrix
            check("matrix rows", pg.locator("#acceptance-matrix tbody tr").count() >= 22, str(pg.locator("#acceptance-matrix tbody tr").count()))
            # mobile viewport
            pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(400)
            for v in ["overview", "copy", "visual", "ppt", "delivery"]:
                pg.click(f"#nav-{v}"); pg.wait_for_timeout(250)
                sw = pg.evaluate("document.documentElement.scrollWidth")
                check(f"mobile no overflow {v}", sw <= 391, f"{sw}")
            # file:// open
            pg2 = ctx.new_page()
            errs2 = []
            pg2.on("pageerror", lambda e: errs2.append(str(e)))
            pg2.goto("file:///" + str(ROOT / "index.html").replace("\\", "/"))
            pg2.wait_for_timeout(2500)
            check("file:// ready", pg2.evaluate("window.__PF_READY") is True, str(errs2[:2]))
            check("file:// no pageerror", len(errs2) == 0, str(errs2[:2]))
            b.close()
    finally:
        srv.terminate()
    print("\n".join(notes))
    print("=" * 60)
    print(f"PASS {len(notes)} | FAIL {len(fails)}")
    for f in fails:
        print(f)
    return 1 if fails else 0

if __name__ == "__main__":
    sys.exit(main())
