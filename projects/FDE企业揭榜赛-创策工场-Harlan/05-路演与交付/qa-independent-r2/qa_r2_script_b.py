# -*- coding: utf-8 -*-
"""QA-R2 Script B: independent checks of PPTX/PDF/images/git/HTTP/compliance.
Written from scratch by QA-R2. Read-only on product files.
"""
import hashlib
import http.server
import json
import os
import re
import socket
import subprocess
import threading
import time
import urllib.request
from pathlib import Path

import fitz
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

PROOT = Path(r"D:\xiaohuanxiong\opc-2026winter\.worktree\fde-01-mvp\projects\FDE企业揭榜赛-创策工场-Harlan")
WT_ROOT = Path(r"D:\xiaohuanxiong\opc-2026winter\.worktree\fde-01-mvp")
MAIN_ROOT = Path(r"D:\xiaohuanxiong\opc-2026winter")
PITCH = PROOT / "04-数据与原型" / "pitch-forge"
EXPORTS = PITCH / "exports"
VISUALS = PITCH / "assets" / "visuals"
SHOTS = PROOT / "03-原始截图与录屏"
QA_DIR = PROOT / "05-路演与交付" / "qa-independent-r2"
OFFICIAL_DIR = PROOT / "04-数据与原型" / "官方输入材料"
QA_DIR.mkdir(parents=True, exist_ok=True)
SHOTS.mkdir(parents=True, exist_ok=True)

R = {"meta": {"startedAt": time.strftime("%Y-%m-%d %H:%M:%S")}, "checks": {}, "details": {}}


