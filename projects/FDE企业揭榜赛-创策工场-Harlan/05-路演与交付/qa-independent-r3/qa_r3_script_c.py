# -*- coding: utf-8 -*-
"""QA-R3 独立复验 · Playwright E2E 脚本（独立编写）"""
import os, sys, json, socket, subprocess, time, base64, io, re
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright
from pptx import Presentation
from PIL import Image

HERE = Path(__file__).resolve().parent
PROOT = HERE.parent.parent
PITCH = PROOT / '04-数据与原型' / 'pitch-forge'
SHOTS = PROOT / '03-原始截图与录屏'
CHROME = r'C:\Users\yx\.office-raccoon\agent\browsers\chromium-1226\chrome-win64\chrome.exe'

# free port
s = socket.socket()
s.bind(('127.0.0.1', 0))
PORT = s.getsockname()[1]
s.close()

srv = subprocess.Popen(
    [sys.executable, '-u', '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
    cwd=str(PITCH), stdout=subprocess.PIPE, stderr=subprocess.PIPE
)
time.sleep(1.2)
HTTP_URL = 'http://127.0.0.1:%d/index.html' % PORT
FILE_URL = 'file:///' + quote(str(PITCH / 'index.html').replace('\\', '/'))

out = {'checks': {}, 'facts': {}, 'consoleErrors': {}}
fails = []
def ck(cid, ok, detail=None):
    out['checks'][cid] = {'ok': bool(ok), 'detail': detail}
    if not ok:
        fails.append(cid)
    print(('PASS ' if ok else 'FAIL ') + cid + (' :: ' + json.dumps(detail, ensure_ascii=False)[:900] if detail is not None else ''))

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True, args=['--no-sandbox'])

        # ---------------- Context 1: HTTP desktop ----------------
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        page = ctx.new_page()
        errs = []
        reqs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('request', lambda r: reqs.append(r.url))
        page.goto(HTTP_URL, wait_until='load')
        page.wait_for_function('window.__PF_READY === true', timeout=20000)

        ext_reqs = [u for u in reqs if not u.startswith('http://127.0.0.1') and not u.startswith('file://') and not u.startswith('data:') and not u.startswith('blob:')]
        ready = page.evaluate('window.__PF_READY')
        title = page.title()
        brand = page.inner_text('#brand-title')
        brief_sum = page.inner_text('#brief-summary')
        st = page.evaluate('window.__PF_TEST__.getState()')
        ck('C.http.ready_and_title', ready is True and len(errs) == 0 and '创策工场' in title and '创策工场' in brand,
           {'ready': ready, 'errs': errs, 'title': title, 'brand': brand, 'extReqs': ext_reqs})
        ck('C.http.initial_state', st['brief']['peopleTotal'] == 2000 and len(st['slides']) == 36 and len(st['proposal']['modules']) == 9,
           {'people': st['brief']['peopleTotal'], 'slides': len(st['slides']), 'mods': len(st['proposal']['modules'])})
        out['facts']['ppt_meta_info'] = page.inner_text('#ppt-meta-info')
        out['facts']['brief_summary'] = brief_sum
        out['facts']['ppt_meta_count_dom'] = page.inner_text('.ppt-meta-count') if page.locator('.ppt-meta-count').count() else None
        ck('C.meta_info_36', '共 36 页' in out['facts']['ppt_meta_info'] and out['facts']['ppt_meta_count_dom'] == '共 36 页',
           {'meta': out['facts']['ppt_meta_info'], 'count': out['facts']['ppt_meta_count_dom']})

        # 5 views nav
        views = ['overview', 'copy', 'visual', 'ppt', 'delivery']
        view_results = []
        desktop_shots = []
        for i, v in enumerate(views, 1):
            page.click('#nav-' + v)
            page.wait_for_timeout(250)
            vis = page.evaluate('''(v) => {
                const names = ['overview','copy','visual','ppt','delivery'];
                const visList = names.filter(n => { const el = document.getElementById('view-' + n); return el && !el.hidden && el.style.display !== 'none'; });
                return { targetVis: document.getElementById('view-' + v).offsetParent !== null, visList, sw: document.documentElement.scrollWidth };
            }''', v)
            view_results.append({'view': v, **vis})
            if v == 'ppt':
                n_items = page.locator('#view-ppt .ppt-slide-item').count()
                n_state = page.evaluate('window.__PF_TEST__.getState().slides.length')
                ck('C.ppt_slide_item_eq_state', n_items == n_state == 36, {'dom': n_items, 'state': n_state})
            fn = HERE / ('qa-r3-desktop-%d-%s.png' % (i, v))
            page.screenshot(path=str(fn))
            desktop_shots.append(str(fn))
        ck('C.desktop.5views', all(r['targetVis'] and len(r['visList']) == 1 and r['sw'] <= 1440 for r in view_results), view_results)

        # Build contact sheet of 5 desktop views
        ims = [Image.open(x) for x in desktop_shots]
        tw = 720
        th = int(tw * 900 / 1440)
        sheet = Image.new('RGB', (tw * 2 + 12, th * 3 + 16), (18, 22, 38))
        for i, im in enumerate(ims):
            col = i % 2; row = i // 2
            sheet.paste(im.resize((tw, th)), (col * (tw + 12), row * (th + 8)))
        sheet.save(HERE / 'qa-r3-desktop-5views-sheet.png')

        # R2-05 Matrix linkage
        def read_matrix():
            return page.evaluate('''() => {
                const rows = [];
                document.querySelectorAll('#acceptance-matrix tbody tr').forEach(tr => {
                    const tds = tr.querySelectorAll('td');
                    if (tds.length >= 7) rows.push({code: tds[0].innerText.trim(), refs: tds[4].innerText.trim(), deliverable: tds[5].innerText.trim()});
                });
                return rows;
            }''')

        def expand_refs(txt):
            nums = [int(x) for x in re.findall(r'\d+', txt)]
            return nums

        def parse_deliv_range(txt):
            # first occurrence of 第 ... 页 with digits/–/、 inside
            m = re.search(r'第\s*([0-9]+(?:[–、][0-9]+)*)\s*页', txt)
            if not m:
                return []
            outn = []
            for part in m.group(1).split('、'):
                if '–' in part:
                    a, b = part.split('–')
                    outn.extend(range(int(a), int(b) + 1))
                else:
                    outn.append(int(part))
            return outn

        page.click('#nav-delivery')
        page.wait_for_timeout(200)
        mat_before = read_matrix()
        page.click('#nav-ppt')
        page.click('.ppt-slide-item[data-slide-index="0"]')
        page.click('#btn-add-slide')
        page.wait_for_timeout(200)
        st_add = page.evaluate('window.__PF_TEST__.getState()')
        page.click('#nav-delivery')
        page.wait_for_timeout(200)
        mat_after = read_matrix()

        mismatches_after = []
        for r in mat_after:
            pnums = expand_refs(r['refs'])
            dnums = parse_deliv_range(r['deliverable'])
            if pnums != dnums:
                mismatches_after.append({'code': r['code'], 'refs': r['refs'], 'pnums': pnums, 'dnums': dnums, 'deliverable': r['deliverable']})

        sample_codes = ['m1', 'm5', 'm8', 'd3', 'd8', 'e1', 'e3']
        before_map = {r['code']: r for r in mat_before}
        sample_evidence = []
        for c in sample_codes:
            b = before_map.get(c, {})
            a = next((r for r in mat_after if r['code'] == c), {})
            sample_evidence.append({'code': c, 'beforeRefs': b.get('refs'), 'afterRefs': a.get('refs'), 'afterDeliv': a.get('deliverable')})
        out['facts']['matrix_linkage_sample'] = sample_evidence
        ck('C.matrix_rows_22_add', len(mat_before) == 22 and len(mat_after) == 22 and len(st_add['slides']) == 37,
           {'before': len(mat_before), 'after': len(mat_after), 'slides': len(st_add['slides'])})
        ck('C.R2-05.matrix_sync_after_add', len(mismatches_after) == 0, mismatches_after[:5])
        # also verify at least one row actually shifted (non-zero delta)
        changed = [s for s in sample_evidence if s['beforeRefs'] != s['afterRefs']]
        ck('C.R2-05.refs_changed_for_shifted_pages', len(changed) >= 3, sample_evidence)

        # Remove slide to restore
        page.click('#nav-ppt')
        page.click('#btn-remove-slide')
        page.wait_for_timeout(200)
        st_rem = page.evaluate('window.__PF_TEST__.getState()')
        page.click('#nav-delivery')
        page.wait_for_timeout(200)
        mat_restored = read_matrix()
        same_restored = all(before_map[r['code']]['refs'] == r['refs'] for r in mat_restored)
        ck('C.R2-05.matrix_restored_after_remove', len(st_rem['slides']) == 36 and same_restored,
           {'slides': len(st_rem['slides']), 'restored': same_restored})

        # AC-04 role gate buttons
        page.click('#nav-overview')
        page.click('[data-role="planner"]')
        page.wait_for_timeout(100)
        planner_disabled = page.is_disabled('#btn-gate-approve')
        planner_status = page.inner_text('#gate-status')
        page.click('[data-role="designer"]')
        page.wait_for_timeout(100)
        designer_disabled = page.is_disabled('#btn-gate-approve')
        page.click('[data-role="account"]')
        page.wait_for_timeout(100)
        account_disabled = page.is_disabled('#btn-gate-approve')
        badge = page.inner_text('#role-badge')
        ck('C.AC04.role_gate_buttons', planner_disabled and designer_disabled and (not account_disabled) and badge == '客户负责人',
           {'plannerDisabled': planner_disabled, 'designerDisabled': designer_disabled, 'accountDisabled': account_disabled,
            'plannerStatus': planner_status, 'badge': badge})

        # AC-12 module tabs
        page.click('#nav-copy')
        page.click('#module-tabs [data-module="m1"]')
        page.wait_for_timeout(100)
        ta1 = page.input_value('#module-textarea')
        page.click('#module-tabs [data-module="m3"]')
        page.wait_for_timeout(100)
        ta3 = page.input_value('#module-textarea')
        ck('C.AC12.module_tab_switch', ta1 != ta3 and len(ta1) > 500 and len(ta3) > 500,
           {'len1': len(ta1), 'len3': len(ta3)})

        # AC-19 export JSON
        page.click('#nav-delivery')
        with page.expect_download(timeout=20000) as dl_info:
            page.click('#btn-export-json')
        dl = dl_info.value
        jpath = HERE / 'qa-r3-export.json'
        dl.save_as(str(jpath))
        jd = json.loads(jpath.read_text(encoding='utf-8'))
        ck('C.AC19.json_export', dl.suggested_filename.endswith('.json') and 'proposal' in jd and len(jd.get('proposal', {}).get('modules', [])) == 9 and len(jd.get('slides', [])) == 36,
           {'filename': dl.suggested_filename, 'keys': list(jd.keys())[:15], 'mods': len(jd.get('proposal', {}).get('modules', []))})

        # AC-22 bad JSON import
        badp = HERE / 'qa-r3-corrupt.json'
        badp.write_text('{ not valid json !!!', encoding='utf-8')
        page.set_input_files('#input-import-json', str(badp))
        page.click('#btn-import-json')
        page.wait_for_timeout(300)
        toast_txt = page.inner_text('#toast-container')
        ck('C.AC22.bad_json_toast_no_pageerror', len(errs) == 0 and len(toast_txt.strip()) > 0 and page.evaluate('window.__PF_READY') is True,
           {'errs': errs, 'toast': toast_txt[-200:]})

        # Export browser PPTX and verify native + notes
        b64 = page.evaluate('window.__PF_TEST__.buildPptxBase64()')
        pptx_bytes = base64.b64decode(b64)
        bp = HERE / 'qa-r3-browser.pptx'
        bp.write_bytes(pptx_bytes)
        prs = Presentation(str(bp))
        notes_bad = []
        notes21 = ''
        notes34 = ''
        for i, sl in enumerate(prs.slides):
            nt = sl.notes_slide.notes_text_frame.text if sl.has_notes_slide else ''
            if i == 20:
                notes21 = nt
            if i == 33:
                notes34 = nt
            if nt and (nt.endswith('…') or nt.endswith('至。') or nt.count('（') != nt.count('）') or nt.count('「') != nt.count('」')):
                notes_bad.append({'page': i + 1, 'tail': nt[-40:]})
        out['facts']['browser_pptx_notes21'] = notes21
        out['facts']['browser_pptx_notes34'] = notes34
        ck('C.browser_pptx_36_and_notes_ok', len(prs.slides) == 36 and len(notes_bad) == 0 and '将博主沙龙' in notes21 and len(notes34) <= 260,
           {'pages': len(prs.slides), 'notesBad': notes_bad, 'n21has博主沙龙': '将博主沙龙' in notes21, 'n34len': len(notes34)})

        # Second brief via #btn-load-second on http
        page.click('#btn-load-second')
        page.wait_for_timeout(500)
        st_sec = page.evaluate('window.__PF_TEST__.getState()')
        bs_sec = page.inner_text('#brief-summary')
        ck('C.AC03.load_second_sync', st_sec['brief']['peopleTotal'] == 800 and len(st_sec['slides']) == 36 and ('800' in bs_sec) and '新车' in st_sec['slides'][0]['title'],
           {'people': st_sec['brief']['peopleTotal'], 'briefSummary': bs_sec[:120], 's1Title': st_sec['slides'][0]['title'], 'n21': st_sec['slides'][20]['notes'][:30]})
        # stricter check: slides[20].notes contains 将车主沙龙 and slides JSON has 0 博主
        sjson_sec = json.dumps(st_sec['slides'], ensure_ascii=False)
        pmod_sec = json.dumps(st_sec['proposal']['modules'], ensure_ascii=False)
        ck('C.AC03.second_no_cross_words', '博主' not in sjson_sec and '博主' not in pmod_sec and '将车主沙龙' in st_sec['slides'][20]['notes'],
           {'slides博主': sjson_sec.count('博主'), 'mod博主': pmod_sec.count('博主')})

        out['consoleErrors']['http'] = errs
        ck('C.http.pageerror_zero', len(errs) == 0, errs)
        ctx.close()

        # ---------------- Context 2: file:// ----------------
        ctx2 = browser.new_context(viewport={'width': 1440, 'height': 900})
        page2 = ctx2.new_page()
        errs2 = []
        reqs2 = []
        page2.on('pageerror', lambda e: errs2.append(str(e)))
        page2.on('request', lambda r: reqs2.append(r.url))
        page2.goto(FILE_URL, wait_until='load')
        page2.wait_for_function('window.__PF_READY === true', timeout=20000)
        ext2 = [u for u in reqs2 if not u.startswith('file://') and not u.startswith('data:') and not u.startswith('blob:')]
        ck('C.file.ready_and_offline', page2.evaluate('window.__PF_READY') is True and len(errs2) == 0 and len(ext2) == 0,
           {'ready': page2.evaluate('window.__PF_READY'), 'errs': errs2, 'extReqs': ext2, 'reqCount': len(reqs2)})
        ctx2.close()

        # ---------------- Context 3: mobile 390x844 ----------------
        ctx3 = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True)
        page3 = ctx3.new_page()
        errs3 = []
        page3.on('pageerror', lambda e: errs3.append(str(e)))
        page3.goto(HTTP_URL, wait_until='load')
        page3.wait_for_function('window.__PF_READY === true', timeout=20000)
        mob_res = []
        for v in ['copy', 'ppt', 'delivery']:
            page3.click('#nav-' + v)
            page3.wait_for_timeout(200)
            sw = page3.evaluate('document.documentElement.scrollWidth')
            vis = page3.is_visible('#view-' + v)
            mob_res.append({'view': v, 'scrollWidth': sw, 'visible': vis})
        page3.screenshot(path=str(SHOTS / 'qa-r3-mobile.png'))
        # also full-page mobile screenshot for scroll check
        page3.screenshot(path=str(HERE / 'qa-r3-mobile-delivery.png'))
        ck('C.mobile.390_scroll_and_click', all(m['visible'] and m['scrollWidth'] <= 391 for m in mob_res) and len(errs3) == 0, mob_res)
        out['consoleErrors']['mobile'] = errs3
        ctx3.close()

        browser.close()
finally:
    srv.terminate()
    try:
        srv.wait(timeout=5)
    except Exception:
        srv.kill()

out['fails'] = fails
out['total'] = len(out['checks'])
out['passed'] = sum(1 for v in out['checks'].values() if v['ok'])
(HERE / 'script-c-results.json').write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding='utf-8')
print('\n==== SCRIPT C: %d/%d pass, fails=%s ====' % (out['passed'], out['total'], fails))
