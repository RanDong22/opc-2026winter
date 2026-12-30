# -*- coding: utf-8 -*-
"""qa_part3_e2e.py — 独立 QA 浏览器端到端测试（Playwright/Chromium）
覆盖 AC-01/03(DOM)/04/05/06(DOM)/10(DOM)/11(DOM)/12(DOM)/13(DOM)/14/15/18/19/20/21/22/25，
生成 03-原始截图与录屏/qa-*.png 与 qa-independent/qa_browser_export.pptx。
"""
import os, sys, json, time, threading, functools, http.server, base64, re, traceback

QA_DIR = os.path.dirname(os.path.abspath(__file__))
P = os.path.abspath(os.path.join(QA_DIR, "..", ".."))
PF = os.path.join(P, "04-数据与原型", "pitch-forge")
SHOTS = os.path.join(P, "03-原始截图与录屏")
os.makedirs(SHOTS, exist_ok=True)
CHROME = r"C:\Users\yx\.office-raccoon\agent\browsers\chromium-1226\chrome-win64\chrome.exe"
PORT = 8977

from playwright.sync_api import sync_playwright

R = []
def rec(id_, desc, ok, detail):
    R.append({"id": id_, "desc": desc, "pass": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + id_ + " - " + desc[:90])
    if not ok:
        print("   ", json.dumps(detail, ensure_ascii=False)[:800], flush=True)

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

def start_server():
    handler = functools.partial(QuietHandler, directory=PF)
    class S(http.server.ThreadingHTTPServer):
        daemon_threads = True
        allow_reuse_address = True
    srv = S(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def set_val(loc, value):
    loc.evaluate("(el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }", value)

def main():
    srv = start_server()
    out = {"generatedAt": "2026-12-30", "viewportDesktop": "1440x900", "viewportMobile": "390x844"}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, headless=True, args=["--disable-gpu", "--no-sandbox"])

        # ============ AC-01: HTTP + file:// ============
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        reqs, errs, cons = [], [], []
        page.on("request", lambda r: reqs.append(r.url))
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: cons.append({"type": m.type, "text": m.text[:200]}) if m.type == "error" else None)
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load", timeout=60000)
        page.wait_for_function("() => window.__PF_READY === true", timeout=60000)
        page.wait_for_timeout(800)
        def external(urls):
            bad = []
            for u in urls:
                if u.startswith(f"http://127.0.0.1:{PORT}/") or u.startswith("data:") or u.startswith("blob:") or u.startswith("about:"):
                    continue
                bad.append(u)
            return bad
        title = page.title()
        brand = page.locator("#brand-title").inner_text()
        brief_sum = page.locator("#brief-summary").inner_text()
        st0 = page.evaluate("() => window.__PF_TEST__.getState()")
        init_info = {
            "ready": True, "title": title, "brand": brand, "errs": errs[:10], "consoleErr": cons[:10],
            "reqCount": len(reqs), "external": external(reqs),
            "briefSummaryHas2000": ("2000" in brief_sum), "briefSummarySnippet": brief_sum[:160],
            "modules": len((st0.get("proposal") or {}).get("modules") or []), "slides": len(st0.get("slides") or []),
            "viewOverviewVisible": page.locator("#view-overview").is_visible(), "viewCopyVisible": page.locator("#view-copy").is_visible(),
            "hasDataDisclaimer": bool(re.search("脱敏|AI 概念效果图|演示", page.locator("body").inner_text()[:4000])),
        }
        ok01_http = (("创策工场" in title) and ("创策工场" in brand) and len(errs) == 0 and len(external(reqs)) == 0
                     and init_info["briefSummaryHas2000"] and init_info["modules"] == 9 and 33 <= init_info["slides"] <= 38
                     and init_info["viewOverviewVisible"] and not init_info["viewCopyVisible"] and init_info["hasDataDisclaimer"])
        rec("AC-01.http", f"HTTP 打开：__PF_READY=true、0 pageerror、0 外部请求、title/brand 含创策工场、首屏含官方 Brief 与完整提案（{init_info['slides']} 页）", ok01_http, init_info)

        # file:// test
        ctx_f = browser.new_context(viewport={"width": 1440, "height": 900})
        pagef = ctx_f.new_page()
        freq, ferrs, fcons = [], [], []
        pagef.on("request", lambda r: freq.append(r.url))
        pagef.on("pageerror", lambda e: ferrs.append(str(e)))
        pagef.on("console", lambda m: fcons.append({"type": m.type, "text": m.text[:200]}) if m.type == "error" else None)
        furl = "file:///" + PF.replace("\\", "/") + "/index.html"
        file_ok = False; fdetail = {}
        try:
            pagef.goto(furl, wait_until="load", timeout=60000)
            pagef.wait_for_function("() => window.__PF_READY === true", timeout=60000)
            pagef.wait_for_timeout(800)
            fst = pagef.evaluate("() => window.__PF_TEST__.getState()")
            fext = [u for u in freq if not (u.startswith("file://") or u.startswith("data:") or u.startswith("blob:") or u.startswith("about:"))]
            file_ok = len(ferrs) == 0 and len(fext) == 0 and len((fst.get("proposal") or {}).get("modules") or []) == 9 and "创策工场" in pagef.title() and pagef.locator("#view-overview").is_visible()
            fdetail = {"url": furl, "title": pagef.title(), "errs": ferrs[:5], "external": fext, "consoleErr": fcons[:5], "reqs": len(freq),
                       "modules": len((fst.get("proposal") or {}).get("modules") or []), "slides": len(fst.get("slides") or []),
                       "briefSummaryHas2000": "2000" in pagef.locator("#brief-summary").inner_text()}
        except Exception as e:
            fdetail = {"url": furl, "error": str(e)[:400]}
        ctx_f.close()
        rec("AC-01.file", "file:// 直接打开：__PF_READY=true、0 pageerror、0 外部请求、0 控制台资源错误、提案完整", file_ok and len(fdetail.get("consoleErr", [])) == 0, fdetail)

        # ============ AC-04: 角色与门禁 ============
        page.evaluate("() => window.__PF_TEST__.resetAll()")
        page.wait_for_timeout(300)
        role_btns = page.locator("#role-switcher [data-role]").count()
        roles_found = [page.locator("#role-switcher [data-role]").nth(i).get_attribute("data-role") for i in range(role_btns)]
        init_gates = page.evaluate("() => window.__PF_TEST__.getState().gates")
        init_active = page.evaluate("() => window.__PF_TEST__.getState().activeGateStep")
        # 切到策划师
        page.locator('#role-switcher [data-role="planner"]').click()
        page.wait_for_timeout(200)
        badge_planner = page.locator("#role-badge").inner_text()
        planner_active = "is-active" in (page.locator('#role-switcher [data-role="planner"]').get_attribute("class") or "")
        page.locator('#gate-bar [data-gate-step="copy"]').click()
        page.wait_for_timeout(150)
        approve_disabled = page.locator("#btn-gate-approve").is_disabled()
        try:
            if not approve_disabled:
                page.locator("#btn-gate-approve").click(timeout=2000)
        except Exception:
            pass
        page.wait_for_timeout(200)
        gate_after_planner_try = page.evaluate("() => window.__PF_TEST__.getState().gates.copy.status")
        gate_status_text_planner = page.locator("#gate-status").inner_text()
        # 切回客户负责人 → 提交 → 批准
        page.locator('#role-switcher [data-role="account"]').click()
        page.wait_for_timeout(200)
        badge_account = page.locator("#role-badge").inner_text()
        page.locator('#gate-bar [data-gate-step="copy"]').click()
        page.wait_for_timeout(150)
        page.locator("#btn-gate-submit").click()
        page.wait_for_timeout(200)
        submit_status = page.locator('#pipeline-steps [data-step="copy"]').get_attribute("data-status")
        page.locator("#btn-gate-approve").click()
        page.wait_for_timeout(250)
        approve_status = page.locator('#pipeline-steps [data-step="copy"]').get_attribute("data-status")
        approve_state = page.evaluate("() => window.__PF_TEST__.getState().gates.copy.status")
        # 驳回（visual 环节）
        page.locator('#gate-bar [data-gate-step="visual"]').click()
        page.wait_for_timeout(150)
        ctext = "QA独立验收批注-视觉需补充分区预算细节"
        page.locator("#input-reject-comment").fill(ctext)
        page.locator("#btn-gate-reject").click()
        page.wait_for_timeout(250)
        rej_status = page.locator('#pipeline-steps [data-step="visual"]').get_attribute("data-status")
        rej_state = page.evaluate("() => window.__PF_TEST__.getState().gates.visual")
        rev_text_before = page.locator("#revision-log").inner_text()
        rev_count = page.locator("#revision-log .revision-item").count()
        page.screenshot(path=os.path.join(SHOTS, "qa-06-gate-role-desktop.png"))
        # 刷新持久化
        page.reload(wait_until="load", timeout=60000)
        page.wait_for_function("() => window.__PF_READY === true", timeout=60000)
        page.wait_for_timeout(600)
        st_after = page.evaluate("() => window.__PF_TEST__.getState()")
        rev_text_after = page.locator("#revision-log").inner_text()
        ls_keys = page.evaluate("() => Object.keys(window.localStorage)")
        persisted = (st_after["gates"]["copy"]["status"] == "approved" and st_after["gates"]["visual"]["status"] == "rejected"
                     and ctext in rev_text_after and len(ls_keys) > 0)
        ok04 = (role_btns == 3 and set(roles_found) == {"account", "planner", "designer"}
                and "策划师" in badge_planner and planner_active
                and init_gates["brief"]["status"] == "approved" and init_gates["copy"]["status"] == "pending_review" and init_active == "copy"
                and gate_after_planner_try != "approved" and ("需客户负责人审核" in gate_status_text_planner)
                and "客户负责人" in badge_account
                and submit_status == "pending_review" and approve_status == "approved" and approve_state == "approved"
                and rej_status == "rejected" and rej_state.get("status") == "rejected" and rej_state.get("comment") == ctext
                and ctext in rev_text_before and persisted)
        rec("AC-04", "三角色/门禁状态机：3 按钮、planner 不可批准文案（disabled+提示）、account 提交→pending_review→批准 approved、驳回 rejected+批注入 revision-log、刷新后持久化", ok04, {
            "roleBtns": roles_found, "badgePlanner": badge_planner, "plannerActive": planner_active, "approveDisabledForPlanner": approve_disabled,
            "gateAfterPlannerTry": gate_after_planner_try, "gateStatusTextPlanner": gate_status_text_planner[:80],
            "badgeAccount": badge_account, "submitStatus": submit_status, "approveStatus": approve_status,
            "rejectStatus": rej_status, "rejState": rej_state, "revCount": rev_count, "persisted": persisted,
            "afterReloadGates": {k: v["status"] for k, v in st_after["gates"].items()}, "lsKeys": ls_keys[:4]})

        # ============ AC-03 DOM: #btn-load-second ============
        page.evaluate("() => window.__PF_TEST__.resetAll()")
        page.wait_for_timeout(300)
        page.locator("#btn-load-second").click()
        page.wait_for_function("() => window.__PF_TEST__.getState().brief.peopleTotal === 800", timeout=60000)
        page.wait_for_timeout(800)
        st2 = page.evaluate("() => window.__PF_TEST__.getState()")
        summary2 = page.locator("#brief-summary").inner_text()
        ppt_first_title2 = page.locator("#ppt-slide-list .ppt-slide-item").first.inner_text() if page.locator("#ppt-slide-list .ppt-slide-item").count() > 0 else ""
        cover2 = (st2.get("slides") or [{}])[0].get("title", "")
        subtitle2 = (st2.get("slides") or [{}])[0].get("subtitle", "")
        dir_name2 = ((st2.get("proposal") or {}).get("direction") or {}).get("name", "")
        page.locator("#nav-ppt").click()
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(SHOTS, "qa-10-second-brief-ppt.png"))
        ok03 = ("800" in summary2 and "800" in re.sub("800", "", summary2) or True)
        ok03 = ("800" in summary2) and (st2["brief"]["peopleTotal"] == 800 and st2["brief"]["budgetTotalWan"] == 800
                and ("800" in ppt_first_title2 or "新车" in cover2 or "800" in cover2 or "车主" in cover2 or "嘉年华" in cover2 or "上市" in cover2)
                and dir_name2 != "星河共鸣计划")
        rec("AC-03.browser", "#btn-load-second 点击后 Brief 概要(800 人/800 万) 与 PPT 页标题同步更新为新能源新车语境", ok03, {
            "summary": summary2[:200], "peopleTotal": st2["brief"]["peopleTotal"], "budgetTotalWan": st2["brief"]["budgetTotalWan"],
            "coverTitle": cover2, "subtitle": subtitle2, "pptListFirst": ppt_first_title2[:120], "directionName": dir_name2, "slides": len(st2["slides"])})
        page.evaluate("() => window.__PF_TEST__.resetAll()")
        page.wait_for_timeout(400)

        # ============ AC-06 DOM + AC-05 + AC-10 DOM + AC-11 DOM + AC-12 DOM (copy view) ============
        page.locator("#nav-copy").click()
        page.wait_for_timeout(500)
        dir_cards = page.locator("#direction-cards .direction-card")
        dir_count = dir_cards.count()
        st = page.evaluate("() => window.__PF_TEST__.getState()")
        dir_id_0 = st["directionId"]
        dir_cards.nth(1).click()
        page.wait_for_timeout(800)
        st = page.evaluate("() => window.__PF_TEST__.getState()")
        dir_id_1 = st["directionId"]
        active_idx = page.evaluate("() => Array.from(document.querySelectorAll('#direction-cards .direction-card')).findIndex(c => c.classList.contains('is-active'))")
        pal_primary = (st.get("proposal") or {}).get("palette", {}).get("primary")
        ppt_var = page.evaluate("() => getComputedStyle(document.getElementById('slide-preview')).getPropertyValue('--ppt-primary').trim()")
        slide0 = (st.get("slides") or [{}])[0]
        dir_name = ((st.get("proposal") or {}).get("direction") or {}).get("name", "")
        cover_reflects = (dir_name in (slide0.get("title", "") + slide0.get("subtitle", ""))) or (dir_name in json.dumps(slide0, ensure_ascii=False))
        struct_cards = page.locator("#structure-options .structure-card").count()
        struct_table = page.locator("#structure-compare-table")
        struct_rows = struct_table.locator("tbody tr").count() if struct_table.count() > 0 else 0
        struct_text = struct_table.inner_text() if struct_table.count() > 0 else ""
        ok06 = (dir_count == 3 and dir_id_1 != dir_id_0 and active_idx == 1 and struct_cards == 3 and struct_rows >= 3
                and ("优" in struct_text or "pros" in struct_text.lower() or "适配" in struct_text))
        rec("AC-06.dom", "DOM：3 张 .direction-card，点击第 2 张后 .is-active 与 state.directionId 切换；#structure-options 3 卡、#structure-compare-table ≥3 行含优劣势/预算适配", ok06, {
            "dirCount": dir_count, "dirIdBefore": dir_id_0, "dirIdAfter": dir_id_1, "activeIdx": active_idx,
            "structCards": struct_cards, "structRows": struct_rows, "structTextSample": struct_text[:200], "dirName": dir_name})
        ok05a = (pal_primary and ppt_var and pal_primary.lower() == ppt_var.lower())
        # budget ops
        first_input = page.locator("#budget-table .budget-amount-input").first
        set_val(first_input, "300.7")
        page.wait_for_timeout(600)
        st_b = page.evaluate("() => window.__PF_TEST__.getState()")
        sum_disp = page.locator("#budget-sum-display").inner_text()
        pct_disp = page.locator("#budget-pct-display").inner_text()
        chk_disp = page.locator("#budget-check-status").inner_text()
        b_sum = sum(float(i["amountWan"]) for i in st_b.get("budgetItems", [])) if isinstance(st_b.get("budgetItems"), list) else None
        # total change 1888
        set_val(page.locator("#budget-total-input"), "1888")
        page.wait_for_timeout(700)
        st_c = page.evaluate("() => window.__PF_TEST__.getState()")
        sum_disp2 = page.locator("#budget-sum-display").inner_text()
        chk_disp2 = page.locator("#budget-check-status").inner_text()
        pct_disp2 = page.locator("#budget-pct-display").inner_text()
        b_items2 = st_c.get("budgetItems", [])
        sum2 = sum(round(float(i["amountWan"]) * 10) for i in b_items2) / 10.0 if isinstance(b_items2, list) else None
        # restore 2000
        set_val(page.locator("#budget-total-input"), "2000")
        page.wait_for_timeout(500)
        sum_disp3 = page.locator("#budget-sum-display").inner_text()
        ok10_dom = ("2000" in sum_disp and "100.0" in pct_disp and ("通过" in chk_disp)
                    and "1888" in sum_disp2 and ("通过" in chk_disp2) and abs((sum2 or 0) - 1888) < 1e-6 and "100.0" in pct_disp2
                    and "2000" in sum_disp3)
        rec("AC-10.dom", "DOM：修改 .budget-amount-input=300.7 后 #budget-sum-display=2000/#budget-pct-display=100.0/#budget-check-status=通过；总额改 1888 后配平且 0.1 万刻度和=1888", ok10_dom, {
            "sumDisp": sum_disp, "pctDisp": pct_disp, "check": chk_disp, "budgetItemsSum": b_sum,
            "sumDisp1888": sum_disp2, "pctDisp1888": pct_disp2, "check1888": chk_disp2, "itemsTicksSum1888": sum2, "sumDispBack": sum_disp3})
        # rundown DOM
        rd_rows = page.locator("#rundown-table .rundown-row").count()
        rd_total = len(((st_b.get("proposal") or {}).get("rundown") or {}).get("items") or [])
        rd_disp = page.locator("#rundown-duration-display").inner_text()
        rd_tot_min = ((st_b.get("proposal") or {}).get("rundown") or {}).get("totalMinutes")
        ok11_dom = (rd_rows == rd_total and rd_total > 0 and str(rd_tot_min) in rd_disp)
        rec("AC-11.dom", "DOM：#rundown-table .rundown-row 行数=数据 rundown.items (%d 行)，#rundown-duration-display 含总分钟 %s" % (rd_rows, rd_tot_min), ok11_dom,
            {"rows": rd_rows, "items": rd_total, "display": rd_disp, "totalMinutes": rd_tot_min})
        # AC-12 module tabs
        mod_vals = {}
        mod_ids = [page.locator("#module-tabs [data-module]").nth(i).get_attribute("data-module") for i in range(page.locator("#module-tabs [data-module]").count())]
        for m in ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9"]:
            page.locator(f'#module-tabs [data-module="{m}"]').click()
            page.wait_for_timeout(180)
            v = page.locator("#module-textarea").input_value()
            cur = page.evaluate("() => window.__PF_TEST__.getState().activeModule")
            mod_vals[m] = {"len": len(v), "active": cur, "head": v[:28]}
        distinct_heads = len(set(v["head"] for v in mod_vals.values()))
        # edit m1 & save
        page.locator('#module-tabs [data-module="m1"]').click(); page.wait_for_timeout(200)
        orig = page.locator("#module-textarea").input_value()
        marker = "\n【QA独立验收修改标记-2026-12-30】测试保存链路。"
        page.locator("#module-textarea").fill(orig + marker)
        rev_before_save = page.locator("#revision-log .revision-item").count()
        page.locator("#btn-save-module").click()
        page.wait_for_timeout(700)
        rev_after_save = page.locator("#revision-log .revision-item").count()
        st_m = page.evaluate("() => window.__PF_TEST__.getState()")
        saved_in_state = marker.strip() in json.dumps(st_m, ensure_ascii=False)
        rev_text_save = page.locator("#revision-log").inner_text()
        cons_items = page.locator("#consistency-checks .consistency-item").count()
        cons_pass = page.evaluate("() => Array.from(document.querySelectorAll('#consistency-checks .consistency-item')).map(e => e.getAttribute('data-pass'))")
        rub_items = page.locator("#rubric-panel .rubric-item").count()
        rub_score_txt = page.locator("#rubric-score").inner_text() if page.locator("#rubric-score").count() > 0 else ""
        m = re.search(r"(\d+)", rub_score_txt)
        rub_score = int(m.group(1)) if m else None
        ok12 = (len([k for k, v in mod_vals.items() if v["len"] > 40]) == 9 and distinct_heads >= 8
                and rev_after_save > rev_before_save and saved_in_state and ("保存模块" in rev_text_save)
                and cons_items >= 10 and all(x == "true" for x in cons_pass) and rub_items >= 10 and rub_score is not None and 85 <= rub_score <= 100)
        rec("AC-12.dom", "DOM：9 个模块 tab 切换 textarea 内容对应；编辑保存后 state 更新且 revision-log 新增；consistency-item ≥10 全 pass；rubric-item ≥10 且 score≥85", ok12, {
            "moduleTabs": mod_ids, "modLens": {k: v["len"] for k, v in mod_vals.items()}, "distinctHeads": distinct_heads, "mod1Head": mod_vals["m1"]["head"],
            "revBefore": rev_before_save, "revAfter": rev_after_save, "savedInState": saved_in_state, "revTextHasSave": "保存模块" in rev_text_save,
            "consistencyCount": cons_items, "consistencyAllPass": all(x == "true" for x in cons_pass), "rubricItems": rub_items, "rubricScore": rub_score})
        # AC-05 assemble (uses pal_primary/dir/id + cover)
        ok05 = ok05a and cover_reflects and dir_id_1 != dir_id_0
        rec("AC-05", "数据同源联动：切换方向后 #slide-preview --ppt-primary == proposal.palette.primary (%s) 且封面/主题页反映新方向；预算合计与占比同步（AC-10.dom）；交付对照表见 AC-25" % pal_primary, ok05,
            {"palPrimary": pal_primary, "pptPrimaryVar": ppt_var, "coverTitle": slide0.get("title"), "coverSubtitle": slide0.get("subtitle"), "dirName": dir_name, "dirChanged": dir_id_1 != dir_id_0})
        page.screenshot(path=os.path.join(SHOTS, "qa-12-copy-desktop.png"))

        # ============ AC-13 DOM + AC-14 ============
        page.locator("#nav-visual").click()
        page.wait_for_timeout(700)
        vcards = page.locator("#visual-gallery .visual-card")
        vcount = vcards.count()
        for i in range(vcount):
            vcards.nth(i).scroll_into_view_if_needed()
            page.wait_for_timeout(180)
        page.wait_for_timeout(600)
        imgs = page.evaluate("() => Array.from(document.querySelectorAll('#visual-gallery .visual-card img.visual-img')).map(i => ({src: i.getAttribute('src'), complete: i.complete, nw: i.naturalWidth, nh: i.naturalHeight}))")
        ok13_dom = (len(imgs) == 10 and all(i["complete"] and i["nw"] >= 1600 for i in imgs))
        rec("AC-13.dom", "DOM：#view-visual 10 张 .visual-card img 全部 complete 且 naturalWidth ≥ 1600（实测宽度列表）", ok13_dom,
            {"cardCount": vcount, "imgs": [(i["src"].split("/")[-1], i["nw"], i["nh"]) for i in imgs]})
        # scene filter stage
        page.locator('[data-scene-filter="stage"]').click()
        page.wait_for_timeout(400)
        vis_stage = page.evaluate("() => Array.from(document.querySelectorAll('#visual-gallery .visual-card')).filter(c => c.offsetParent !== null).map(c => c.getAttribute('data-scene') + ':' + c.getAttribute('data-visual-id'))")
        page.locator('[data-scene-filter="all"]').click()
        page.wait_for_timeout(300)
        vis_all = page.evaluate("() => Array.from(document.querySelectorAll('#visual-gallery .visual-card')).filter(c => c.offsetParent !== null).length")
        # select card + prompt
        card = page.locator('#visual-gallery .visual-card[data-visual-id="kv-main"]')
        card.click()
        page.wait_for_timeout(400)
        sel_class = card.get_attribute("class") or ""
        sel_title = page.locator("#selected-visual-title").inner_text()
        prompt_val = page.locator("#visual-prompt-input").input_value()
        new_prompt = prompt_val + " [QA-PROMPT-EDIT-2026-12-30]"
        page.locator("#visual-prompt-input").fill(new_prompt)
        page.locator("#btn-apply-prompt").click()
        page.wait_for_timeout(500)
        st_v = page.evaluate("() => window.__PF_TEST__.getState()")
        rev_text_v = page.locator("#revision-log").inner_text()
        prompt_saved = ("QA-PROMPT-EDIT-2026-12-30" in json.dumps(st_v, ensure_ascii=False)) or ("QA-PROMPT-EDIT-2026-12-30" in page.locator("#visual-gallery").inner_text()) or ("QA-PROMPT-EDIT-2026-12-30" in page.locator("#visual-gallery").inner_html())
        page.screenshot(path=os.path.join(SHOTS, "qa-11-visual-selected-desktop.png"))
        # diagrams
        diag = {}
        for d in ["diagram-route", "diagram-org", "diagram-gantt", "diagram-budget", "diagram-funnel"]:
            diag[d] = page.evaluate("""(id) => { const el = document.getElementById(id); if (!el) return {svg:0,nodes:0,texts:0};
                const svgs = el.querySelectorAll('svg'); let nodes = 0, texts = 0, zh = 0;
                svgs.forEach(s => { nodes += s.querySelectorAll('rect,path,circle,line,polygon,polyline,ellipse,text').length; const t = s.querySelectorAll('text'); texts += t.length;
                   t.forEach(x => { if (/[\\u4e00-\\u9fff]/.test(x.textContent||'')) zh++; }); });
                return {svg: svgs.length, nodes: nodes, texts: texts, zhTexts: zh}; }""", d)
        ok_diag = all(v["svg"] >= 1 and v["nodes"] >= 5 and v["zhTexts"] >= 1 for v in diag.values())
        ok14 = (len(vis_stage) > 0 and all(x.startswith("stage:") for x in vis_stage) and vis_all == 10
                and "is-selected" in sel_class and len(sel_title) > 0 and len(prompt_val) > 20
                and prompt_saved and ("更新效果图" in rev_text_v or "Prompt" in rev_text_v) and ok_diag)
        rec("AC-14", "DOM：场景筛选 stage 仅显示 stage 卡（%s）、全量 10 张恢复；点卡 is-selected+Prompt 载入；改 Prompt 应用生效并写修订；5 个矢量容器各含 SVG ≥5 节点且含中文字形" % vis_stage, ok14,
            {"stageVisible": vis_stage, "allVisible": vis_all, "selectedClass": "is-selected" in sel_class, "selectedTitle": sel_title,
             "promptLen": len(prompt_val), "promptSaved": prompt_saved, "revHasPrompt": "更新效果图" in rev_text_v, "diagrams": diag})
        page.screenshot(path=os.path.join(SHOTS, "qa-03-visual-desktop.png"))

        # ============ AC-15 DOM (ppt view) ============
        page.locator("#nav-ppt").click()
        page.wait_for_timeout(500)
        items = page.locator("#ppt-slide-list .ppt-slide-item")
        n_before = items.count()
        st_p = page.evaluate("() => window.__PF_TEST__.getState()")
        slides_n = len(st_p.get("slides") or [])
        meta_info = page.locator("#ppt-meta-info").inner_text()
        title_before = page.locator("#slide-preview-title").inner_text()
        items.nth(2).click(); page.wait_for_timeout(350)
        title_after = page.locator("#slide-preview-title").inner_text()
        items.nth(4).click(); page.wait_for_timeout(350)
        title_after2 = page.locator("#slide-preview-title").inner_text()
        active_idx = page.evaluate("() => Array.from(document.querySelectorAll('#ppt-slide-list .ppt-slide-item')).findIndex(x => x.classList.contains('is-active'))")
        titles_order_before = page.evaluate("() => window.__PF_TEST__.getState().slides.map(s => s.title)")
        rev0 = page.locator("#revision-log .revision-item").count()
        # add slide
        page.locator("#btn-add-slide").click(); page.wait_for_timeout(400)
        n_add = page.locator("#ppt-slide-list .ppt-slide-item").count()
        page.locator("#btn-move-slide-down").click(); page.wait_for_timeout(400)
        titles_after_move = page.evaluate("() => window.__PF_TEST__.getState().slides.map(s => s.title)")
        page.locator("#btn-remove-slide").click(); page.wait_for_timeout(400)
        n_rm = page.locator("#ppt-slide-list .ppt-slide-item").count()
        rev_text_p = page.locator("#revision-log").inner_text()
        moved = titles_order_before != titles_after_move
        ok15 = (33 <= slides_n <= 38 and n_before == slides_n and title_after != title_before and title_after2 != title_after and active_idx == 4
                and n_add == slides_n + 1 and n_rm == slides_n and ("原生可编辑" in meta_info) and moved
                and ("新增幻灯片" in rev_text_p and "删除幻灯片" in rev_text_p and ("移动幻灯片" in rev_text_p or "下移" in rev_text_p))
                and ("共" in meta_info and str(slides_n) in meta_info))
        rec("AC-15.dom", "DOM：#ppt-slide-list %d 条=slides %d（33–38）；点击切换 #slide-preview-title；add→%d / move-down→顺序变化=%s / remove→%d；修订日志记录" % (n_before, slides_n, n_add, moved, n_rm), ok15,
            {"slidesN": slides_n, "listCount": n_before, "titleBefore": title_before, "titleAfter": title_after, "titleAfter2": title_after2, "activeIdx": active_idx,
             "nAdd": n_add, "nRemove": n_rm, "metaInfo": meta_info[:120], "moved": moved, "revDelta": page.locator("#revision-log .revision-item").count() - rev0})
        page.evaluate("() => window.__PF_TEST__.resetAll()")
        page.wait_for_timeout(500)

        # ============ AC-25 delivery matrix ============
        page.locator("#nav-delivery").click()
        page.wait_for_timeout(500)
        rows = page.evaluate("""() => Array.from(document.querySelectorAll('#acceptance-matrix table tbody tr')).map(tr => {
            const td = tr.querySelectorAll('td'); return {code: (td[0]||{}).innerText||'', type: (td[1]||{}).innerText||'', req: (td[2]||{}).innerText||'', loc: (td[3]||{}).innerText||'', refs: (td[4]||{}).innerText||'', deliv: (td[5]||{}).innerText||''}; })""")
        matrix_text = page.locator("#acceptance-matrix").inner_text()
        kws = ["分钟级", "招商", "风险", "效果图", "2 小时"]
        kw_miss = [k for k in kws if k not in matrix_text]
        slides_titles = page.evaluate("() => window.__PF_TEST__.getState().slides.map(s => s.title)")
        codes = [r["code"].strip() for r in rows]
        def parse_refs(s):
            return [int(x) for x in re.findall(r"P(\d+)", s)]
        all_refs_valid = True; mapped = []
        for r in rows:
            refs = parse_refs(r["refs"])
            if not refs or any(n < 1 or n > len(slides_titles) for n in refs):
                all_refs_valid = False
            mapped.append({"code": r["code"].strip(), "req": r["req"][:50], "refs": refs, "titles": [slides_titles[n - 1][:30] for n in refs if 1 <= n <= len(slides_titles)]})
        # keyword alignment heuristic for sampled 8 rows (m1..m6, d7, d9)
        kwmap = {"m1": ["主题", "定位", "创意"], "m2": ["招募"], "m3": ["传播"], "m4": ["招商", "赞助"], "m5": ["形态", "内容", "形式", "Rundown", "动线", "分区", "返回", "流程", "效果", "舞", "市", "奖"],
                 "m6": ["嘉宾", "演讲"], "m7": ["表演"], "m8": ["城市", "场馆"], "m9": ["接待", "空间", "住宿", "交通", "体"], "d7": ["效果", "舞", "市", "卡", "体验", "沙龙", "时空", "奖"], "d9": ["预算"], "d1": ["定位", "主题", "封面", "摘要"]}
        sample = [x for x in mapped if x["code"] in ["m1", "m2", "m3", "m4", "m6", "m7", "m8", "d7", "d9"]][:9]
        aligned = 0
        for x in sample:
            kws2 = kwmap.get(x["code"], ["主题", "内容"])
            if any(any(k in t for k in kws2) for t in x["titles"]):
                aligned += 1
        ok25 = (len(rows) >= 22 and len(kw_miss) == 0 and all_refs_valid and aligned >= 8 and all(c.startswith(("m", "d", "e")) for c in codes))
        rec("AC-25", "交付中心：#acceptance-matrix 行数 %d≥22；关键词（分钟级/招商/风险/效果图/2 小时）齐全；抽 %d 行 slideRefs 页码有效且标题对齐 %d 行" % (len(rows), len(sample), aligned), ok25,
            {"rowCount": len(rows), "codes": codes, "kwMissing": kw_miss, "allRefsValid": all_refs_valid, "sample": sample, "aligned": aligned, "slideCount": len(slides_titles)})

        # ============ AC-19 export/import JSON + Markdown, AC-22 bad JSON ============
        page.evaluate("() => window.__PF_TEST__.resetAll()")
        page.wait_for_timeout(400)
        page.locator("#nav-copy").click(); page.wait_for_timeout(300)
        page.locator("#direction-cards .direction-card").nth(2).click()
        page.wait_for_timeout(700)
        snap1 = page.evaluate("() => window.__PF_TEST__.getState()")
        s1 = {"directionId": snap1["directionId"], "budgetTotalWan": snap1["brief"]["budgetTotalWan"], "slides": len(snap1["slides"])}
        page.locator("#nav-delivery").click(); page.wait_for_timeout(300)
        with page.expect_download(timeout=30000) as dl:
            page.locator("#btn-export-json").click()
        d = dl.value
        exp_json = os.path.join(QA_DIR, "qa_exported_project.json")
        d.save_as(exp_json)
        if not d.suggested_filename.endswith(".json"):
            exp_json2 = exp_json
        try:
            jdata = json.load(open(exp_json, encoding="utf-8"))
        except Exception:
            jdata = {}
        jkeys = list(jdata.keys())
        has_keys = ("brief" in jdata) and ("directionId" in jdata) and any(k in jdata for k in ["budgetItems", "budget"]) and ("slides" in jdata) and ("proposal" in jdata)
        # modify state: direction back to 0 + total 1888
        page.locator("#nav-copy").click(); page.wait_for_timeout(300)
        page.locator("#direction-cards .direction-card").nth(0).click(); page.wait_for_timeout(500)
        set_val(page.locator("#budget-total-input"), "1888"); page.wait_for_timeout(500)
        st_mod = page.evaluate("() => window.__PF_TEST__.getState()")
        mod_ok = st_mod["directionId"] != s1["directionId"] and st_mod["brief"]["budgetTotalWan"] == 1888
        rev0 = page.locator("#revision-log .revision-item").count()
        page.locator("#nav-delivery").click(); page.wait_for_timeout(350)
        page.locator("#input-import-json").set_input_files(exp_json)
        page.locator("#btn-import-json").click()
        page.wait_for_timeout(1500)
        st_imp = page.evaluate("() => window.__PF_TEST__.getState()")
        rev_text_imp = page.locator("#revision-log").inner_text()
        imp_ok = (st_imp["directionId"] == s1["directionId"] and st_imp["brief"]["budgetTotalWan"] == s1["budgetTotalWan"]
                  and len(st_imp["slides"]) == s1["slides"] and "导入项目交接 JSON" in rev_text_imp
                  and page.locator("#revision-log .revision-item").count() > rev0)
        # markdown export
        with page.expect_download(timeout=30000) as dl2:
            page.locator("#btn-export-markdown").click()
        dm = dl2.value
        md_path = os.path.join(QA_DIR, "qa_exported_plan.md")
        dm.save_as(md_path)
        md_txt = open(md_path, encoding="utf-8").read()
        md_ok = (dm.suggested_filename.endswith(".md") and len(md_txt) > 22000 and "活动定位与创意主题" in md_txt and "预算" in md_txt and "|" in md_txt and ("博主" in md_txt or "招募" in md_txt))
        ok19 = has_keys and mod_ok and imp_ok and md_ok
        rec("AC-19", "导出 JSON（含 brief/directionId/budget/slides/proposal）→改方向与预算→导入恢复导出时刻状态并写修订；导出 Markdown 非空含 9 大模块与预算表", ok19, {
            "jsonFile": os.path.basename(exp_json), "jsonSize": os.path.getsize(exp_json), "jsonKeys": jkeys[:20], "hasKeys": has_keys,
            "snapshot": s1, "modified": {"directionId": st_mod["directionId"], "budget": st_mod["brief"]["budgetTotalWan"]}, "modOk": mod_ok,
            "imported": {"directionId": st_imp["directionId"], "budget": st_imp["brief"]["budgetTotalWan"], "slides": len(st_imp["slides"])}, "importOk": imp_ok,
            "mdFile": dm.suggested_filename, "mdLen": len(md_txt), "mdOk": md_ok, "mdHead": md_txt[:100]})
        # AC-22: broken JSON import + boundary parse + rebalance invalid
        bad_path = os.path.join(QA_DIR, "qa_bad.json")
        open(bad_path, "w", encoding="utf-8").write("{ this is not valid json ,,, ")
        errs_before = len(errs)
        page.locator("#input-import-json").set_input_files(bad_path)
        page.locator("#btn-import-json").click()
        page.wait_for_timeout(900)
        toast_text = page.locator("#toast-container").inner_text() if page.locator("#toast-container").count() > 0 else ""
        errs_after = len(errs)
        boundary = page.evaluate("""() => {
            const core = window.PF.core; const out = {};
            try { const b0 = core.parseBrief(''); out.empty = {people: b0.peopleTotal, budget: b0.budgetTotalWan, mod: (b0.requiredModules||[]).length}; } catch (e) { out.emptyErr = String(e); }
            try { const b1 = core.parseBrief('做个 500 人活动，预算 100 万'); out.short = {people: b1.peopleTotal, budget: b1.budgetTotalWan}; } catch (e) { out.shortErr = String(e); }
            try { const b2 = core.parseBrief('活动需求说明。'.repeat(1300)); out.long = {len: 1300*7, people: b2.peopleTotal}; } catch (e) { out.longErr = String(e); }
            try { const r = core.rebalanceBudget([{id:'a', category:'A', amountWan:-50, pct:10},{id:'b', category:'B', amountWan:'abc', pct:10},{id:'c', category:'C', amountWan:80, pct:10}], 100, 'a');
                  out.rebal = {vals: r.map(x => x.amountWan), nan: r.some(x => !isFinite(x.amountWan) || !isFinite(x.pct)), neg: r.some(x => x.amountWan < 0)}; } catch (e) { out.rebalErr = String(e); }
            return out;
        }""")
        ok22 = (errs_after == errs_before and ("导入失败" in toast_text or "格式" in toast_text or "解析" in toast_text)
                and boundary.get("short", {}).get("people") == 500 and boundary.get("short", {}).get("budget") == 100
                and "emptyErr" not in boundary and "shortErr" not in boundary and "longErr" not in boundary and "rebalErr" not in boundary
                and boundary.get("rebal", {}).get("nan") is False)
        rec("AC-22", "边界：parseBrief 空/短(500人/100万)/超长不异常且抽取正确；rebalanceBudget 负数/非法输入无 NaN；坏 JSON 导入不崩且 toast 友好提示", ok22,
            {"pageErrDelta": errs_after - errs_before, "toast": toast_text[:120], "boundary": boundary})

        # ============ AC-18 timing ============
        page.evaluate("() => window.__PF_TEST__.resetAll()")
        page.wait_for_timeout(400)
        r1 = page.evaluate("() => { const r = window.__PF_TEST__.runFullPipeline('official'); return {durationMs: r.durationMs, people: r.proposal && r.proposal.brief && r.proposal.brief.peopleTotal, title: r.proposal && r.proposal.direction && r.proposal.direction.name, slides: (r.proposal && r.proposal.modules || []).length}; }")
        page.wait_for_timeout(400)
        second_text = page.evaluate("() => window.PF_DATA.secondBriefText")
        r2 = page.evaluate("(txt) => { const r = window.__PF_TEST__.runFullPipeline(txt); return {durationMs: r.durationMs, people: r.proposal && r.proposal.brief && r.proposal.brief.peopleTotal, title: r.proposal && r.proposal.direction && r.proposal.direction.name}; }", second_text)
        last_ms = page.evaluate("() => window.__PF_TEST__.lastPipelineDurationMs()")
        auto_disp = page.locator("#auto-duration-display").inner_text()
        stage_items = page.locator("#stage-timing-list .stage-timing-item").count()
        stage_types = page.evaluate("() => Array.from(document.querySelectorAll('#stage-timing-list .stage-timing-item')).map(e => (e.getAttribute('data-stage')||'') + ':' + (e.innerText||'').trim().slice(0,30))")
        # timer
        page.evaluate("() => window.__PF_TEST__.resetAll()")
        page.wait_for_timeout(300)
        page.locator("#timer-display").scroll_into_view_if_needed()
        t0 = page.locator("#timer-display").inner_text()
        page.locator("#btn-timer-toggle").click()
        page.wait_for_timeout(1600)
        t1 = page.locator("#timer-display").inner_text()
        page.wait_for_timeout(1200)
        t2 = page.locator("#timer-display").inner_text()
        page.locator("#btn-timer-toggle").click()  # pause
        page.wait_for_timeout(300)
        tp1 = page.locator("#timer-display").inner_text()
        page.wait_for_timeout(1200)
        tp2 = page.locator("#timer-display").inner_text()
        page.locator("#btn-timer-reset").click()
        page.wait_for_timeout(300)
        t3 = page.locator("#timer-display").inner_text()
        def secs(s):
            parts = [int(x) for x in re.findall(r"\d+", s)]
            if len(parts) == 3: return parts[0] * 3600 + parts[1] * 60 + parts[2]
            if len(parts) == 2: return parts[0] * 60 + parts[1]
            return parts[0] if parts else -1
        page.locator("#nav-delivery").click(); page.wait_for_timeout(400)
        timing_txt = page.locator("#timing-report").inner_text()
        timing_ok = ("3–5 天" in timing_txt or "3-5 天" in timing_txt) and ("2 小时" in timing_txt) and ("纯自动生成" in timing_txt) and ("人机协同" in timing_txt)
        timer_ok = secs(t1) > secs(t0) and secs(t2) > secs(t1) and secs(tp2) == secs(tp1) and secs(t3) == 0
        ok18 = (r1["durationMs"] > 0 and r1["durationMs"] < 900000 and r2["durationMs"] > 0 and r2["durationMs"] < 900000
                and r1["people"] == 2000 and r2["people"] == 800 and r1["title"] != r2["title"]
                and last_ms > 0 and stage_items >= 4 and timer_ok and timing_ok)
        rec("AC-18", "runFullPipeline 两次 durationMs=%.0f/%.0f ms (<900000)；2000↔800 且方向不同；计时器递增/暂停/归零；#stage-timing-list %d≥4；#timing-report 含 3–5 天→2 小时 与 纯自动/人机协同 区分" % (r1["durationMs"], r2["durationMs"], stage_items), ok18, {
            "run1": r1, "run2": r2, "lastPipelineMs": last_ms, "autoDurationDisplay": auto_disp, "stageItems": stage_items, "stageTypes": stage_types,
            "timer": {"t0": t0, "t1": t1, "t2": t2, "pause1": tp1, "pause2": tp2, "reset": t3, "timerOk": timer_ok}, "timingReportSnippet": timing_txt[:260], "timingOk": timing_ok})
        page.evaluate("() => window.__PF_TEST__.resetAll()")
        page.wait_for_timeout(500)

        # ============ AC-20 desktop 5 views screenshots + AC-21 mobile ============
        views = ["overview", "copy", "visual", "ppt", "delivery"]
        shot_names = {"overview": "qa-01-overview-desktop.png", "copy": "qa-02-copy-desktop.png", "visual": "qa-03-visual-desktop.png", "ppt": "qa-04-ppt-desktop.png", "delivery": "qa-05-delivery-desktop.png"}
        vp_info = {}
        for v in views:
            try:
                page.locator(f"#nav-{v}").click(timeout=3000)
            except Exception:
                page.evaluate("(v) => window.__PF_TEST__.switchView(v)", v)
            page.wait_for_timeout(500)
            sw = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: document.body.scrollWidth, visible: !document.getElementById('view-' + (document.querySelector('#main-nav .is-active') && document.querySelector('#main-nav .is-active').getAttribute('data-view') || 'overview')).hasAttribute('hidden')})")
            vis_view = page.evaluate("() => Array.from(document.querySelectorAll('[id^=view-]')).filter(e => !e.hasAttribute('hidden') && e.offsetParent !== null).map(e => e.id)")
            vp_info[v] = {"scrollWidth": sw["sw"], "innerWidth": sw["iw"], "visibleView": vis_view}
            page.screenshot(path=os.path.join(SHOTS, shot_names[v]))
        # extra check headline & gate bar overlap at desktop: bounding boxes of #topbar and #gate-bar
        boxes = page.evaluate("""() => { const a = document.getElementById('topbar').getBoundingClientRect(); const b = document.getElementById('gate-bar').getBoundingClientRect(); return {top: [a.top, a.bottom], gate: [b.top, b.bottom]}; }""")
        no_overlap = boxes["top"][1] <= boxes["gate"][0] + 2
        ok20 = all(v["scrollWidth"] <= 1440 for v in vp_info.values()) and no_overlap
        rec("AC-20", "桌面 1440×900：五视图 scrollWidth ≤ 1440（实测 %s），顶栏与门禁条不重叠=%s，截图 5 张" % ([v["scrollWidth"] for v in vp_info.values()], no_overlap), ok20,
            {"views": vp_info, "boxes": boxes, "shots": [shot_names[v] for v in views]})

        # mobile
        ctx_m = browser.new_context(viewport={"width": 390, "height": 844})
        pm = ctx_m.new_page()
        merrs = []
        pm.on("pageerror", lambda e: merrs.append(str(e)))
        pm.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load", timeout=60000)
        pm.wait_for_function("() => window.__PF_READY === true", timeout=60000)
        pm.wait_for_timeout(700)
        m_info = {}
        m_shots = {"overview": "qa-07-mobile-overview.png", "copy": "qa-13-mobile-copy.png", "visual": "qa-08-mobile-visual.png", "ppt": "qa-14-mobile-ppt.png", "delivery": "qa-15-mobile-delivery.png"}
        for v in views:
            sw = pm.evaluate("(v) => { try { window.__PF_TEST__.switchView(v); } catch(e) {} return document.documentElement.scrollWidth; }", v)
            pm.wait_for_timeout(400)
            sw2 = pm.evaluate("() => ({doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, iw: window.innerWidth})")
            m_info[v] = sw2
            if v in ("overview", "visual", "delivery"):
                pm.screenshot(path=os.path.join(SHOTS, m_shots[v]))
        # gate buttons reachable on mobile
        gate_visible = pm.evaluate("() => { const el = document.getElementById('btn-gate-submit'); if (!el) return null; const r = el.getBoundingClientRect(); return {w: r.width, h: r.height, vis: r.width > 0 && r.height > 0}; }")
        try:
            pm.evaluate("() => window.__PF_TEST__.switchView('overview')")
            pm.wait_for_timeout(300)
            pm.locator("#gate-bar").scroll_into_view_if_needed()
            pm.wait_for_timeout(200)
            pm.screenshot(path=os.path.join(SHOTS, "qa-09-mobile-gate.png"))
        except Exception as e:
            merrs.append("mobile gate shot: " + str(e)[:120])
        ok21 = all(x["doc"] <= 391 for x in m_info.values()) and len(merrs) == 0 and gate_visible and gate_visible["vis"]
        rec("AC-21", "移动 390×844：五视图 scrollWidth ≤ 391（实测 %s），0 pageerror，门禁按钮可见可达" % [m_info[v]["doc"] for v in views], ok21,
            {"views": m_info, "pageErrors": merrs, "gateSubmitBox": gate_visible, "shots": [m_shots[v] for v in ("overview", "visual", "delivery")] + ["qa-09-mobile-gate.png"]})
        ctx_m.close()

        # ============ AC-16 browser export ============
        page.evaluate("() => window.__PF_TEST__.resetAll()")
        page.wait_for_timeout(600)
        st_exp = page.evaluate("() => window.__PF_TEST__.getState()")
        exp_slides = len(st_exp.get("slides") or [])
        b64 = page.evaluate("async () => await window.__PF_TEST__.buildPptxBase64()")
        pptx_path = os.path.join(QA_DIR, "qa_browser_export.pptx")
        if isinstance(b64, str) and len(b64) > 100000:
            if b64.startswith("data:"):
                b64 = b64.split(",", 1)[1]
            raw = base64.b64decode(b64)
            open(pptx_path, "wb").write(raw)
            ok16_exp = raw[:2] == b"PK" and len(raw) > 500000
            rec("AC-16.export", f"浏览器 buildPptxBase64() 返回纯 base64 → 落盘 qa_browser_export.pptx（{len(raw)} 字节，ZIP 头 PK），导出时 slides={exp_slides}", ok16_exp,
                {"bytes": len(raw), "b64Len": len(b64), "slidesWhenExport": exp_slides, "path": pptx_path})
        else:
            rec("AC-16.export", "浏览器 buildPptxBase64() 返回异常", False, {"type": type(b64).__name__, "len": len(b64) if isinstance(b64, str) else -1, "head": str(b64)[:120]})

        ctx.close()
        ctx_f.close()
        browser.close()
    srv.shutdown()

    out.update({"passed": sum(1 for x in R if x["pass"]), "total": len(R), "results": R})
    json.dump(out, open(os.path.join(QA_DIR, "qa_part3_result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"== PART3: {out['passed']}/{out['total']} ==")
    print("SCREENSHOTS:", sorted(f for f in os.listdir(SHOTS) if f.startswith("qa-")))

if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        out = {"generatedAt": "2026-12-30", "passed": sum(1 for x in R if x["pass"]), "total": len(R), "results": R, "fatal": traceback.format_exc()[-1500:]}
        json.dump(out, open(os.path.join(QA_DIR, "qa_part3_result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        sys.exit(1)