def check(name, ok, data=None):
    R["checks"][name] = {"pass": bool(ok), **(data or {})}
    print(f"{'PASS' if ok else 'FAIL'} {name}")


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def run_cmd(args, cwd):
    p = subprocess.run(args, cwd=str(cwd), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
    return {"rc": p.returncode, "stdout": p.stdout, "stderr": p.stderr}


# Extra Node probe for engine details we want precise contexts on (no dev scripts used)
node_extra_js = r"""
const PITCH = process.argv[1];
global.fflate = require(PITCH + '/vendor/fflate.umd.js');
const PF_DATA = require(PITCH + '/data/briefs.js');
const core = require(PITCH + '/assets/core.js');
const pipeline = require(PITCH + '/assets/pipeline.js');
const ob = core.parseBrief(PF_DATA.officialBriefText), sb = core.parseBrief(PF_DATA.secondBriefText);
const op = pipeline.generateProposal(ob, 'auto'), sp = pipeline.generateProposal(sb, 'auto');
const os = pipeline.generateSlides(op), ss = pipeline.generateSlides(sp);
function findStr(o, kw, path='', out=[]) {
  if (typeof o === 'string') { if (o.includes(kw)) out.push({path, snippet: o.slice(Math.max(0, o.indexOf(kw)-30), o.indexOf(kw)+kw.length+40)}); }
  else if (Array.isArray(o)) o.forEach((v,i)=>findStr(v,kw,path+'['+i+']',out));
  else if (o && typeof o === 'object') Object.entries(o).forEach(([k,v])=>findStr(v,kw,path+'.'+k,out));
  return out;
}
const stdB = core.buildBudget(ob, 'standard');
const sumDef = stdB.items.reduce((a,b)=>a+b.amountWan,0);
const pctDef = stdB.items.reduce((a,b)=>a+b.pct,0);
console.log(JSON.stringify({
  officialP21notes: os[20].notes,
  secondReviewPlanAnnual: findStr(sp.reviewPlan, '年度盛典'),
  secondAllAnnual: findStr(sp, '年度盛典').filter(x => !x.path.startsWith('.directions') && !x.path.startsWith('.direction')),
  secondVisualNoteStar: findStr(ss, '星河'),
  spAutoDir: { id: sp.direction && sp.direction.id, name: sp.direction && sp.direction.name, slogan: sp.direction && sp.direction.slogan },
  opAutoDir: { id: op.direction && op.direction.id, name: op.direction && op.direction.name, slogan: op.direction && op.direction.slogan },
  defaultBudgetExact: { sum: sumDef, strictEq2000: sumDef === 2000, pctSum: pctDef, pctStrictEq100: pctDef === 100 },
  exportJsonKeys: null
}, null, 2));
"""
ne = subprocess.run(["node", "-e", node_extra_js, str(PITCH)], capture_output=True, text=True, encoding="utf-8", timeout=60)
R["details"]["nodeExtra"] = json.loads(ne.stdout) if ne.returncode == 0 else {"err": ne.stderr}
check("Extra_official_notes_no_chezhu",
      "车主" not in (R["details"]["nodeExtra"].get("officialP21notes") or "") and
      "试驾" not in (R["details"]["nodeExtra"].get("officialP21notes") or ""),
      {"officialP21notes": R["details"]["nodeExtra"].get("officialP21notes")})

# ---------------------------------------------------------------------------
# 1. PPTX checks with python-pptx
# ---------------------------------------------------------------------------
pptx_files = {
    "official": EXPORTS / "创策工场-星河盛典提案-v1.0.pptx",
    "second": EXPORTS / "创策工场-新车发布嘉年华提案-复跑样例.pptx",
}
pdf_files = {
    "official": EXPORTS / "创策工场-星河盛典提案-v1.0.pdf",
    "second": EXPORTS / "创策工场-新车发布嘉年华提案-复跑样例.pdf",
}


def shape_all_text(shape):
    texts = []
    if shape.has_text_frame:
        texts.append(shape.text_frame.text)
    if shape.has_table:
        for row in shape.table.rows:
            for cell in row.cells:
                texts.append(cell.text)
    if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
        for sub in shape.shapes:
            texts.append(shape_all_text(sub))
    return "\n".join(texts)


def check_fonts_nonempty(slide):
    # Check runs have latin or eastAsia typeface in XML
    from pptx.oxml.ns import qn
    total_runs = 0
    missing_ea = 0
    font_names = set()
    for shape in slide.shapes:
        tfs = []
        if shape.has_text_frame:
            tfs.append(shape.text_frame)
        if shape.has_table:
            for row in shape.table.rows:
                for cell in row.cells:
                    tfs.append(cell.text_frame)
        for tf in tfs:
            for p in tf.paragraphs:
                for r in p.runs:
                    if not r.text.strip():
                        continue
                    total_runs += 1
                    rPr = r._r.find(qn("a:rPr"))
                    ea = rPr.find(qn("a:ea")) if rPr is not None else None
                    latin = rPr.find(qn("a:latin")) if rPr is not None else None
                    ea_name = ea.get("typeface") if ea is not None else None
                    latin_name = latin.get("typeface") if latin is not None else (r.font.name or None)
                    if latin_name:
                        font_names.add(latin_name)
                    if not (ea_name or latin_name):
                        missing_ea += 1
    return {"totalRuns": total_runs, "runsWithoutAnyTypeface": missing_ea, "fontNames": sorted(font_names)}


pptx_report = {}
for key, path in pptx_files.items():
    prs = Presentation(str(path))
    w_in = prs.slide_width / 914400.0
    h_in = prs.slide_height / 914400.0
    sw_emu, sh_emu = prs.slide_width, prs.slide_height
    page_rows = []
    table_pages = 0
    max_pic_ratio = 0.0
    min_nonpic_shapes = 10**9
    min_nonpic_text_shapes = 10**9
    bad_tokens = []
    ellipsis_pptx = {"ellipsis": 0, "threeDots": 0}
    cross_ind_terms = {"车主": [], "试驾": [], "经销商": []} if key == "official" else {t: [] for t in ["获奖博主专访", "粉丝团", "应援失控", "博主差旅", "分粉丝团批次入场", "圈层应援"]}
    font_agg = {"totalRuns": 0, "runsWithoutAnyTypeface": 0, "fontNames": set()}
    for idx, slide in enumerate(prs.slides, start=1):
        nonpic = 0
        nonpic_text = 0
        tables = 0
        pics = []
        texts = []
        for sh in slide.shapes:
            if sh.shape_type == MSO_SHAPE_TYPE.PICTURE:
                pics.append(sh)
            else:
                nonpic += 1
                t = shape_all_text(sh)
                texts.append(t)
                if t.strip():
                    nonpic_text += 1
            if sh.has_table:
                tables += 1
        # notes text
        notes_txt = ""
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame is not None:
            notes_txt = slide.notes_slide.notes_text_frame.text
        full_txt = "\n".join(texts) + "\n" + notes_txt
        for tok in ["undefined", "NaN", "[object Object]"]:
            c = full_txt.count(tok)
            if c:
                bad_tokens.append({"page": idx, "token": tok, "count": c})
        ellipsis_pptx["ellipsis"] += full_txt.count("…")
        ellipsis_pptx["threeDots"] += full_txt.count("...")
        for term in cross_ind_terms:
            if term in full_txt:
                cross_ind_terms[term].append({"page": idx, "inNotes": term in notes_txt, "snippet": full_txt[max(0, full_txt.index(term) - 20):full_txt.index(term) + 30]})

        # picture area ratio & stretch check (compare effective cropped source aspect ratio to shape aspect ratio)
        pic_area_sum = 0.0
        stretches = []
        for p in pics:
            ratio_area = (p.width * p.height) / float(sw_emu * sh_emu)
            pic_area_sum += ratio_area
            iw, ih = p.image.size
            cl, cr, ct, cb = p.crop_left, p.crop_right, p.crop_top, p.crop_bottom
            vis_w = iw * max(1e-6, 1.0 - cl - cr)
            vis_h = ih * max(1e-6, 1.0 - ct - cb)
            src_ratio = vis_w / vis_h
            disp_ratio = p.width / float(p.height)
            err_pct = abs(disp_ratio - src_ratio) / src_ratio * 100.0
            if err_pct > 2.0:
                stretches.append({"dispRatio": round(disp_ratio, 4), "srcRatioCropped": round(src_ratio, 4), "errPct": round(err_pct, 2), "wIn": round(p.width / 914400, 3), "hIn": round(p.height / 914400, 3)})
        # Also compute union bounding coverage upper bound of non-overlapping vs sum
        max_pic_ratio = max(max_pic_ratio, pic_area_sum)
        min_nonpic_shapes = min(min_nonpic_shapes, nonpic)
        min_nonpic_text_shapes = min(min_nonpic_text_shapes, nonpic_text)
        if tables > 0:
            table_pages += 1
        fonts_info = check_fonts_nonempty(slide)
        font_agg["totalRuns"] += fonts_info["totalRuns"]
        font_agg["runsWithoutAnyTypeface"] += fonts_info["runsWithoutAnyTypeface"]
        font_agg["fontNames"].update(fonts_info["fontNames"])
        title_txt = ""
        for t in texts:
            if t.strip():
                title_txt = t.strip().split("\n")[0][:60]
                break
        page_rows.append({
            "page": idx, "nonpicShapes": nonpic, "nonpicTextShapes": nonpic_text, "tables": tables,
            "pictures": len(pics), "sumPicAreaRatio": round(pic_area_sum, 4),
            "maxSinglePicAreaRatio": round(max([((p.width * p.height) / float(sw_emu * sh_emu)) for p in pics] or [0]), 4),
            "stretchCount": len(stretches), "stretchSample": stretches[:2],
            "notesLen": len(notes_txt), "firstText": title_txt
        })
    font_agg["fontNames"] = sorted(font_agg["fontNames"])
    full_page_image_pages = [r["page"] for r in page_rows if r["nonpicTextShapes"] == 0 and r["maxSinglePicAreaRatio"] >= 0.85]
    stretch_pages = [r["page"] for r in page_rows if r["stretchCount"] > 0]
    low_nonpic_pages = [r["page"] for r in page_rows if r["nonpicShapes"] < 3]
    low_nonpic_text_pages = [r["page"] for r in page_rows if r["nonpicTextShapes"] < 3]
    info = {
        "file": path.name, "bytes": path.stat().st_size, "slideWidthIn": round(w_in, 4), "slideHeightIn": round(h_in, 4),
        "slideCount": len(prs.slides), "tablePages": table_pages, "minNonpicShapes": min_nonpic_shapes,
        "minNonpicTextShapes": min_nonpic_text_shapes, "lowNonpicPages": low_nonpic_pages,
        "lowNonpicTextPages": low_nonpic_text_pages, "maxSumPicAreaRatio": round(max_pic_ratio, 4),
        "fullPageImageOnlyPages": full_page_image_pages, "stretchPages": stretch_pages,
        "stretchDetails": [r for r in page_rows if r["stretchCount"] > 0][:10],
        "badTokens": bad_tokens, "ellipsis": ellipsis_pptx, "crossIndTerms": cross_ind_terms,
        "fonts": font_agg, "pages": page_rows,
    }
    pptx_report[key] = info
    ok = (abs(w_in - 13.333) < 0.01 and abs(h_in - 7.5) < 0.01 and 33 <= len(prs.slides) <= 38 and
          not low_nonpic_pages and not full_page_image_pages and table_pages >= 8 and
          len(bad_tokens) == 0 and not stretch_pages and font_agg["runsWithoutAnyTypeface"] == 0 and
          ellipsis_pptx["ellipsis"] == 0 and all(len(v) == 0 for v in cross_ind_terms.values()))
    check(f"AC16_pptx_{key}", ok, {k: v for k, v in info.items() if k != "pages"})

R["details"]["pptx"] = pptx_report

# ---------------------------------------------------------------------------
# 2. PDF checks with PyMuPDF (fitz)
# ---------------------------------------------------------------------------
pdf_report = {}
render_pages = [3, 6, 7, 10, 16, 22, 26, 32, 35]
for key, path in pdf_files.items():
    doc = fitz.open(str(path))
    ell = 0
    dots3 = 0
    out_of_bounds = []
    blank_pages = []
    page_dims = set()
    p22_times = []
    p26_info = {"chars": 0, "hasTimeLike": []}
    per_page_chars = []
    for i, page in enumerate(doc, start=1):
        r = page.rect
        page_dims.add((round(r.width, 2), round(r.height, 2)))
        txt = page.get_text("text")
        per_page_chars.append(len(txt.strip()))
        ell += txt.count("…")
        dots3 += txt.count("...")
        if len(txt.strip()) < 10 and len(page.get_images()) == 0:
            blank_pages.append(i)
        d = page.get_text("dict")
        for blk in d.get("blocks", []):
            for line in blk.get("lines", []):
                for sp in line.get("spans", []):
                    x0, y0, x1, y1 = sp["bbox"]
                    if x0 < -1.0 or y0 < -1.0 or x1 > r.width + 1.0 or y1 > r.height + 1.0:
                        out_of_bounds.append({"page": i, "bbox": [round(v, 1) for v in sp["bbox"]], "text": sp.get("text", "")[:40]})
        if i == 22:
            # capture time range patterns and suspicious trailing dashes
            t_ranges = re.findall(r"\d{2}:\d{2}\s*[–—\-~～]?\s*(?:\d{2}:\d{2})?", txt)
            p22_times = t_ranges[:40]
            bad_dash = re.findall(r"\d{2}:\d{2}\s*[–—\-](?!\s*\d)", txt)
            p22_bad_dash = bad_dash
        else:
            p22_bad_dash = locals().get("p22_bad_dash", []) if key == "official" and i < 22 else []
        if i == 26:
            p26_info["chars"] = len(txt)
            p26_info["sample"] = txt[:600]

    # render all pages for overview; save key pages also to SHOTS per prompt
    sub_all = QA_DIR / f"pdf-pages-{key}"
    sub_all.mkdir(parents=True, exist_ok=True)
    thumbs = []
    for i, page in enumerate(doc, start=1):
        pix = page.get_pixmap(matrix=fitz.Matrix(1.2, 1.2), alpha=False)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        img.save(sub_all / f"p{i:02d}.png")
        thumbs.append(img)

    # 3x3 key pages sheet: each 900x506 -> 2700x1520 (2px gaps -> exact 2700x1520: cell 900x506 with 2px padding top/bottom? use exact 2700x1520 canvas)
    sheet = Image.new("RGB", (2700, 1520), (24, 24, 40))
    for k, pno in enumerate(render_pages):
        im = thumbs[pno - 1].resize((900, 506), Image.LANCZOS)
        col, row = k % 3, k // 3
        x, y = col * 900, row * 506
        sheet.paste(im, (x, y))
        dr = ImageDraw.Draw(sheet)
        dr.rectangle([x, y, x + 78, y + 26], fill=(0, 0, 0))
        dr.text((x + 6, y + 6), f"P{pno}", fill=(255, 230, 0))
        # save individual full resolution key page to SHOTS
        thumbs[pno - 1].save(SHOTS / f"qa-r2-pdf-{key}-p{pno}.png")
    sheet_path = QA_DIR / f"qa-r2-pdf-{key}-9pages-sheet.png"
    sheet.save(sheet_path)

    # overview sheets for all pages: 2 sheets of 18 pages (3 cols x 6 rows, each 640x360 -> 1920x2160)
    overview_sheets = []
    for part in range(2):
        ov = Image.new("RGB", (1920, 2160), (20, 20, 32))
        dr = ImageDraw.Draw(ov)
        for k in range(18):
            idx = part * 18 + k
            if idx >= len(thumbs):
                break
            im = thumbs[idx].resize((640, 360), Image.LANCZOS)
            col, row = k % 3, k // 3
            x, y = col * 640, row * 360
            ov.paste(im, (x, y))
            dr.rectangle([x, y, x + 52, y + 20], fill=(0, 0, 0))
            dr.text((x + 4, y + 4), f"P{idx+1}", fill=(255, 230, 0))
        op = QA_DIR / f"qa-r2-pdf-{key}-overview-part{part+1}.png"
        ov.save(op)
        overview_sheets.append(str(op))

    # detect potential ellipsis-free truncation: lines ending with an open time dash or broken dates
    doc.close()
    info = {
        "file": path.name, "pages": len(thumbs), "pageDimsPt": sorted(page_dims),
        "expectedPt": [round(13.333 * 72, 2), 540.0],
        "ellipsisCount": ell, "threeDotsCount": dots3, "outOfBoundsSpans": len(out_of_bounds),
        "outOfBoundsSample": out_of_bounds[:10], "blankPages": blank_pages,
        "minCharsOnPage": min(per_page_chars), "minCharsPageNo": per_page_chars.index(min(per_page_chars)) + 1,
        "p22TimesSample": p22_times, "p22BadDash": p22_bad_dash, "p26Info": p26_info,
        "sheetPath": str(sheet_path), "overviewSheets": overview_sheets,
    }
    pdf_report[key] = info
    ok = (len(thumbs) == pptx_report[key]["slideCount"] and ell == 0 and dots3 == 0 and
          len(out_of_bounds) == 0 and len(blank_pages) == 0 and
          all(abs(d[0] - 13.333 * 72) < 1 and abs(d[1] - 540) < 1 for d in page_dims) and
          len(p22_bad_dash) == 0)
    check(f"AC17_pdf_{key}", ok, {k: v for k, v in info.items() if k not in ("overviewSheets",)})

R["details"]["pdf"] = pdf_report

# Save key page 22 and 26 full-size for direct inspect (they are already in SHOTS; also record path)
print("PDF rendered; P22 sample times official:", pdf_report["official"]["p22TimesSample"][:12])

# ---------------------------------------------------------------------------
# 3. Temporary HTTP server real GET checks
# ---------------------------------------------------------------------------
class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PITCH), **kwargs)
    def log_message(self, fmt, *args):
        pass

