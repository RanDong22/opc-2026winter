# -*- coding: utf-8 -*-
"""QA-R2 Script C: independent Playwright E2E + real screenshots + browser PPTX export.
Written from scratch by QA-R2; does not read or call dev selfcheck or old QA scripts.
"""
import base64
import http.server
import json
import socket
import subprocess
import threading
import time
import traceback
from pathlib import Path
from urllib.parse import quote

import fitz
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

PROOT = Path(r"D:\xiaohuanxiong\opc-2026winter\.worktree\fde-01-mvp\projects\FDE企业揭榜赛-创策工场-Harlan")
PITCH = PROOT / "04-数据与原型" / "pitch-forge"
QA_DIR = PROOT / "05-路演与交付" / "qa-independent-r2"
SHOTS = PROOT / "03-原始截图与录屏"
SOFFICE = r"C:\Users\yx\.office-raccoon\user-data\render-runtime\libreoffice\26.8.1-r3-b7fd6305236e83f5\bin\soffice.EXE"
CHROME = r"C:\Users\yx\.office-raccoon\agent\browsers\chromium-1226\chrome-win64\chrome.exe"
QA_DIR.mkdir(parents=True, exist_ok=True)
SHOTS.mkdir(parents=True, exist_ok=True)

R = {"meta": {"startedAt": time.strftime("%Y-%m-%d %H:%M:%S")}, "sections": {}, "checks": {}}


def check(name, ok, data=None):
    R["checks"][name] = {"pass": bool(ok), **(data or {})}
    print(f"{'PASS' if ok else 'FAIL'} {name}", flush=True)


def run_section(key, fn):
    print(f"\n>>> START {key}", flush=True)
    t0 = time.time()
    try:
        out = fn()
        out = out if isinstance(out, dict) else {"result": out}
        out["durationSec"] = round(time.time() - t0, 2)
        out["threw"] = False
        R["sections"][key] = out
    except Exception as e:
        R["sections"][key] = {"threw": True, "error": str(e), "traceback": traceback.format_exc()[-2000:], "durationSec": round(time.time() - t0, 2)}
        print(f"!!! SECTION {key} THREW: {e}", flush=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PITCH), **kwargs)
    def log_message(self, fmt, *args):
        pass

with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
    s.bind(("127.0.0.1", 0))
    PORT = s.getsockname()[1]
httpd = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), QuietHandler)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
HTTP_URL = f"http://127.0.0.1:{PORT}/index.html"
FILE_URL = PITCH.joinpath("index.html").as_uri()
R["meta"]["httpUrl"] = HTTP_URL
R["meta"]["fileUrl"] = FILE_URL


def new_tracked_page(browser, viewport={"width": 1440, "height": 900}, is_mobile=False, has_touch=False, url=HTTP_URL):
    ctx = browser.new_context(viewport=viewport, is_mobile=is_mobile, has_touch=has_touch, accept_downloads=True)
    pg = ctx.new_page()
    errors = []
    ext_reqs = []
    all_reqs = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    def on_req(req):
        u = req.url
        all_reqs.append(u)
        if not (u.startswith(f"http://127.0.0.1:{PORT}/") or u.startswith("file://") or u.startswith("data:") or u.startswith("blob:") or u.startswith("about:")):
            ext_reqs.append(u)
    pg.on("request", on_req)
    pg.goto(url, wait_until="load", timeout=30000)
    pg.wait_for_function("() => window.__PF_READY === true", timeout=25000)
    pg.wait_for_timeout(150)
    return ctx, pg, errors, ext_reqs, all_reqs


def rev_count(pg):
    return pg.evaluate("() => (window.__PF_TEST__.getState().revisions || []).length")


def dom_rev_count(pg):
    return pg.locator("#revision-log .revision-item").count()