with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), QuietHandler)
t = threading.Thread(target=httpd.serve_forever, daemon=True)
t.start()

http_results = []
try:
    base = f"http://127.0.0.1:{port}/"
    from urllib.parse import quote
    def http_get(rel):
        url = base + quote(rel)
        try:
            with urllib.request.urlopen(url, timeout=20) as resp:
                data = resp.read()
                return {"rel": rel, "status": resp.status, "bytes": len(data), "diskBytes": (PITCH / rel).stat().st_size if (PITCH / rel).exists() else None}
        except Exception as e:
            return {"rel": rel, "status": "ERR", "error": str(e), "bytes": 0}

    exp_targets = [
        "exports/创策工场-星河盛典提案-v1.0.pptx",
        "exports/创策工场-星河盛典提案-v1.0.pdf",
        "exports/创策工场-新车发布嘉年华提案-复跑样例.pptx",
        "exports/创策工场-新车发布嘉年华提案-复跑样例.pdf",
        "exports/创策工场-星河盛典提案-文案全文.md",
        "exports/创策工场-新车发布嘉年华提案-文案全文.md",
        "exports/创策工场-星河盛典项目交接-v1.0.json",
        "exports/创策工场-新车发布嘉年华项目交接.json",
    ]
    for rel in exp_targets:
        http_results.append(http_get(rel))

    html = (PITCH / "index.html").read_text(encoding="utf-8")
    refs = set()
    for m in re.finditer(r'(?:src|href)\s*=\s*["\']([^"\']+)["\']', html):
        u = m.group(1)
        if u.startswith(("http://", "https://", "//", "#", "data:", "javascript:")):
            continue
        refs.add(u.split("#")[0].split("?")[0])
    for rel in sorted(refs):
        http_results.append(http_get(rel))

    # link-download-pdf / sample-pptx hrefs
    link_check = {}
    for lid in ["link-download-pdf", "link-download-sample-pptx"]:
        m = re.search(r'<a[^>]*id=["\']' + lid + r'["\'][^>]*>', html)
        if not m:
            m = re.search(r'<a[^>]*href=["\'][^"\']*["\'][^>]*id=["\']' + lid + r'["\'][^>]*>', html)
        tag = m.group(0) if m else ""
        hm = re.search(r'href=["\']([^"\']+)["\']', tag)
        href = hm.group(1) if hm else None
        res = http_get(href) if href else {"status": "NO_HREF"}
        link_check[lid] = {"tag": tag[:200], "href": href, "http": res, "existsOnDisk": (PITCH / href).exists() if href else False}
    R["details"]["downloadLinks"] = link_check
finally:
    httpd.shutdown()
    httpd.server_close()

bad_http = [r for r in http_results if r.get("status") != 200 or r.get("bytes", 0) <= 0 or (r.get("diskBytes") is not None and r["bytes"] != r["diskBytes"])]
link_ok = all(v["http"].get("status") == 200 and v["existsOnDisk"] for v in R["details"]["downloadLinks"].values())
R["details"]["http"] = {"port": port, "count": len(http_results), "failures": bad_http, "results": http_results, "serverTerminated": True}
check("HTTP_all_exports_and_static_200", len(bad_http) == 0 and len(http_results) >= 18 and link_ok and len(R["details"]["http"]["results"]) > 0, {
    "testedCount": len(http_results), "failures": bad_http, "linksOk": link_ok, "downloadLinks": R["details"]["downloadLinks"]
})

# ---------------------------------------------------------------------------
# 4. AC-13 visuals
# ---------------------------------------------------------------------------
expected_pngs = [
    "kv-main.png", "stage-overview.png", "stage-award.png", "market-overview.png", "brand-booth.png",
    "fan-checkin.png", "creator-experience.png", "salon-meetup.png", "vip-lounge.png", "collateral-kit.png",
]
actual_pngs = sorted([p.name for p in VISUALS.glob("*.png")])
img_dims = {}
for name in expected_pngs:
    p = VISUALS / name
    if p.exists():
        with Image.open(p) as im:
            img_dims[name] = {"size": list(im.size), "mode": im.mode, "bytes": p.stat().st_size, "exact1600x900": im.size == (1600, 900)}
    else:
        img_dims[name] = {"missing": True, "exact1600x900": False}