def inspect_pptx_file(path: Path, expected_slides=None):
    prs = Presentation(str(path))
    sw, sh = prs.slide_width, prs.slide_height
    w_in, h_in = sw / 914400.0, sh / 914400.0
    nonpic_list, nonpic_text_list, table_pages = [], [], 0
    stretch_pages, bad_tokens, ell, dots3 = [], [], 0, 0
    table_cells_nonempty = 0
    table_cells_total = 0
    p22_sample_cells = []
    for idx, slide in enumerate(prs.slides, start=1):
        nonpic, nonpic_text, tables = 0, 0, 0
        stxt = []
        for shp in slide.shapes:
            if shp.shape_type == MSO_SHAPE_TYPE.PICTURE:
                iw, ih = shp.image.size
                vis_w = iw * max(1e-6, 1.0 - shp.crop_left - shp.crop_right)
                vis_h = ih * max(1e-6, 1.0 - shp.crop_top - shp.crop_bottom)
                sr, dr = vis_w / vis_h, shp.width / float(shp.height)
                if abs(dr - sr) / sr * 100 > 2.0:
                    stretch_pages.append({"page": idx, "dispR": round(dr, 3), "srcR": round(sr, 3)})
                continue
            nonpic += 1
            t = ""
            if shp.has_text_frame:
                t += shp.text_frame.text
            if shp.has_table:
                tables += 1
                for row in shp.table.rows:
                    for cell in row.cells:
                        table_cells_total += 1
                        if cell.text.strip():
                            table_cells_nonempty += 1
                        if idx == 22 and len(p22_sample_cells) < 20:
                            p22_sample_cells.append(cell.text[:30])
            stxt.append(t)
            if t.strip():
                nonpic_text += 1
        notes = slide.notes_slide.notes_text_frame.text if (slide.has_notes_slide and slide.notes_slide.notes_text_frame) else ""
        full = "\n".join(stxt) + "\n" + notes
        for tok in ("undefined", "NaN", "[object Object]"):
            if tok in full:
                bad_tokens.append({"page": idx, "tok": tok})
        ell += full.count("…")
        dots3 += full.count("...")
        if tables > 0:
            table_pages += 1
        nonpic_list.append(nonpic)
        nonpic_text_list.append(nonpic_text)
    info = {
        "file": path.name, "bytes": path.stat().st_size, "wIn": round(w_in, 4), "hIn": round(h_in, 4),
        "slides": len(prs.slides), "expectedSlides": expected_slides,
        "minNonpic": min(nonpic_list), "minNonpicText": min(nonpic_text_list),
        "tablePages": table_pages, "tableCellsTotal": table_cells_total, "tableCellsNonEmpty": table_cells_nonempty,
        "p22SampleCells": p22_sample_cells,
        "stretchPages": stretch_pages, "badTokens": bad_tokens, "ellipsis": ell, "threeDots": dots3,
    }
    info["ok"] = (
        abs(w_in - 13.333) < 0.01 and abs(h_in - 7.5) < 0.01 and
        (expected_slides is None or len(prs.slides) == expected_slides) and
        min(nonpic_list) >= 3 and table_pages >= 8 and not stretch_pages and not bad_tokens and ell == 0 and dots3 == 0
    )
    return info


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, headless=True, args=["--no-sandbox"])

    # =====================================================================
    # 1. AC-01 HTTP + file://
    # =====================================================================
    def t_ac01():
        out = {}
        for ch_name, url in [("http", HTTP_URL), ("file", FILE_URL)]:
            ctx, pg, errors, ext_reqs, all_reqs = new_tracked_page(browser, url=url)
            title = pg.title()
            brand = pg.locator("#brand-title").inner_text()
            bsum = pg.locator("#brief-summary").inner_text()
            ov_vis = pg.locator("#view-overview").is_visible()
            copy_vis = pg.locator("#view-copy").is_visible()
            kpis = pg.locator("#overview-kpis").inner_text()
            scards = pg.locator("#structure-options .structure-card").count()
            st = pg.evaluate("() => { const s = window.__PF_TEST__.getState(); return { people: s.brief && s.brief.peopleTotal, budget: s.brief && s.brief.budgetTotalWan, slides: (s.slides||[]).length, modules: s.proposal && s.proposal.modules ? s.proposal.modules.length : 0, dirId: s.directionId }; }")
            pf_keys = pg.evaluate("() => Object.keys(window.PF || {})")
            d = {
                "title": title, "brand": brand, "briefSummary": bsum[:220],
                "overviewVisible": ov_vis, "copyVisible": copy_vis,
                "overviewKpis": kpis[:200], "structureCards": scards,
                "stateSummary": st, "pageerrors": errors, "externalRequests": ext_reqs, "totalRequests": len(all_reqs),
                "pfKeys": pf_keys,
            }
            d["ok"] = (ov_vis and not copy_vis and "创策工场" in title and "创策工场" in brand and
                       "2000" in bsum and not errors and not ext_reqs and scards == 3 and st["people"] == 2000 and st["modules"] == 9)
            out[ch_name] = d
            ctx.close()
        check("AC01_offline_http_and_file", out["http"]["ok"] and out["file"]["ok"], out)
        return out
    run_section("AC01", t_ac01)

    # =====================================================================
    # 2. AC-04 gate state machine + localStorage persistence
    # =====================================================================
    def t_ac04():
        ctx, pg, errors, ext_reqs, _ = new_tracked_page(browser)
        out = {}
        roles_exist = {r: pg.locator(f'[data-role="{r}"]').count() for r in ["account", "planner", "designer"]}
        st0 = pg.evaluate("() => { const s = window.__PF_TEST__.getState(); return { role: s.role, activeGateStep: s.activeGateStep, gates: s.gates }; }")
        pipe0 = pg.evaluate("() => Array.from(document.querySelectorAll('#pipeline-steps [data-step]')).map(el => ({step: el.getAttribute('data-step'), status: el.getAttribute('data-status')}))")

        # designer & planner permission on copy
        pg.click('[data-role="designer"]')
        pg.wait_for_timeout(80)
        des = {
            "roleBadge": pg.locator("#role-badge").inner_text(),
            "activeRoleBtn": pg.evaluate("() => { const b = document.querySelector('[data-role].is-active'); return b ? b.getAttribute('data-role') : null; }"),
            "approveDisabled": pg.locator("#btn-gate-approve").is_disabled(),
            "gateStatusText": pg.locator("#gate-status").inner_text(),
            "bodyHasNeedAccountTip": pg.evaluate("() => document.body.innerText.includes('需客户负责人审核') || document.body.innerText.includes('无审批权限')"),
        }
        pg.locator("#btn-gate-approve").click(force=True, timeout=2000) if not des["approveDisabled"] else None
        pg.wait_for_timeout(80)
        des["copyStatusAfterTry"] = pg.evaluate("() => window.__PF_TEST__.getState().gates.copy.status")

        pg.click('[data-role="planner"]')
        pg.wait_for_timeout(80)
        plan = {
            "roleBadge": pg.locator("#role-badge").inner_text(),
            "activeRoleBtn": pg.evaluate("() => { const b = document.querySelector('[data-role].is-active'); return b ? b.getAttribute('data-role') : null; }"),
            "approveDisabled": pg.locator("#btn-gate-approve").is_disabled(),
            "gateStatusText": pg.locator("#gate-status").inner_text(),
        }
        pg.click('[data-role="account"]')
        pg.wait_for_timeout(80)
        acc_active = pg.evaluate("() => document.querySelector('[data-role].is-active')?.getAttribute('data-role')")
        acc_badge = pg.locator("#role-badge").inner_text()

        # reject with comment on active copy gate
        # make sure activeGateStep is copy by clicking chip if needed
        chip_copy = pg.locator('[data-gate-step="copy"]')
        if chip_copy.count() > 0:
            chip_copy.first.click()
            pg.wait_for_timeout(60)
        comment1 = "QA-R2批注：粉丝票种退改权益说明需补充-7731"
        r_before_rej = rev_count(pg)
        pg.fill("#input-reject-comment", comment1)
        pg.click("#btn-gate-reject")
        pg.wait_for_timeout(120)
        after_rej = pg.evaluate("""(c) => {
            const s = window.__PF_TEST__.getState();
            const items = Array.from(document.querySelectorAll('#revision-log .revision-item')).map(el => el.innerText);
            return {
                status: s.gates.copy.status, comment: s.gates.copy.comment,
                dataStatus: document.querySelector('#pipeline-steps [data-step="copy"]')?.getAttribute('data-status'),
                domRevisions: document.querySelectorAll('#revision-log .revision-item').length,
                revHasComment: items.some(t => t.includes(c)),
                stateRevisions: s.revisions.length,
                revLenIncreased: s.revisions.length,
            };
        }""", comment1)
        after_rej["revDelta"] = rev_count(pg) - r_before_rej

        # submit -> pending_review
        pg.click("#btn-gate-submit")
        pg.wait_for_timeout(100)
        after_sub = pg.evaluate("() => ({ status: window.__PF_TEST__.getState().gates.copy.status, dataStatus: document.querySelector('#pipeline-steps [data-step=\\'copy\\']')?.getAttribute('data-status'), gateStatusText: document.getElementById('gate-status').innerText })")

        # approve -> approved
        pg.click("#btn-gate-approve")
        pg.wait_for_timeout(120)
        after_app = pg.evaluate("() => { const s = window.__PF_TEST__.getState(); return { copyStatus: s.gates.copy.status, dataStatus: document.querySelector('#pipeline-steps [data-step=\\'copy\\']')?.getAttribute('data-status'), activeGateStep: s.activeGateStep, visualStatus: s.gates.visual.status, gateStatusText: document.getElementById('gate-status').innerText }; }")

        # persistence after reload
        ls_before = pg.evaluate("() => Object.keys(localStorage)")
        pg.reload(wait_until="load")
        pg.wait_for_function("() => window.__PF_READY === true", timeout=20000)
        pg.wait_for_timeout(150)
        persisted = pg.evaluate("""(c) => {
            const s = window.__PF_TEST__.getState();
            const items = Array.from(document.querySelectorAll('#revision-log .revision-item')).map(el => el.innerText);
            return {
                copyStatus: s.gates.copy.status,
                copyComment: s.gates.copy.comment,
                dataStatus: document.querySelector('#pipeline-steps [data-step="copy"]')?.getAttribute('data-status'),
                revHasComment: items.some(t => t.includes(c)),
                revisionsLen: s.revisions.length,
                role: s.role,
                lsKeys: Object.keys(localStorage),
            };
        }""", comment1)
        persisted["lsKeysBeforeReload"] = ls_before

        # also reject on current active step (e.g. visual) as account and reload to verify rejected status persists
        cur_step = pg.evaluate("() => window.__PF_TEST__.getState().activeGateStep")
        comment2 = f"QA-R2二次退回批注：环节{cur_step}版式微调-9912"
        pg.fill("#input-reject-comment", comment2)
        pg.click("#btn-gate-reject")
        pg.wait_for_timeout(120)
        pg.reload(wait_until="load")
        pg.wait_for_function("() => window.__PF_READY === true", timeout=20000)
        persisted_rej = pg.evaluate("""([step, c]) => {
            const s = window.__PF_TEST__.getState();
            const items = Array.from(document.querySelectorAll('#revision-log .revision-item')).map(el => el.innerText);
            return { step, status: s.gates[step].status, comment: s.gates[step].comment, dataStatus: document.querySelector(`#pipeline-steps [data-step="${step}"]`)?.getAttribute('data-status'), revHasComment: items.some(t => t.includes(c)) };
        }""", [cur_step, comment2])

        out = {
            "rolesExist": roles_exist, "initialState": st0, "initialPipeline": pipe0,
            "designer": des, "planner": plan, "accountActive": acc_active, "accountBadge": acc_badge,
            "afterReject": after_rej, "afterSubmit": after_sub, "afterApprove": after_app,
            "persistedAfterReload": persisted, "persistedRejectAfterReload": persisted_rej,
            "pageerrors": errors,
        }
        out["ok"] = (
            all(v >= 1 for v in roles_exist.values()) and
            des["approveDisabled"] and ("需客户负责人审核" in des["gateStatusText"] or "无审批权限" in des["gateStatusText"] or des["bodyHasNeedAccountTip"]) and des["copyStatusAfterTry"] != "approved" and
            plan["approveDisabled"] and
            acc_active == "account" and
            after_rej["status"] == "rejected" and after_rej["dataStatus"] == "rejected" and after_rej["revHasComment"] and after_rej["revDelta"] >= 1 and
            after_sub["status"] == "pending_review" and after_sub["dataStatus"] == "pending_review" and
            after_app["copyStatus"] == "approved" and after_app["dataStatus"] == "approved" and
            persisted["copyStatus"] == "approved" and persisted["revHasComment"] and persisted["revisionsLen"] >= rev_count(pg) - 5 and
            persisted_rej["status"] == "rejected" and persisted_rej["dataStatus"] == "rejected" and persisted_rej["revHasComment"] and
            len(errors) == 0
        )
        check("AC04_gate_state_machine_and_persistence", out["ok"], {k: out[k] for k in ["designer", "planner", "afterReject", "afterSubmit", "afterApprove", "persistedAfterReload", "persistedRejectAfterReload", "pageerrors"]})
        ctx.close()
        return out
    run_section("AC04", t_ac04)

    # =====================================================================
    # 3. AC-05 / AC-06 / AC-03 E2E direction, budget, load-second
    # =====================================================================
    def t_ac05_06_03():
        ctx, pg, errors, ext_reqs, _ = new_tracked_page(browser)
        out = {}
        pg.click("#nav-copy")
        pg.wait_for_timeout(150)
        dcards = pg.locator("#direction-cards .direction-card")
        n_dcards = dcards.count()
        s_before = pg.evaluate("() => { const s = window.__PF_TEST__.getState(); const el = document.getElementById('slide-preview'); return { dirId: s.directionId, primaryVar: el ? getComputedStyle(el).getPropertyValue('--ppt-primary').trim() : '', rootVar: getComputedStyle(document.documentElement).getPropertyValue('--ppt-primary').trim(), palettePrimary: s.proposal?.palette?.primary, coverTitle: s.slides?.[0]?.title, directionName: s.proposal?.direction?.name }; }")

        dcards.nth(1).click()
        pg.wait_for_timeout(200)
        s_after2 = pg.evaluate("() => { const s = window.__PF_TEST__.getState(); const el = document.getElementById('slide-preview'); return { dirId: s.directionId, primaryVar: el ? getComputedStyle(el).getPropertyValue('--ppt-primary').trim() : '', pptViewVar: getComputedStyle(document.getElementById('view-ppt')).getPropertyValue('--ppt-primary').trim(), palettePrimary: s.proposal?.palette?.primary, coverTitle: s.slides?.[0]?.title, directionName: s.proposal?.direction?.name, slogan: s.proposal?.direction?.slogan, activeCards: Array.from(document.querySelectorAll('#direction-cards .direction-card.is-active')).map(c => c.getAttribute('data-direction-id')) }; }")

        # click 3rd too for AC-06 2/3 switching
        dcards.nth(2).click()
        pg.wait_for_timeout(150)
        s_after3 = pg.evaluate("() => ({ dirId: window.__PF_TEST__.getState().directionId, activeCards: Array.from(document.querySelectorAll('#direction-cards .direction-card.is-active')).map(c => c.getAttribute('data-direction-id')), primaryVar: getComputedStyle(document.getElementById('slide-preview')).getPropertyValue('--ppt-primary').trim(), palettePrimary: window.__PF_TEST__.getState().proposal?.palette?.primary })")

        # back to card 2 then switch to ppt view to check cover preview title & --ppt-primary
        dcards.nth(1).click()
        pg.wait_for_timeout(150)
        pg.click("#nav-ppt")
        pg.wait_for_timeout(150)
        pg.locator(".ppt-slide-item").first.click()
        pg.wait_for_timeout(100)
        ppt_view_check = pg.evaluate("() => ({ previewTitle: document.getElementById('slide-preview-title')?.innerText, slidePreviewVar: getComputedStyle(document.getElementById('slide-preview')).getPropertyValue('--ppt-primary').trim(), metaInfo: document.getElementById('ppt-meta-info')?.innerText, stateCover: window.__PF_TEST__.getState().slides[0].title, stateDir: window.__PF_TEST__.getState().directionId, statePalette: window.__PF_TEST__.getState().proposal.palette.primary, stateSlogan: window.__PF_TEST__.getState().proposal.direction.slogan })")

        # structure compare table content
        pg.click("#nav-copy")
        pg.wait_for_timeout(100)
        struct_tbl = pg.locator("#structure-compare-table").inner_text()

        # budget panel
        b_inputs = pg.locator(".budget-amount-input")
        b_cnt = b_inputs.count()
        b_before_vals = pg.evaluate("() => window.__PF_TEST__.getState().budgetItems.map(i => ({id: i.id, amountWan: i.amountWan}))")
        first_id = b_before_vals[0]["id"]
        pg.locator(f'.budget-amount-input[data-budget-id="{first_id}"]').first.fill("300.7")
        pg.locator(f'.budget-amount-input[data-budget-id="{first_id}"]').first.dispatch_event("input")
        pg.locator(f'.budget-amount-input[data-budget-id="{first_id}"]').first.dispatch_event("change")
        pg.wait_for_timeout(150)
        b_after_row = pg.evaluate("""(fid) => {
            const s = window.__PF_TEST__.getState();
            const sum = (s.budgetItems || []).reduce((a,b) => a + b.amountWan, 0);
            const pctSum = (s.budgetItems || []).reduce((a,b) => a + b.pct, 0);
            return {
                target: s.budgetTotalWan ?? s.proposal?.budget?.totalWan ?? (document.getElementById('budget-total-input')?.value),
                totalInputVal: document.getElementById('budget-total-input')?.value,
                sumDisplay: document.getElementById('budget-sum-display')?.innerText,
                pctDisplay: document.getElementById('budget-pct-display')?.innerText,
                checkStatus: document.getElementById('budget-check-status')?.innerText,
                rowSum: sum, rowSumMinusTarget: sum - Number(document.getElementById('budget-total-input')?.value || 2000), pctSum,
                firstItemVal: (s.budgetItems || []).find(i => i.id === fid)?.amountWan,
                firstDomInputVal: document.querySelector(`.budget-amount-input[data-budget-id="${fid}"]`)?.value,
                itemsSnapshot: (s.budgetItems || []).map(i => i.amountWan),
            };
        }""", first_id)

        # change budget total input to 1888
        pg.fill("#budget-total-input", "1888")
        pg.locator("#budget-total-input").dispatch_event("input")
        pg.locator("#budget-total-input").dispatch_event("change")
        pg.locator("#budget-total-input").press("Tab")
        pg.wait_for_timeout(150)
        b_after_total = pg.evaluate("() => { const s = window.__PF_TEST__.getState(); const sum = (s.budgetItems||[]).reduce((a,b)=>a+b.amountWan,0); return { sumDisplay: document.getElementById('budget-sum-display')?.innerText, pctDisplay: document.getElementById('budget-pct-display')?.innerText, checkStatus: document.getElementById('budget-check-status')?.innerText, rowSum: sum, items: (s.budgetItems||[]).map(i=>i.amountWan) }; }")

        # tiers buttons
        tier_vals = {}
        for t in ["lean", "standard", "flagship"]:
            btn = pg.locator(f'[data-tier="{t}"]').first
            if btn.count() > 0:
                btn.click()
                pg.wait_for_timeout(120)
                tier_vals[t] = pg.evaluate("() => { const s = window.__PF_TEST__.getState(); const sum = (s.budgetItems||[]).reduce((a,b)=>a+b.amountWan,0); return { sum, sumDisplay: document.getElementById('budget-sum-display')?.innerText, checkStatus: document.getElementById('budget-check-status')?.innerText, amounts: (s.budgetItems||[]).map(i=>i.amountWan) }; }")

        # AC-03 E: click #btn-load-second
        pg.locator("#btn-load-second").scroll_into_view_if_needed()
        pg.click("#btn-load-second")
        pg.wait_for_timeout(300)
        sec_state = pg.evaluate("""() => {
            const s = window.__PF_TEST__.getState();
            return {
                peopleTotal: s.brief?.peopleTotal, budgetWan: s.brief?.budgetTotalWan,
                briefSummary: document.getElementById('brief-summary')?.innerText,
                dirId: s.directionId, dirName: s.proposal?.direction?.name,
                slidesLen: (s.slides||[]).length, coverTitle: s.slides?.[0]?.title,
                pptTitlesSample: (s.slides||[]).slice(0, 12).map(x => x.title),
                slide0HasOldGalaxy: (s.slides||[]).some((sl, i) => i === 0 && String(sl.title).includes('星河共鸣计划')),
            };
        }""")
        pg.click("#nav-ppt")
        pg.wait_for_timeout(150)
        sec_ppt_preview_title = pg.locator("#slide-preview-title").inner_text()
        pg.locator(".ppt-slide-item").nth(3).click()
        pg.wait_for_timeout(100)
        sec_ppt_preview_title_4 = pg.locator("#slide-preview-title").inner_text()

        # Export browser PPTX for second brief state right now
        b64_sec = pg.evaluate("async () => await window.__PF_TEST__.buildPptxBase64()")
        sec_pptx_path = QA_DIR / "qa-r2-browser-second.pptx"
        sec_pptx_path.write_bytes(base64.b64decode(b64_sec))
        sec_pptx_info = inspect_pptx_file(sec_pptx_path, expected_slides=sec_state["slidesLen"])
        # Also convert browser-exported second PPTX to PDF via LibreOffice into QA_DIR (never exports/)
        soffice_out = {"attempted": Path(SOFFICE).exists()}
        if Path(SOFFICE).exists():
            conv = subprocess.run([SOFFICE, "--headless", "--convert-to", "pdf", "--outdir", str(QA_DIR), str(sec_pptx_path)], capture_output=True, text=True, timeout=120)
            sec_pdf_path = QA_DIR / (sec_pptx_path.stem + ".pdf")
            soffice_out.update({"rc": conv.returncode, "pdfExists": sec_pdf_path.exists()})
            if sec_pdf_path.exists():
                doc = fitz.open(str(sec_pdf_path))
                ell_c = sum(p.get_text().count("…") for p in doc)
                dot_c = sum(p.get_text().count("...") for p in doc)
                oob = 0
                for p in doc:
                    r = p.rect
                    for b in p.get_text("dict").get("blocks", []):
                        for l in b.get("lines", []):
                            for sp in l.get("spans", []):
                                x0, y0, x1, y1 = sp["bbox"]
                                if x0 < -1 or y0 < -1 or x1 > r.width + 1 or y1 > r.height + 1:
                                    oob += 1
                soffice_out.update({"pdfPages": len(doc), "pdfEllipsis": ell_c, "pdfThreeDots": dot_c, "pdfOutOfBoundsSpans": oob})
                doc.close()
        sec_pptx_info["libreOfficePdf"] = soffice_out

        out = {
            "directionCardsCount": n_dcards, "sBefore": s_before, "sAfterCard2": s_after2, "sAfterCard3": s_after3,
            "pptViewCheckAfterCard2": ppt_view_check, "structureTableTextSample": struct_tbl[:500],
            "structureHasProsConsBudget": ("优" in struct_tbl or "pros" in struct_tbl.lower()) and ("预算" in struct_tbl),
            "budgetInputCount": b_cnt, "budgetBeforeRow": b_before_vals[:3], "budgetAfterRowChange": b_after_row,
            "budgetAfterTotal1888": b_after_total, "tierValues": tier_vals,
            "secondBriefAfterBtn": sec_state, "secondPptPreviewTitle1": sec_ppt_preview_title, "secondPptPreviewTitle4": sec_ppt_preview_title_4,
            "browserSecondPptx": sec_pptx_info, "pageerrors": errors,
        }
        def normc(c):
            return (c or "").replace(" ", "").lower()
        out["ok"] = (
            n_dcards == 3 and s_after2["dirId"] != s_before["dirId"] and s_after2["activeCards"] == [s_after2["dirId"]] and
            s_after3["dirId"] != s_after2["dirId"] and
            normc(s_after2["primaryVar"]) == normc(s_after2["palettePrimary"]) and normc(ppt_view_check["slidePreviewVar"]) == normc(s_after2["palettePrimary"]) and
            (s_after2["directionName"] in ppt_view_check["previewTitle"] or s_after2["slogan"] in ppt_view_check["previewTitle"] or s_after2["directionName"] in ppt_view_check["stateCover"]) and
            b_after_row["rowSumMinusTarget"] == 0 and "2000" in b_after_row["sumDisplay"] and "预算" in b_after_row["checkStatus"] and "通过" in b_after_row["checkStatus"] and
            b_after_total["rowSum"] == 1888 and "1888" in b_after_total["sumDisplay"] and "通过" in b_after_total["checkStatus"] and
            len(set(tuple(v["amounts"]) for v in tier_vals.values())) == 3 and
            sec_state["peopleTotal"] == 800 and sec_state["budgetWan"] == 800 and "800" in sec_state["briefSummary"] and
            sec_state["slidesLen"] in range(33, 39) and not sec_state["slide0HasOldGalaxy"] and
            sec_pptx_info["ok"] and soffice_out.get("pdfEllipsis") == 0 and
            len(errors) == 0
        )
        check("AC05_AC06_AC03E_direction_budget_secondBrief_browserPptx", out["ok"], {
            "sBefore": s_before, "sAfterCard2": s_after2, "pptViewCheck": ppt_view_check,
            "budgetAfterRow": b_after_row, "budgetAfterTotal": b_after_total, "tierValues": tier_vals,
            "secondBrief": sec_state, "secondPreviewTitles": [sec_ppt_preview_title, sec_ppt_preview_title_4],
            "browserSecondPptx": sec_pptx_info, "pageerrors": errors,
        })
        ctx.close()
        return out
    run_section("AC05_06_03", t_ac05_06_03)

    # =====================================================================
    # 4. AC-12 / AC-11 / AC-08 E part on copy view
    # =====================================================================
    def t_ac12_11():
        ctx, pg, errors, ext_reqs, _ = new_tracked_page(browser)
        out = {}
        pg.click("#nav-copy")
        pg.wait_for_timeout(120)
        cons = pg.evaluate("""() => Array.from(document.querySelectorAll('#consistency-checks .consistency-item')).map(el => ({ id: el.getAttribute('data-check-id'), pass: el.getAttribute('data-pass'), text: el.innerText.slice(0, 60) }))""")
        rubric_score_txt = pg.locator("#rubric-score").inner_text()
        rubric_items = pg.evaluate("""() => Array.from(document.querySelectorAll('#rubric-panel .rubric-item')).map(el => el.getAttribute('data-pass'))""")

        mod_texts = {}
        mod_titles = {}
        for i in range(1, 10):
            mid = f"m{i}"
            pg.click(f'[data-module="{mid}"]')
            pg.wait_for_timeout(60)
            mod_texts[mid] = pg.locator("#module-textarea").input_value()
            mod_titles[mid] = pg.evaluate("() => { const r = document.getElementById('module-render'); return r ? r.innerText.slice(0, 60) : ''; }")
        ext_tabs = {k: pg.locator(f'[data-module="{k}"]').count() for k in ["org", "budget", "risks"]}

        # edit and save m2
        pg.click('[data-module="m2"]')
        pg.wait_for_timeout(80)
        ta0 = pg.locator("#module-textarea").input_value()
        edit_mark = "QA-R2实测编辑补充：退改签票种规则与申诉通道。"
        rev0 = rev_count(pg)
        pg.locator("#module-textarea").fill(ta0 + "\n" + edit_mark)
        pg.click("#btn-save-module")
        pg.wait_for_timeout(150)
        save_res = pg.evaluate("""(mark) => {
            const s = window.__PF_TEST__.getState();
            const m2 = s.proposal.modules.find(m => m.id === 'm2');
            const renderTxt = document.getElementById('module-render').innerText;
            return {
                stateContains: JSON.stringify(m2).includes(mark),
                renderContains: renderTxt.includes(mark),
                stateJsonAfterSave: JSON.stringify(m2).slice(-220),
                revisionsLen: s.revisions.length,
            };
        }""", edit_mark)
        save_res["revDelta"] = rev_count(pg) - rev0

        # AC-11 E rundown table
        rd_rows_dom = pg.locator("#rundown-table .rundown-row").count()
        rd_tr_all = pg.locator("#rundown-table tr").count()
        rd_dur = pg.locator("#rundown-duration-display").inner_text() if pg.locator("#rundown-duration-display").count() else ""
        rd_state_len = pg.evaluate("() => (window.__PF_TEST__.getState().proposal.rundown.items || []).length")
        rd_total_min = pg.evaluate("() => window.__PF_TEST__.getState().proposal.rundown.totalMinutes")

        # AC-08 E: m3 communication phase/metrics clickable/rendered
        pg.click('[data-module="m3"]')
        pg.wait_for_timeout(80)
        m3_txt = pg.locator("#module-render").inner_text()
        m3_html = pg.locator("#module-render").inner_html()
        m3_buttons = pg.locator("#module-render button, #module-render [role='button'], #module-render details summary, #module-render .collapsible, #module-render summary").count()

        out = {
            "consistencyItems": cons, "consAllPassTrue": len(cons) > 0 and all(c["pass"] == "true" for c in cons),
            "rubricScoreText": rubric_score_txt, "rubricItemsCount": len(rubric_items), "rubricItemsAllPass": all(x == "true" for x in rubric_items) if rubric_items else None,
            "moduleLengths": {k: len(v) for k, v in mod_texts.items()}, "distinctModuleTexts": len(set(mod_texts.values())),
            "moduleRenderSamples": mod_titles, "extTabsCount": ext_tabs,
            "saveModuleResult": save_res,
            "rundownDomRows": rd_rows_dom, "rundownAllTr": rd_tr_all, "rundownStateLen": rd_state_len, "rundownTotalMinutes": rd_total_min, "rundownDurText": rd_dur,
            "m3RenderSnippet": m3_txt[:800], "m3HasWarmupBurstLongtail": all(w in m3_txt for w in ["预热", "爆发", "长尾"]), "m3InteractiveElements": m3_buttons,
            "pageerrors": errors,
        }
        score_num = None
        import re as _re
        mnum = _re.search(r"\d+(?:\.\d+)?", rubric_score_txt)
        if mnum:
            score_num = float(mnum.group(0))
        out["rubricScoreNum"] = score_num
        out["ok"] = (
            len(cons) >= 10 and out["consAllPassTrue"] and score_num is not None and 85 <= score_num <= 100 and
            out["distinctModuleTexts"] == 9 and all(v > 50 for v in out["moduleLengths"].values()) and
            save_res["revDelta"] >= 1 and (save_res["stateContains"] or save_res["renderContains"]) and
            rd_state_len > 0 and (rd_rows_dom == rd_state_len or rd_tr_all - 1 == rd_state_len) and
            out["m3HasWarmupBurstLongtail"] and len(errors) == 0
        )
        check("AC12_AC11_copy_center_E", out["ok"], out)
        ctx.close()
        return out
    run_section("AC12_11_copy", t_ac12_11)

    # =====================================================================
    # 5. AC-13 E + AC-14 visual center
    # =====================================================================
    def t_ac13_14():
        ctx, pg, errors, ext_reqs, _ = new_tracked_page(browser)
        out = {}
        pg.click("#nav-visual")
        pg.wait_for_timeout(150)
        pg.wait_for_function("""() => {
            const imgs = Array.from(document.querySelectorAll('#view-visual .visual-card img'));
            return imgs.length === 10 && imgs.every(im => im.complete && im.naturalWidth >= 1600);
        }""", timeout=20000)
        imgs_info = pg.evaluate("""() => Array.from(document.querySelectorAll('#view-visual .visual-card img')).map(im => ({ src: im.getAttribute('src'), complete: im.complete, nw: im.naturalWidth, nh: im.naturalHeight }))""")
        total_cards = pg.locator("#view-visual .visual-card").count()

        filters_res = {}
        for scene in ["stage", "market", "zone"]:
            pg.click(f'[data-scene-filter="{scene}"]')
            pg.wait_for_timeout(80)
            filters_res[scene] = pg.evaluate("""(sc) => {
                const visIds = Array.from(document.querySelectorAll('#view-visual .visual-card')).filter(el => el.offsetParent !== null && getComputedStyle(el).display !== 'none').map(el => el.getAttribute('data-visual-id'));
                const expectedIds = (window.PF_DATA.visuals || []).filter(v => v.scene === sc).map(v => v.id);
                return { visibleCount: visIds.length, visibleIds: visIds, expectedIds, match: JSON.stringify(visIds.sort()) === JSON.stringify(expectedIds.sort()) };
            }""", scene)
        pg.click('[data-scene-filter="all"]')
        pg.wait_for_timeout(80)
        all_vis_cnt = pg.evaluate("() => Array.from(document.querySelectorAll('#view-visual .visual-card')).filter(el => el.offsetParent !== null).length")

        # select 2nd card
        card2 = pg.locator("#view-visual .visual-card").nth(1)
        vid = card2.get_attribute("data-visual-id")
        card2.click()
        pg.wait_for_timeout(100)
        sel_info = pg.evaluate("""(vid) => {
            const selCards = Array.from(document.querySelectorAll('#view-visual .visual-card.is-selected')).map(el => el.getAttribute('data-visual-id'));
            const meta = (window.PF_DATA.visuals || []).find(v => v.id === vid);
            return { selCards, selectedTitle: document.getElementById('selected-visual-title')?.innerText, promptVal: document.getElementById('visual-prompt-input')?.value, expectedPrompt: meta?.prompt };
        }""", vid)

        rev0 = rev_count(pg)
        new_prompt = sel_info["promptVal"] + " [QA-R2 实测追加：青蓝辅助光束、低机位仰拍视角]"
        pg.locator("#visual-prompt-input").fill(new_prompt)
        pg.click("#btn-apply-prompt")
        pg.wait_for_timeout(150)
        prompt_applied = pg.evaluate("""([vid, np]) => {
            const card = document.querySelector(`#view-visual .visual-card[data-visual-id="${vid}"]`);
            const ptxt = card ? (card.querySelector('.visual-prompt')?.innerText || card.innerText) : '';
            const s = window.__PF_TEST__.getState();
            return {
                cardPromptContains: ptxt.includes('QA-R2 实测追加'),
                statePromptApplied: JSON.stringify({vp: s.visualPrompts || null, pv: (s.proposal?.visualPrompts || null)}).includes('QA-R2 实测追加') || document.body.innerText.includes('QA-R2 实测追加'),
                revisionsLen: s.revisions.length,
            };
        }""", [vid, new_prompt])
        prompt_applied["revDelta"] = rev_count(pg) - rev0

        svgs = {}
        for did in ["diagram-route", "diagram-org", "diagram-gantt", "diagram-budget", "diagram-funnel"]:
            svgs[did] = pg.evaluate("""(id) => {
                const c = document.getElementById(id);
                if (!c) return { exists: false };
                const svg = c.querySelector('svg');
                if (!svg) return { exists: true, hasSvg: false };
                const nodes = svg.querySelectorAll('rect, path, circle, line, polygon, text');
                const texts = Array.from(svg.querySelectorAll('text')).map(t => t.textContent.trim()).filter(Boolean);
                const hasChineseText = texts.some(t => /[\\u4e00-\\u9fa5]/.test(t));
                return { exists: true, hasSvg: true, shapeNodes: nodes.length, textCount: texts.length, hasChineseText, sampleTexts: texts.slice(0, 5) };
            }""", did)

        out = {
            "visualCards": total_cards, "imagesInfo": imgs_info,
            "allImgsComplete1600": total_cards == 10 and all(i["complete"] and i["nw"] >= 1600 for i in imgs_info),
            "filters": filters_res, "allFilterVisibleCount": all_vis_cnt,
            "cardSelected": sel_info, "promptApplied": prompt_applied, "svgs": svgs, "pageerrors": errors,
        }
        out["ok"] = (
            out["allImgsComplete1600"] and
            all(v["match"] and 0 < v["visibleCount"] < 10 for v in filters_res.values()) and all_vis_cnt == 10 and
            sel_info["selCards"] == [vid] and sel_info["promptVal"] == sel_info["expectedPrompt"] and
            prompt_applied["cardPromptContains"] and prompt_applied["revDelta"] >= 1 and
            all(s.get("hasSvg") and s.get("shapeNodes", 0) >= 5 and s.get("hasChineseText") for s in svgs.values()) and
            len(errors) == 0
        )
        check("AC13E_AC14_visual_center", out["ok"], out)
        ctx.close()
        return out
    run_section("AC13_14_visual", t_ac13_14)

    # =====================================================================
    # 6. AC-15 E + AC-25 delivery matrix + browser PPTX export (AC-16)
    # =====================================================================
    def t_ac15_25_16():
        ctx, pg, errors, ext_reqs, _ = new_tracked_page(browser)
        out = {}
        pg.click("#nav-ppt")
        pg.wait_for_timeout(150)
        init_len = pg.locator("#ppt-slide-list .ppt-slide-item").count()
        state_len0 = pg.evaluate("() => window.__PF_TEST__.getState().slides.length")
        meta_info = pg.locator("#ppt-meta-info").inner_text()

        pg.locator("#ppt-slide-list .ppt-slide-item").nth(0).click()
        pg.wait_for_timeout(80)
        t0 = pg.locator("#slide-preview-title").inner_text()
        pg.locator("#ppt-slide-list .ppt-slide-item").nth(4).click()
        pg.wait_for_timeout(80)
        t4 = pg.locator("#slide-preview-title").inner_text()
        # select first again for deterministic move-down test
        pg.locator("#ppt-slide-list .ppt-slide-item").nth(0).click()
        pg.wait_for_timeout(60)
        before_order = pg.evaluate("() => window.__PF_TEST__.getState().slides.slice(0, 3).map(s => s.title)")
        rev0 = rev_count(pg)

        pg.click("#btn-add-slide")
        pg.wait_for_timeout(120)
        after_add = pg.evaluate("() => ({ len: window.__PF_TEST__.getState().slides.length, domLen: document.querySelectorAll('#ppt-slide-list .ppt-slide-item').length, curIdx: window.__PF_TEST__.getState().currentSlideIdx })")

        # ensure selection at index 0 then move down
        pg.locator("#ppt-slide-list .ppt-slide-item").nth(0).click()
        pg.wait_for_timeout(50)
        order_pre_move = pg.evaluate("() => window.__PF_TEST__.getState().slides.slice(0, 2).map(s => s.title)")
        pg.click("#btn-move-slide-down")
        pg.wait_for_timeout(120)
        order_post_move = pg.evaluate("() => ({ first2: window.__PF_TEST__.getState().slides.slice(0, 2).map(s => s.title), curIdx: window.__PF_TEST__.getState().currentSlideIdx })")

        pg.click("#btn-remove-slide")
        pg.wait_for_timeout(120)
        after_rem = pg.evaluate("() => ({ len: window.__PF_TEST__.getState().slides.length, domLen: document.querySelectorAll('#ppt-slide-list .ppt-slide-item').length, first3: window.__PF_TEST__.getState().slides.slice(0, 3).map(s => s.title) })")
        rev_total_ops = rev_count(pg) - rev0

        # reload fresh page so slides are clean canonical order for AC-25 & PPTX export checks
        pg.evaluate("() => localStorage.clear()")
        pg.reload(wait_until="load")
        pg.wait_for_function("() => window.__PF_READY === true", timeout=20000)
        pg.wait_for_timeout(150)
        slides_clean = pg.evaluate("() => window.__PF_TEST__.getState().slides.map((s, i) => ({ idx: i+1, title: s.title, section: s.section }))")
        matrix_js = pg.evaluate("() => PF.pipeline.buildAcceptanceMatrix(window.__PF_TEST__.getState().proposal)")

        pg.click("#nav-delivery")
        pg.wait_for_timeout(150)
        matrix_vis = pg.locator("#acceptance-matrix").is_visible()
        matrix_rows = pg.evaluate("""() => {
            const root = document.getElementById('acceptance-matrix');
            const rows = Array.from(root.querySelectorAll('tbody tr'));
            const allRows = rows.length ? rows : Array.from(root.querySelectorAll('tr')).slice(1);
            return allRows.filter(tr => tr.offsetParent !== null).map(tr => ({ code: tr.getAttribute('data-code') || tr.querySelector('td')?.innerText.trim(), text: tr.innerText, cells: Array.from(tr.querySelectorAll('td')).map(td => td.innerText.trim()) }));
        }""")
        matrix_full_text = pg.locator("#acceptance-matrix").inner_text()
        kws = {k: (k in matrix_full_text) for k in ["分钟级", "招商", "风险", "效果图", "2 小时"]}

        # Map 8 rows from matrix_js to slide titles and also compare with DOM rows
        sample_codes = ["m1", "m5", "m8", "m9", "d3", "d7", "e1", "e3"]
        sample8 = []
        by_code = {m["code"]: m for m in matrix_js}
        for c in sample_codes:
            m = by_code.get(c)
            if not m:
                sample8.append({"code": c, "missing": True})
                continue
            refs = m.get("slideRefs") or []
            titles = [slides_clean[r - 1]["title"] if isinstance(r, int) and 1 <= r <= len(slides_clean) else f"OUT_OF_RANGE:{r}" for r in refs]
            dom_match = [r for r in matrix_rows if (r.get("code") or "").strip() == c or (c in (r.get("text") or "")[:40])]
            sample8.append({
                "code": c, "requirement": (m.get("requirement") or "")[:60],
                "slideRefs": refs, "refTitles": titles,
                "inBounds": all(isinstance(r, int) and 1 <= r <= len(slides_clean) for r in refs),
                "domRowText": (dom_match[0]["text"][:180] if dom_match else None),
            })

        # browser PPTX export of canonical default state
        expected_slides_browser = pg.evaluate("() => window.__PF_TEST__.getState().slides.length")
        t_b0 = time.time()
        b64 = pg.evaluate("async () => await window.__PF_TEST__.buildPptxBase64()")
        b_build_ms = round((time.time() - t_b0) * 1000, 1)
        b_pptx_path = QA_DIR / "qa-r2-browser.pptx"
        b_pptx_path.write_bytes(base64.b64decode(b64))
        browser_pptx_info = inspect_pptx_file(b_pptx_path, expected_slides=expected_slides_browser)
        browser_pptx_info["browserBuildMs"] = b_build_ms

        # Also test real #btn-export-pptx download filename & bytes
        pg.click("#nav-ppt")
        pg.wait_for_timeout(100)
        dl_pptx_info = {}
        try:
            with pg.expect_download(timeout=60000) as dl_info:
                pg.click("#btn-export-pptx")
            dl = dl_info.value
            dl_path = QA_DIR / "qa-r2-download-click.pptx"
            dl.save_as(str(dl_path))
            dl_pptx_info = {"suggestedFilename": dl.suggested_filename, "endsWithPptx": dl.suggested_filename.lower().endswith(".pptx"), "savedBytes": dl_path.stat().st_size}
        except Exception as e:
            dl_pptx_info = {"error": str(e)}

        # LibreOffice render browser default PPTX to PDF to confirm browser output renders clean too
        browser_pdf_info = {"sofficeExists": Path(SOFFICE).exists()}
        if Path(SOFFICE).exists():
            conv = subprocess.run([SOFFICE, "--headless", "--convert-to", "pdf", "--outdir", str(QA_DIR), str(b_pptx_path)], capture_output=True, text=True, timeout=120)
            b_pdf = QA_DIR / (b_pptx_path.stem + ".pdf")
            browser_pdf_info["rc"] = conv.returncode
            browser_pdf_info["exists"] = b_pdf.exists()
            if b_pdf.exists():
                doc = fitz.open(str(b_pdf))
                ell = sum(pg_.get_text().count("…") for pg_ in doc)
                dots = sum(pg_.get_text().count("...") for pg_ in doc)
                oob = 0
                for pg_ in doc:
                    r = pg_.rect
                    for b in pg_.get_text("dict").get("blocks", []):
                        for l in b.get("lines", []):
                            for sp in l.get("spans", []):
                                x0, y0, x1, y1 = sp["bbox"]
                                if x0 < -1 or y0 < -1 or x1 > r.width + 1 or y1 > r.height + 1:
                                    oob += 1
                browser_pdf_info.update({"pages": len(doc), "ellipsis": ell, "threeDots": dots, "outOfBoundsSpans": oob})
                doc.close()

        out = {
            "initDomSlides": init_len, "initStateSlides": state_len0, "metaInfo": meta_info,
            "previewTitles": [t0, t4], "beforeOrderFirst3": before_order,
            "afterAdd": after_add, "moveDown": {"preFirst2": order_pre_move, "post": order_post_move},
            "afterRemove": after_rem, "revAddedTotal": rev_total_ops,
            "cleanSlidesCount": len(slides_clean), "matrixJsLen": len(matrix_js), "matrixVisible": matrix_vis,
            "matrixVisibleRowsDom": len(matrix_rows), "matrixKeywords": kws, "sample8Matrix": sample8,
            "browserPptx": browser_pptx_info, "downloadPptxBtn": dl_pptx_info, "browserPdfRender": browser_pdf_info,
            "pageerrors": errors,
        }
        # Relevance check on 8 sampled rows: at least 1 referenced slide title shares a meaningful keyword with requirement or prototypeLocation
        import re as _re
        rel_ok_cnt = 0
        for s8 in sample8:
            m = by_code.get(s8["code"], {})
            if s8.get("missing"):
                continue
            src_txt = (m.get("requirement", "") + " " + m.get("prototypeLocation", "") + " " + m.get("deliverable", ""))
            words = set(w for w in _re.findall(r"[\u4e00-\u9fa5]{2,4}|[A-Za-z0-9]{2,}", src_txt) if w not in ("方案", "活动", "建议", "模块", "内容", "展示", "说明", "对应", "中心", "页面"))
            hit = any(any(w in t for w in words) for t in s8["refTitles"])
            s8["titleKeywordRelevant"] = hit
            if hit:
                rel_ok_cnt += 1

        out["sample8RelevantCount"] = rel_ok_cnt
        out["ok"] = (
            init_len == state_len0 == 36 and t0 != t4 and
            after_add["len"] == 37 and after_add["domLen"] == 37 and
            order_post_move["first2"] == [order_pre_move[1], order_pre_move[0]] and
            after_rem["len"] == 36 and after_rem["domLen"] == 36 and rev_total_ops >= 3 and
            33 <= len(slides_clean) <= 38 and len(matrix_js) >= 22 and matrix_vis and len(matrix_rows) >= 22 and
            all(kws.values()) and all(s8.get("inBounds") for s8 in sample8) and rel_ok_cnt >= 8 and
            browser_pptx_info["ok"] and (browser_pdf_info.get("ellipsis") == 0 if browser_pdf_info.get("exists") else True) and
            len(errors) == 0
        )
        check("AC15E_AC25_AC16_browser_export", out["ok"], out)
        ctx.close()
        return out
    run_section("AC15_25_16", t_ac15_25_16)

    # =====================================================================
    # 7. AC-18 / AC-19 / AC-22 E2E timing, pipeline, JSON/MD export-import, bad JSON
    # =====================================================================
    def t_ac18_19_22():
        ctx, pg, errors, ext_reqs, _ = new_tracked_page(browser)
        out = {}
        # runFullPipeline official & second text & 'second' keyword
        r_off = pg.evaluate("() => { const r = window.__PF_TEST__.runFullPipeline('official'); return { durationMs: r.durationMs, peopleTotal: r.proposal?.brief?.peopleTotal, dirName: r.proposal?.direction?.name, projectName: r.proposal?.meta?.projectName, cover: window.__PF_TEST__.getState().slides[0].title }; }")
        r_sec_txt = pg.evaluate("() => { const r = window.__PF_TEST__.runFullPipeline(PF_DATA.secondBriefText); return { durationMs: r.durationMs, peopleTotal: r.proposal?.brief?.peopleTotal, dirName: r.proposal?.direction?.name, projectName: r.proposal?.meta?.projectName, cover: window.__PF_TEST__.getState().slides[0].title }; }")
        r_sec_kw = pg.evaluate("() => { const r = window.__PF_TEST__.runFullPipeline('second'); return { durationMs: r.durationMs, peopleTotal: r.proposal?.brief?.peopleTotal }; }")
        r_off2 = pg.evaluate("() => { const r = window.__PF_TEST__.runFullPipeline('official'); return { durationMs: r.durationMs, peopleTotal: r.proposal?.brief?.peopleTotal, cover: window.__PF_TEST__.getState().slides[0].title }; }")

        # timer behavior
        timer_t0 = pg.locator("#timer-display").inner_text()
        pg.click("#btn-timer-toggle")
        pg.wait_for_timeout(1250)
        timer_running = pg.locator("#timer-display").inner_text()
        pg.click("#btn-timer-toggle")  # pause
        timer_paused_1 = pg.locator("#timer-display").inner_text()
        pg.wait_for_timeout(1000)
        timer_paused_2 = pg.locator("#timer-display").inner_text()
        pg.click("#btn-timer-reset")
        pg.wait_for_timeout(80)
        timer_reset = pg.locator("#timer-display").inner_text()

        stage_items = pg.locator("#stage-timing-list .stage-timing-item").count()
        timing_report = pg.locator("#timing-report").inner_text()

        # AC-19 export JSON & Markdown on clean official state
        pg.evaluate("() => localStorage.clear()")
        pg.reload(wait_until="load")
        pg.wait_for_function("() => window.__PF_READY === true", timeout=20000)
        pg.wait_for_timeout(120)
        pg.click("#nav-delivery")
        pg.wait_for_timeout(100)

        export_snapshot = pg.evaluate("""() => {
            const s = window.__PF_TEST__.getState();
            return { directionId: s.directionId, effectiveDirId: s.proposal?.direction?.id, budgetAmounts: (s.budgetItems||[]).map(i => i.amountWan), budgetSum: (s.budgetItems||[]).reduce((a,b)=>a+b.amountWan,0), people: s.brief?.peopleTotal, slidesLen: s.slides.length };
        }""")

        with pg.expect_download(timeout=20000) as dl_j:
            pg.click("#btn-export-json")
        dlj = dl_j.value
        json_path = QA_DIR / "qa-r2-export-project.json"
        dlj.save_as(str(json_path))
        jdata = json.loads(json_path.read_text(encoding="utf-8"))
        json_keys = list(jdata.keys())
        json_required_presence = {k: (k in jdata and jdata[k] is not None) for k in ["brief", "directionId", "budgetItems", "slides", "proposal"]}

        with pg.expect_download(timeout=20000) as dl_m:
            pg.click("#btn-export-markdown")
        dlm = dl_m.value
        md_path = QA_DIR / "qa-r2-export-full.md"
        dlm.save_as(str(md_path))
        md_txt = md_path.read_text(encoding="utf-8")
        mod_titles_expected = pg.evaluate("() => window.__PF_TEST__.getState().proposal.modules.map(m => m.title)")
        # short topic keywords of the 9 modules
        nine_kws = ["活动定位", "招募", "传播", "招商", "活动形式", "嘉宾", "表演", "城市", "交通"]
        md_has_nine = {k: (k in md_txt) for k in nine_kws}
        md_has_budget_table = ("预算" in md_txt and "|" in md_txt and "---" in md_txt)

        # Modify direction & budget before importing
        pg.click("#nav-copy")
        pg.wait_for_timeout(100)
        pg.locator("#direction-cards .direction-card").nth(2).click()
        pg.wait_for_timeout(100)
        pg.fill("#budget-total-input", "1666")
        pg.locator("#budget-total-input").dispatch_event("input")
        pg.locator("#budget-total-input").dispatch_event("change")
        pg.locator("#budget-total-input").press("Tab")
        pg.wait_for_timeout(120)
        modified_snapshot = pg.evaluate("""() => {
            const s = window.__PF_TEST__.getState();
            return { directionId: s.directionId, budgetAmounts: (s.budgetItems||[]).map(i => i.amountWan), budgetSum: (s.budgetItems||[]).reduce((a,b)=>a+b.amountWan,0) };
        }""")

        pg.click("#nav-delivery")
        pg.wait_for_timeout(100)
        rev_pre_import = rev_count(pg)
        pg.locator("#input-import-json").set_input_files(str(json_path))
        pg.click("#btn-import-json")
        # wait for async file read & apply
        pg.wait_for_timeout(800)
        try:
            pg.wait_for_function("""(snap) => {
                const s = window.__PF_TEST__.getState();
                const sum = (s.budgetItems||[]).reduce((a,b)=>a+b.amountWan,0);
                const dMatch = s.directionId === snap.directionId || s.proposal?.direction?.id === snap.effectiveDirId;
                return dMatch && sum === snap.budgetSum;
            }""", arg=export_snapshot, timeout=6000)
        except Exception:
            pass
        imported_snapshot = pg.evaluate("""() => {
            const s = window.__PF_TEST__.getState();
            const items = Array.from(document.querySelectorAll('#revision-log .revision-item')).map(el => el.innerText);
            return { directionId: s.directionId, propDirId: s.proposal?.direction?.id, budgetAmounts: (s.budgetItems||[]).map(i => i.amountWan), budgetSum: (s.budgetItems||[]).reduce((a,b)=>a+b.amountWan,0), revisionsLen: s.revisions.length, revHasImport: items.slice(0, 5).some(t => t.includes('导入')) };
        }""")
        import_rev_delta = imported_snapshot["revisionsLen"] - rev_pre_import
        toast_after_import = pg.evaluate("() => Array.from(document.querySelectorAll('.toast, [class*=\"toast\"]')).filter(el => el.offsetParent !== null || (el.innerText && getComputedStyle(el).visibility !== 'hidden' && parseFloat(getComputedStyle(el).opacity || '1') > 0)).map(el => el.innerText.trim()).filter(Boolean).slice(-5)")

        # AC-22 corrupt JSON import
        corrupt_path = QA_DIR / "qa-r2-corrupt.json"
        corrupt_path.write_text("{ broken json ,,, 'unclosed' : [ 1, 2, ", encoding="utf-8")
        err_cnt_before = len(errors)
        pg.locator("#input-import-json").set_input_files(str(corrupt_path))
        pg.click("#btn-import-json")
        pg.wait_for_timeout(800)
        toasts_corrupt = pg.evaluate("""() => {
            const sels = '.toast, #toast, #toast-container, .toast-message, [class*="toast"], [id*="toast"]';
            const all = Array.from(document.querySelectorAll(sels));
            return all.filter(el => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && el.innerText.trim().length > 0; }).map(el => ({ tag: el.tagName, cls: el.className, id: el.id, text: el.innerText.trim().slice(0, 200) })).slice(-8);
        }""")
        still_alive = pg.evaluate("() => window.__PF_READY === true && !!window.__PF_TEST__")
        new_pageerrors_corrupt = errors[err_cnt_before:]

        # second corrupt shape: valid JSON {} missing fields
        empty_obj_path = QA_DIR / "qa-r2-missing-fields.json"
        empty_obj_path.write_text('{"foo": 1}', encoding="utf-8")
        pg.locator("#input-import-json").set_input_files(str(empty_obj_path))
        pg.click("#btn-import-json")
        pg.wait_for_timeout(600)
        toasts_missing = pg.evaluate("""() => Array.from(document.querySelectorAll('.toast, [class*="toast"]')).map(el => el.innerText.trim()).filter(Boolean).slice(-4)""")

        out = {
            "rOfficial": r_off, "rSecondText": r_sec_txt, "rSecondKw": r_sec_kw, "rOfficialAgain": r_off2,
            "timer": {"initial": timer_t0, "runningAfter1_25s": timer_running, "paused1": timer_paused_1, "paused2After1s": timer_paused_2, "reset": timer_reset},
            "stageTimingItems": stage_items, "timingReportText": timing_report,
            "exportSnapshot": export_snapshot,
            "jsonDownload": {"filename": dlj.suggested_filename, "bytes": json_path.stat().st_size, "topKeys": json_keys, "requiredPresence": json_required_presence},
            "mdDownload": {"filename": dlm.suggested_filename, "chars": len(md_txt), "moduleTitles": mod_titles_expected, "nineKwHit": md_has_nine, "hasBudgetTable": md_has_budget_table},
            "modifiedBeforeImport": modified_snapshot, "importedAfterImport": imported_snapshot, "importRevDelta": import_rev_delta, "toastAfterImport": toast_after_import,
            "corruptJson": {"newPageerrors": new_pageerrors_corrupt, "stillAlive": still_alive, "visibleToasts": toasts_corrupt, "toastsMissingFields": toasts_missing},
            "allPageerrors": errors,
        }

        def parse_mmss(s):
            import re as _re
            nums = _re.findall(r"\d+", s or "")
            if len(nums) >= 3:
                return int(nums[-3]) * 3600 + int(nums[-2]) * 60 + int(nums[-1])
            if len(nums) == 2:
                return int(nums[0]) * 60 + int(nums[1])
            return 0

        t_run = parse_mmss(timer_running)
        t_p1 = parse_mmss(timer_paused_1)
        t_p2 = parse_mmss(timer_paused_2)
        timing_text_norm = (timing_report or "").replace("–", "-").replace("—", "-").replace(" ", "")
        tr_ok = ("3-5天" in timing_text_norm) and ("2小时" in timing_text_norm) and ("自动" in timing_report) and ("人机协同" in timing_report)

        corrupt_toast_txt = " ".join(t.get("text", "") for t in toasts_corrupt) + " " + " ".join(toasts_missing)
        corrupt_friendly = any(k in corrupt_toast_txt for k in ["格式不正确", "导入失败", "解析错误", "缺少项目字段", "JSON"])

        out["ok"] = (
            r_off["durationMs"] > 0 and r_off["durationMs"] < 900000 and r_off["peopleTotal"] == 2000 and
            r_sec_txt["durationMs"] > 0 and r_sec_txt["durationMs"] < 900000 and r_sec_txt["peopleTotal"] == 800 and
            r_off["cover"] != r_sec_txt["cover"] and r_off2["peopleTotal"] == 2000 and
            t_run >= t_p1 and t_run >= 1 and t_p1 == t_p2 and t_run > parse_mmss(timer_t0) and timer_reset in ("00:00", "00:00:00") and
            stage_items >= 4 and tr_ok and
            json_required_presence["brief"] and json_required_presence["directionId"] and (json_required_presence["budgetItems"] or json_required_presence["slides"]) and json_required_presence["proposal"] and
            len(md_txt) > 22000 and all(md_has_nine.values()) and md_has_budget_table and
            (modified_snapshot["directionId"] != export_snapshot["directionId"] or modified_snapshot["budgetSum"] != export_snapshot["budgetSum"]) and
            imported_snapshot["budgetAmounts"] == export_snapshot["budgetAmounts"] and imported_snapshot["budgetSum"] == export_snapshot["budgetSum"] and
            (imported_snapshot["directionId"] == export_snapshot["directionId"] or imported_snapshot["propDirId"] == export_snapshot["effectiveDirId"]) and
            import_rev_delta >= 1 and
            len(new_pageerrors_corrupt) == 0 and still_alive and corrupt_friendly and
            len(errors) == 0
        )
        check("AC18_AC19_AC22E_timing_handoff_boundary", out["ok"], out)
        ctx.close()
        return out
    run_section("AC18_19_22", t_ac18_19_22)

    # =====================================================================
    # 8. AC-20 desktop 1440x900
    # =====================================================================
    def t_ac20():
        ctx, pg, errors, ext_reqs, _ = new_tracked_page(browser, viewport={"width": 1440, "height": 900})
        out = {"views": {}}
        views = ["overview", "copy", "visual", "ppt", "delivery"]
        for i, v in enumerate(views, start=1):
            pg.click(f"#nav-{v}")
            pg.wait_for_timeout(200)
            vis_states = pg.evaluate("""(cur) => {
                const res = {};
                for (const name of ['overview','copy','visual','ppt','delivery']) {
                    const el = document.getElementById('view-' + name);
                    res[name] = !!(el && el.offsetParent !== null && getComputedStyle(el).display !== 'none' && !el.hidden);
                }
                return res;
            }""", v)
            sw = pg.evaluate("() => document.documentElement.scrollWidth")
            # pairwise overlaps of visible buttons/headings in viewport (exclude ancestor-descendant)
            overlap_info = pg.evaluate("""() => {
                const els = Array.from(document.querySelectorAll('button, h1, h2, h3, [role="button"]')).filter(el => {
                    const cs = getComputedStyle(el);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') < 0.05) return false;
                    if (!el.getClientRects().length) return false;
                    const r = el.getBoundingClientRect();
                    if (r.width <= 0 || r.height <= 0) return false;
                    if (r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth) return false;
                    return true;
                });
                const overlaps = [];
                for (let a = 0; a < els.length; a++) {
                    for (let b = a + 1; b < els.length; b++) {
                        const ea = els[a], eb = els[b];
                        if (ea.contains(eb) || eb.contains(ea)) continue;
                        const ra = ea.getBoundingClientRect(), rb = eb.getBoundingClientRect();
                        const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
                        const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
                        if (ox > 2 && oy > 2) {
                            overlaps.push({
                                a: (ea.id ? '#'+ea.id : ea.tagName + '.' + String(ea.className).slice(0,30)) + ' "' + ea.innerText.trim().slice(0,20) + '"',
                                b: (eb.id ? '#'+eb.id : eb.tagName + '.' + String(eb.className).slice(0,30)) + ' "' + eb.innerText.trim().slice(0,20) + '"',
                                overlapW: Math.round(ox), overlapH: Math.round(oy),
                                rectA: [Math.round(ra.left), Math.round(ra.top), Math.round(ra.right), Math.round(ra.bottom)],
                                rectB: [Math.round(rb.left), Math.round(rb.top), Math.round(rb.right), Math.round(rb.bottom)],
                            });
                        }
                    }
                }
                return { checkedCount: els.length, overlaps };
            }""")
            # header vs gate-bar rect overlap check
            chrome_overlap = pg.evaluate("""() => {
                const gate = document.getElementById('gate-bar');
                const gr = gate ? gate.getBoundingClientRect() : null;
                const headers = Array.from(document.querySelectorAll('header, .topbar, .top-bar, [class*="topbar"], [class*="top-bar"]')).filter(el => el.getClientRects().length && getComputedStyle(el).position !== 'static');
                return { gateRect: gr ? [gr.left, gr.top, gr.right, gr.bottom] : null, fixedHeaders: headers.map(h => ({ cls: h.className, pos: getComputedStyle(h).position, rect: (() => { const r = h.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })() })) };
            }""")
            shot_path = SHOTS / f"qa-r2-desktop-{i}-{v}.png"
            pg.screenshot(path=str(shot_path))
            out["views"][v] = {
                "visStates": vis_states, "scrollWidth": sw, "overlaps": overlap_info, "chromeLayout": chrome_overlap,
                "screenshot": str(shot_path),
            }
        # Build 5-view contact sheet 3 cols x 2 rows of 960x600 -> 2880x1200
        sheet = Image.new("RGB", (2880, 1200), (22, 22, 36))
        dr = ImageDraw.Draw(sheet)
        for i, v in enumerate(views):
            im = Image.open(SHOTS / f"qa-r2-desktop-{i+1}-{v}.png").convert("RGB").resize((960, 600), Image.LANCZOS)
            col, row = i % 3, i // 3
            x, y = col * 960, row * 600
            sheet.paste(im, (x, y))
            dr.rectangle([x, y, x + 180, y + 28], fill=(0, 0, 0))
            dr.text((x + 6, y + 8), f"{i+1}. {v} (1440x900)", fill=(255, 230, 0))
        sheet_path = QA_DIR / "qa-r2-desktop-5views-sheet.png"
        sheet.save(sheet_path)
        out["sheet"] = str(sheet_path)
        out["pageerrors"] = errors

        all_single_visible = all(vv["visStates"][v] and sum(1 for k, val in vv["visStates"].items() if val) == 1 for v in views for vv in [out["views"][v]])
        out["ok"] = (
            all_single_visible and
            all(out["views"][v]["scrollWidth"] <= 1440 for v in views) and
            all(len(out["views"][v]["overlaps"]["overlaps"]) == 0 for v in views) and
            len(errors) == 0
        )
        check("AC20_desktop_1440_views_no_overflow_overlap", out["ok"], {
            "viewsSummary": {v: {"visOnlySelf": out["views"][v]["visStates"][v], "visMap": out["views"][v]["visStates"], "scrollWidth": out["views"][v]["scrollWidth"], "checkedElements": out["views"][v]["overlaps"]["checkedCount"], "overlapCount": len(out["views"][v]["overlaps"]["overlaps"]), "overlapSample": out["views"][v]["overlaps"]["overlaps"][:4]} for v in views},
            "pageerrors": errors,
        })
        ctx.close()
        return out
    run_section("AC20_desktop", t_ac20)

    # =====================================================================
    # 9. AC-21 mobile 390x844 real nav clicks + top/scroll screenshots
    # =====================================================================
    def t_ac21():
        ctx, pg, errors, ext_reqs, _ = new_tracked_page(browser, viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        out = {"views": {}}
        views = ["overview", "copy", "visual", "ppt", "delivery"]
        core_sel = {"overview": "#overview-kpis", "copy": "#module-textarea", "visual": "#visual-gallery", "ppt": ".ppt-slide-item", "delivery": "#acceptance-matrix"}
        main_btn_sel = {"overview": "#btn-run-pipeline", "copy": "#btn-save-module", "visual": "#btn-apply-prompt", "ppt": "#btn-add-slide", "delivery": "#btn-export-json"}

        for v in views:
            click_err = None
            try:
                loc = pg.locator(f"#nav-{v}")
                loc.scroll_into_view_if_needed(timeout=5000)
                pg.click(f"#nav-{v}", timeout=8000)
            except Exception as e:
                click_err = str(e)
            pg.wait_for_timeout(180)
            view_vis = pg.locator(f"#view-{v}").is_visible()
            other_vis_count = pg.evaluate("""(cur) => ['overview','copy','visual','ppt','delivery'].filter(n => { const el = document.getElementById('view-' + n); return el && el.offsetParent !== null && getComputedStyle(el).display !== 'none'; }).length""", v)
            dims = pg.evaluate("() => ({ docSW: document.documentElement.scrollWidth, bodySW: document.body.scrollWidth, innerW: window.innerWidth })")

            # gate buttons visibility & bounding box
            pg.evaluate("() => { const g = document.getElementById('gate-bar'); if (g) g.scrollIntoView({block: 'nearest'}); }")
            pg.wait_for_timeout(60)
            gate_btns = {}
            for bid in ["#btn-gate-submit", "#btn-gate-approve", "#btn-gate-reject"]:
                b = pg.locator(bid)
                vis = b.is_visible() if b.count() else False
                bb = b.bounding_box() if b.count() else None
                gate_btns[bid] = {"visible": vis, "box": bb, "sizePositive": bool(bb and bb["width"] > 0 and bb["height"] > 0), "withinHorizViewport": bool(bb and bb["x"] + bb["width"] > 0 and bb["x"] < 390)}

            # top screenshot (scroll window & scrollable containers to top)
            pg.evaluate("() => window.scrollTo(0, 0)")
            pg.wait_for_timeout(120)
            top_path = SHOTS / f"qa-r2-mobile-{v}-top.png"
            pg.screenshot(path=str(top_path))

            # main action button check (scroll into view & verify)
            mb = pg.locator(main_btn_sel[v]).first
            mb_vis = mb.is_visible() if mb.count() else False
            mb_info = {"visible": mb_vis}
            if mb.count():
                try:
                    mb.scroll_into_view_if_needed(timeout=4000)
                    pg.wait_for_timeout(80)
                    bb = mb.bounding_box()
                    mb_info.update({"box": bb, "sizePositive": bool(bb and bb["width"] > 0 and bb["height"] > 0)})
                except Exception as e:
                    mb_info["err"] = str(e)

            # scroll to core module & screenshot
            cloc = pg.locator(core_sel[v]).first
            core_info = {"selector": core_sel[v], "count": cloc.count()}
            if cloc.count():
                try:
                    cloc.scroll_into_view_if_needed(timeout=5000)
                    pg.wait_for_timeout(120)
                    core_info["box"] = cloc.bounding_box()
                    # also check textarea not obscured by fixed gate bar when focused/scrolled
                    core_info["coreTopInViewport"] = core_info["box"]["y"] >= 0 if core_info["box"] else None
                except Exception as e:
                    core_info["err"] = str(e)
            dims_after_scroll = pg.evaluate("() => ({ docSW: document.documentElement.scrollWidth, bodySW: document.body.scrollWidth })")
            scroll_path = SHOTS / f"qa-r2-mobile-{v}-scroll.png"
            pg.screenshot(path=str(scroll_path))

            out["views"][v] = {
                "navClickError": click_err, "viewVisibleAfterClick": view_vis, "visibleViewsCount": other_vis_count,
                "dimsTop": dims, "dimsAfterScroll": dims_after_scroll,
                "gateButtons": gate_btns, "mainActionButton": mb_info, "coreModule": core_info,
                "topShot": str(top_path), "scrollShot": str(scroll_path),
            }

        # Build 2 rows x 5 cols sheet: row1 = top views, row2 = scroll views; each 260x562 -> 1300x1124
        sheet = Image.new("RGB", (1300, 1124), (18, 18, 30))
        dr = ImageDraw.Draw(sheet)
        for i, v in enumerate(views):
            im_t = Image.open(SHOTS / f"qa-r2-mobile-{v}-top.png").convert("RGB").resize((260, 562), Image.LANCZOS)
            im_s = Image.open(SHOTS / f"qa-r2-mobile-{v}-scroll.png").convert("RGB").resize((260, 562), Image.LANCZOS)
            x = i * 260
            sheet.paste(im_t, (x, 0))
            sheet.paste(im_s, (x, 562))
            dr.rectangle([x, 0, x + 258, 20], fill=(0, 0, 0))
            dr.text((x + 3, 4), f"TOP {i+1}.{v}", fill=(255, 230, 0))
            dr.rectangle([x, 562, x + 258, 582], fill=(0, 0, 0))
            dr.text((x + 3, 566), f"SCR {i+1}.{v}", fill=(0, 255, 200))
        sheet_path = QA_DIR / "qa-r2-mobile-10shots-sheet.png"
        sheet.save(sheet_path)
        out["sheet"] = str(sheet_path)
        out["pageerrors"] = errors

        out["ok"] = (
            all(out["views"][v]["navClickError"] is None and out["views"][v]["viewVisibleAfterClick"] and out["views"][v]["visibleViewsCount"] == 1 for v in views) and
            all(out["views"][v]["dimsTop"]["docSW"] <= 391 and out["views"][v]["dimsAfterScroll"]["docSW"] <= 391 for v in views) and
            all(all(gb["visible"] and gb["sizePositive"] and gb["withinHorizViewport"] for gb in out["views"][v]["gateButtons"].values()) for v in views) and
            all(out["views"][v]["mainActionButton"].get("visible") and out["views"][v]["mainActionButton"].get("sizePositive") for v in views) and
            len(errors) == 0
        )
        check("AC21_mobile_390_real_nav_click_and_layout", out["ok"], {
            "viewsSummary": {v: {
                "clickErr": out["views"][v]["navClickError"], "visible": out["views"][v]["viewVisibleAfterClick"],
                "docSW": out["views"][v]["dimsTop"]["docSW"], "docSWAfterScroll": out["views"][v]["dimsAfterScroll"]["docSW"],
                "gateBtns": {k: {"vis": g["visible"], "sizeOk": g["sizePositive"], "inHoriz": g["withinHorizViewport"]} for k, g in out["views"][v]["gateButtons"].items()},
                "mainBtn": out["views"][v]["mainActionButton"], "coreModule": out["views"][v]["coreModule"],
            } for v in views},
            "pageerrors": errors, "sheet": str(sheet_path),
        })
        ctx.close()
        return out
    run_section("AC21_mobile", t_ac21)

    browser.close()

httpd.shutdown()
httpd.server_close()
R["meta"]["finishedAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
R["meta"]["serverTerminated"] = True
out_file = QA_DIR / "script-c-results.json"
out_file.write_text(json.dumps(R, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
pc = sum(1 for v in R["checks"].values() if v["pass"])
fc = sum(1 for v in R["checks"].values() if not v["pass"])
print(f"\nSCRIPT C DONE: pass={pc} fail={fc}; sectionsThrew={[k for k, v in R['sections'].items() if v.get('threw')]}", flush=True)