# 2x5 overview sheet 3200x720
sheet25 = Image.new("RGB", (3200, 720), (18, 18, 28))
dr25 = ImageDraw.Draw(sheet25)
for i, name in enumerate(expected_pngs):
    im = Image.open(VISUALS / name).convert("RGB").resize((640, 360), Image.LANCZOS)
    col, row = i % 5, i // 5
    x, y = col * 640, row * 360
    sheet25.paste(im, (x, y))
    dr25.rectangle([x, y, x + 185, y + 26], fill=(0, 0, 0))
    dr25.text((x + 4, y + 6), f"{i+1}. {name[:20]}", fill=(255, 230, 0))
sheet25_path = QA_DIR / "qa-r2-visuals-2x5.png"
sheet25.save(sheet25_path)

# Watermark full bottom 55px strips: two sheets of 5 rows each (each row = full width 1600 split into two 800px halves stacked -> 800x110 per image, 2 cols -> 1600 wide)
# Better: 1 column of 10 full-width strips at native res 1600x55 -> image 1600 x 595 (native pixels, entire bottom width covered without omission)
wm_sheet = Image.new("RGB", (1600, 10 * 60), (255, 255, 255))
drw = ImageDraw.Draw(wm_sheet)
for i, name in enumerate(expected_pngs):
    with Image.open(VISUALS / name) as im:
        im = im.convert("RGB")
        w, h = im.size
        strip = im.crop((0, h - 55, w, h))  # 1600 x 55 native
        y = i * 60
        wm_sheet.paste(strip, (0, y))
        drw.rectangle([0, y, 22, y + 16], fill=(0, 0, 0))
        drw.text((2, y + 2), str(i + 1), fill=(255, 255, 0))
wm_path = QA_DIR / "qa-r2-visuals-watermark-bottom55-fullwidth.png"
wm_sheet.save(wm_path)

# Also zoomed watermark right corner (where AI 生成 usually is): last 360x55 bottom-right, scaled 2x -> 720x110 per row, 10 rows -> 720x1100
wm_zoom = Image.new("RGB", (760, 10 * 120), (255, 255, 255))
drz = ImageDraw.Draw(wm_zoom)
for i, name in enumerate(expected_pngs):
    with Image.open(VISUALS / name) as im:
        im = im.convert("RGB")
        w, h = im.size
        # take bottom 50px, rightmost 360px AND middle 360px side by side? Stack 3 segments horizontally: right 360, center 360 -> 720x100
        right = im.crop((w - 360, h - 50, w, h)).resize((360, 50), Image.NEAREST)
        center = im.crop((w // 2 - 180, h - 50, w // 2 + 180, h - 50)).resize((360, 50), Image.NEAREST)
        row = Image.new("RGB", (740, 110), (255, 255, 255))
        row.paste(center.resize((360, 50)), (0, 30))
        row.paste(right.resize((360, 50)), (380, 30))
        wm_zoom.paste(row, (0, i * 120))
        drz.text((4, i * 120 + 2), f"{i+1}. {name}", fill=(0, 0, 0))
wm_zoom_path = QA_DIR / "qa-r2-visuals-watermark-right-and-center.png"
wm_zoom.save(wm_zoom_path)

# PF_DATA.visuals metadata via node
vj = subprocess.run(["node", "-e", "const d=require('./data/briefs.js'); console.log(JSON.stringify(d.visuals));"], cwd=str(PITCH), capture_output=True, text=True, encoding="utf-8", timeout=30)
visuals_meta = json.loads(vj.stdout) if vj.returncode == 0 else []
allowed_scenes = {"kv", "stage", "market", "zone", "vip", "material"}
meta_issues = []
files_in_meta = []
for i, v in enumerate(visuals_meta):
    f = v.get("file", "")
    files_in_meta.append(f)
    exp_rel = f"assets/visuals/{expected_pngs[i]}" if i < len(expected_pngs) else None
    if not f.startswith("assets/visuals/") or not (PITCH / f).exists():
        meta_issues.append({"i": i, "issue": "file invalid/missing", "file": f})
    if v.get("scene") not in allowed_scenes:
        meta_issues.append({"i": i, "issue": "scene invalid", "scene": v.get("scene")})
    if not v.get("prompt") or len(str(v.get("prompt")).strip()) < 10:
        meta_issues.append({"i": i, "issue": "prompt too short/empty", "promptLen": len(str(v.get("prompt", "")))})
    if not v.get("id"):
        meta_issues.append({"i": i, "issue": "missing id"})

all_exact = all(d.get("exact1600x900") for d in img_dims.values()) and len(expected_pngs) == 10
check("AC13_visuals_dimensions_and_meta", all_exact and len(visuals_meta) == 10 and not meta_issues and set(f.replace("\\", "/") for f in files_in_meta) == set(f"assets/visuals/{n}" for n in expected_pngs), {
    "actualPngsInDir": actual_pngs, "imgDims": img_dims, "metaCount": len(visuals_meta), "metaIssues": meta_issues,
    "metaScenes": [v.get("scene") for v in visuals_meta], "metaFiles": files_in_meta,
    "sheet2x5": str(sheet25_path), "watermarkSheet": str(wm_path), "watermarkZoomSheet": str(wm_zoom_path),
})

# ---------------------------------------------------------------------------
# 5. AC-23 & AC-24 compliance
# ---------------------------------------------------------------------------
taskbook = PROOT / "00-命题与任务书.md"
tb_text = taskbook.read_text(encoding="utf-8") if taskbook.exists() else ""
tb_headings = [line for line in tb_text.splitlines() if line.startswith("#")]
# find six major chapters headings (## 一 / ## 1 / 任务一 etc.)
h2_lines = [line for line in tb_text.splitlines() if re.match(r"^##\s+", line)]
table_rows_tb = len([line for line in tb_text.splitlines() if line.strip().startswith("|")])
# Check specific keywords of six chapters and mapping table
tb_kw = ["六大", "对照", "命题", "任务"]
R["details"]["taskbook"] = {"exists": taskbook.exists(), "len": len(tb_text), "h2": h2_lines, "headingsSample": tb_headings[:40], "tablePipeLines": table_rows_tb}

info_md_path = PROOT / "01-需求理解与方案" / "04-官方输入材料说明.md"
info_md = info_md_path.read_text(encoding="utf-8") if info_md_path.exists() else ""
docx_list = list(OFFICIAL_DIR.glob("*.docx"))
docx_name = docx_list[0].name if docx_list else None
docx_sha = sha256_file(docx_list[0]) if docx_list else None
expected_sha = "05bc0db777e1d2415bb09e359df8849df8d522ae23fcb88945da03606c3ba6bf"
info_md_checks = {
    "exists": info_md_path.exists(),
    "hasFilename": bool(docx_name and docx_name in info_md),
    "hasExpectedSha256": expected_sha in info_md,
    "actualDocxSha256": docx_sha,
    "shaMatchesExpected": docx_sha == expected_sha,
    "has不可下载外发": "不可下载外发" in info_md,
    "hasSourceDesc": ("来源" in info_md or "手册" in info_md or "获取" in info_md),
    "hasGitIgnoreNote": (".gitignore" in info_md or "忽略" in info_md),
}
check("AC23_docinfo_and_sha256", all(v for k, v in info_md_checks.items() if k != "actualDocxSha256"), info_md_checks)

# Taskbook 6 chapters verification (check presence of 6 major section headings and requirement mapping table)
six_sec_pats = [
    r"任务[一1].{0,20}(背景|利润|痛点|工具|平台)",
    r"任务[二2].{0,20}(角色|协作|客户负责人|工种)",
    r"任务[三3]|三、.{0,15}交付",
]
# We'll record h2 and test mapping table keywords after reading h2 list; do heuristic + manual verification from h2
tb_has_table = ("对照" in tb_text and table_rows_tb >= 8)
six_chapter_markers = {
    "ch1_任务一": ("任务一" in tb_text) or ("一、" in tb_text),
    "ch2_任务二": ("任务二" in tb_text) or ("二、" in tb_text),
    "ch3_任务三": ("任务三" in tb_text) or ("三、" in tb_text),
    "ch4_任务四": ("任务四" in tb_text) or ("四、" in tb_text),
    "ch5_任务五": ("任务五" in tb_text) or ("五、" in tb_text),
    "ch6_任务六": ("任务六" in tb_text) or ("六、" in tb_text),
}
R["details"]["taskbook"]["sixChapterMarkers"] = six_chapter_markers
R["details"]["taskbook"]["hasMappingTable"] = tb_has_table

# Screenshot count BEFORE our E2E screenshots (note: PDF renders qa-r2-pdf-*.png were just written)
shot_files = [p for p in SHOTS.iterdir() if p.is_file() and p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")]
pre_qa_r2 = [p.name for p in shot_files if not p.name.startswith("qa-r2-")]
qa_old = [n for n in pre_qa_r2 if n.startswith("qa")]
R["details"]["screenshotsBeforeE2E"] = {"totalImageFiles": len(shot_files), "nonQAR2Count": len(pre_qa_r2), "nonQAR2Names": sorted(pre_qa_r2), "qaPrefixedCount": len(qa_old)}

# Git checks in worktree root and main repo root
rel_docx_wt = "projects/FDE企业揭榜赛-创策工场-Harlan/04-数据与原型/官方输入材料/" + (docx_name or "")
rel_dir_wt = "projects/FDE企业揭榜赛-创策工场-Harlan/04-数据与原型/官方输入材料"
rel_docx_main = rel_docx_wt

git_info = {}
for label, cwd, rel_d, rel_dir in [("worktree", WT_ROOT, rel_docx_wt, rel_dir_wt), ("main", MAIN_ROOT, rel_docx_main, rel_dir_wt)]:
    ci = run_cmd(["git", "check-ignore", "-v", rel_d], cwd)
    ls = run_cmd(["git", "ls-files"], cwd)
    ls_hits = [l for l in ls["stdout"].splitlines() if "官方输入材料" in l or l.endswith(".docx")]
    st = run_cmd(["git", "status", "--ignored", "-s", "--", rel_dir], cwd)
    st_lines = [l for l in st["stdout"].splitlines() if l.strip()]
    branch = run_cmd(["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd)
    git_info[label] = {
        "cwd": str(cwd), "branch": branch["stdout"].strip(),
        "checkIgnoreRc": ci["rc"], "checkIgnoreOut": ci["stdout"].strip(), "checkIgnoreErr": ci["stderr"].strip(),
        "lsFilesHits": ls_hits, "lsFilesRc": ls["rc"],
        "statusIgnoredOut": st_lines, "statusIgnoredAllBangBang": bool(st_lines) and all(l.startswith("!!") for l in st_lines),
    }
git_ok = all(
    g["checkIgnoreRc"] == 0 and len(g["lsFilesHits"]) == 0 and g["statusIgnoredAllBangBang"]
    for g in git_info.values()
)
R["details"]["git"] = git_info

# Pitch forbidden files & logo files
docx_in_pitch = [str(p.relative_to(PITCH)) for p in PITCH.rglob("*") if p.is_file() and p.suffix.lower() == ".docx"]
logo_candidates = [str(p.relative_to(PITCH)) for p in PITCH.rglob("*") if p.is_file() and p.suffix.lower() in (".png", ".jpg", ".jpeg", ".svg", ".webp", ".ico") and "logo" in p.name.lower()]

# Sensitive content scan on PITCH HTML/JS/MD/JSON (content only)
sensitive_patterns = {
    "phone_mobile": re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)"),
    "sk_prefix_raw": re.compile(r"sk-"),
    "sk_key_shape": re.compile(r"sk-[A-Za-z0-9_\-]{16,}"),
    "AKIA_raw": re.compile(r"AKIA"),
    "AKIA_key_shape": re.compile(r"AKIA[0-9A-Z]{16}"),
    "api_secret_word": re.compile(r"api[_\-\s]?secret", re.I),
    "Harlan": re.compile(r"Harlan"),
    "Scorpio-xu": re.compile(r"Scorpio-xu"),
}
scan_hits = {k: [] for k in sensitive_patterns}
scanned_files = 0
for p in PITCH.rglob("*"):
    if p.is_file() and p.suffix.lower() in (".html", ".htm", ".js", ".cjs", ".mjs", ".md", ".json", ".css"):
        scanned_files += 1
        try:
            txt = p.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        for k, pat in sensitive_patterns.items():
            ms = list(pat.finditer(txt))
            if ms:
                sample = []
                for m in ms[:3]:
                    s = m.start()
                    sample.append(txt[max(0, s - 20):s + 30].replace("\n", " "))
                scan_hits[k].append({"file": str(p.relative_to(PITCH)), "count": len(ms), "samples": sample})

key_sensitive_zero = all(
    len(scan_hits[k]) == 0 for k in ["phone_mobile", "sk_key_shape", "AKIA_key_shape", "api_secret_word", "Harlan", "Scorpio-xu"]
)
check("AC24_git_and_no_docx_and_secrets", git_ok and not docx_in_pitch and not logo_candidates and key_sensitive_zero, {
    "gitOk": git_ok, "git": git_info, "docxInPitch": docx_in_pitch, "logoCandidates": logo_candidates,
    "scannedFileCount": scanned_files,
    "sensitiveHitsStrict": {k: scan_hits[k] for k in ["phone_mobile", "sk_key_shape", "AKIA_key_shape", "api_secret_word", "Harlan", "Scorpio-xu"]},
    "rawPrefixHitsForTransparency": {k: scan_hits[k] for k in ["sk_prefix_raw", "AKIA_raw"]},
})

# Build provisional AC-23 pass (screenshot >=8 will be re-verified after E2E in final report aggregation)
tb_six_ok = all(six_chapter_markers.values()) and tb_has_table
check("AC23_taskbook_and_docinfo_preE2E", tb_six_ok and all(v for k, v in info_md_checks.items() if k != "actualDocxSha256") and len(pre_qa_r2) >= 8, {
    "taskbookSixMarkers": six_chapter_markers, "taskbookHasMappingTable": tb_has_table,
    "taskbookH2": h2_lines, "preE2ENonR2ScreenshotCount": len(pre_qa_r2), "infoMd": info_md_checks,
})

R["meta"]["finishedAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
out_path = QA_DIR / "script-b-results.json"
out_path.write_text(json.dumps(R, ensure_ascii=False, indent=2), encoding="utf-8")
p_cnt = sum(1 for v in R["checks"].values() if v["pass"])
f_cnt = sum(1 for v in R["checks"].values() if not v["pass"])
print(f"SCRIPT B DONE: pass={p_cnt} fail={f_cnt} -> {out_path}")
