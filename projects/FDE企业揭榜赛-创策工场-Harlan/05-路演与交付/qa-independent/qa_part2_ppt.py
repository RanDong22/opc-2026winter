# -*- coding: utf-8 -*-
"""qa_part2_ppt.py — 独立 QA：PPTX/PDF 读回与渲染（AC-16、AC-17，支持 AC-05/AC-15 补充）
输入：exports/ 下两份预生成 pptx/pdf + qa-independent/qa_browser_export.pptx（由 qa_part3_e2e.py 浏览器导出）。
输出：qa_part2_result.json + render/*.png（总览拼图 + 关键页原尺寸）。
"""
import os, re, json, io, sys
from pptx import Presentation
from pptx.util import Emu
from PIL import Image, ImageDraw
import fitz  # PyMuPDF

QA_DIR = os.path.dirname(os.path.abspath(__file__))
P = os.path.abspath(os.path.join(QA_DIR, "..", ".."))
EXPORTS = os.path.join(P, "04-数据与原型", "pitch-forge", "exports")
RENDER = os.path.join(QA_DIR, "render")
os.makedirs(RENDER, exist_ok=True)

PPTX_OFFICIAL = os.path.join(EXPORTS, "创策工场-星河盛典提案-v1.0.pptx")
PPTX_SECOND = os.path.join(EXPORTS, "创策工场-新车发布嘉年华提案-复跑样例.pptx")
PPTX_BROWSER = os.path.join(QA_DIR, "qa_browser_export.pptx")
PDF_OFFICIAL = os.path.join(EXPORTS, "创策工场-星河盛典提案-v1.0.pdf")
PDF_SECOND = os.path.join(EXPORTS, "创策工场-新车发布嘉年华提案-复跑样例.pdf")

BAD_TOKENS = ["undefined", "[object Object]", "NaN", "【待填写", "TODO", "Lorem", "TBD"]


def analyze_pptx(path):
    prs = Presentation(path)
    sw, sh = prs.slide_width, prs.slide_height
    info = {"file": os.path.basename(path), "sizeKB": round(os.path.getsize(path) / 1024, 1),
            "slideW_in": round(Emu(sw).inches, 3), "slideH_in": round(Emu(sh).inches, 3),
            "slides": len(prs.slides), "issues": [], "perSlide": []}
    if abs(sw / sh - 16 / 9) > 0.02:
        info["issues"].append(f"slide size not 16:9: {sw}x{sh}")
    tables_total = 0
    fullpic_only = []
    min_native = 999
    bad_token_hits = []
    aspect_bad = []
    font_missing = 0
    total_runs = 0
    for i, slide in enumerate(prs.slides, 1):
        native = 0  # shapes with text or geometric non-picture shapes
        pics = 0
        tables = 0
        texts = []
        for shp in slide.shapes:
            st = shp.shape_type
            if shp.has_table:
                tables += 1
                tbl = shp.table
                for row in tbl.rows:
                    for cell in row.cells:
                        t = cell.text.strip()
                        if t:
                            texts.append(t)
                            native += 0.001
                native += 1  # table counts as native editable
            if getattr(shp, "has_text_frame", False) and shp.has_text_frame:
                t = shp.text_frame.text.strip()
                if t:
                    native += 1
                    texts.append(t)
            if str(st).startswith("PICTURE") or shp.__class__.__name__ == "Picture":
                pics += 1
                try:
                    img = shp.image
                    iw, ih = img.size
                    # crop from XML
                    blipFill = shp._element.find('.//{http://schemas.openxmlformats.org/drawingml/2006/main}srcRect')
                    l = t_ = r = b = 0.0
                    if blipFill is not None:
                        l = int(blipFill.get("l", 0)) / 100000.0
                        t_ = int(blipFill.get("t", 0)) / 100000.0
                        r = int(blipFill.get("r", 0)) / 100000.0
                        b = int(blipFill.get("b", 0)) / 100000.0
                    crop_w = iw * (1 - l - r)
                    crop_h = ih * (1 - t_ - b)
                    if shp.width and shp.height and crop_h > 0:
                        disp = shp.width / shp.height
                        src = crop_w / crop_h
                        rel = abs(disp / src - 1)
                        if rel > 0.03:
                            aspect_bad.append({"slide": i, "ratio": round(disp, 3), "srcCropped": round(src, 3),
                                               "rel": round(rel, 3), "w": round(Emu(shp.width).inches, 2), "h": round(Emu(shp.height).inches, 2),
                                               "isFull": (shp.width / sw > 0.95 and shp.height / sh > 0.95)})
                        if shp.width / sw > 0.95 and shp.height / sh > 0.95:
                            fullpic_only.append({"slide": i, "native": native, "w": round(Emu(shp.width).inches, 2), "h": round(Emu(shp.height).inches, 2)})
                except Exception as e:
                    aspect_bad.append({"slide": i, "error": str(e)[:80]})
            elif not shp.has_table and not (getattr(shp, "has_text_frame", False) and shp.has_text_frame and shp.text_frame.text.strip()):
                # native geometric shape
                if shp.width and shp.height and shp.width > 20000 and shp.height > 20000:
                    native += 1
            # fonts
            if getattr(shp, "has_text_frame", False) and shp.has_text_frame:
                for para in shp.text_frame.paragraphs:
                    for run in para.runs:
                        total_runs += 1
                        if run.font.name is None:
                            # check rPr typeface
                            rpr = run._r.find('{http://schemas.openxmlformats.org/drawingml/2006/main}rPr')
                            has_ea = False
                            if rpr is not None:
                                ea = rpr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}ea')
                                la = rpr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}latin')
                                has_ea = (ea is not None and ea.get('typeface')) or (la is not None and la.get('typeface'))
                            if not has_ea:
                                font_missing += 1
        nt = "\n".join(texts)
        for tok in BAD_TOKENS:
            if tok in nt:
                bad_token_hits.append({"slide": i, "token": tok, "sample": nt[max(0, nt.find(tok) - 30): nt.find(tok) + 40]})
        tables_total += tables
        if tables > 0:
            native += 1
        if i == 1:
            first_title = texts[0][:60] if texts else ""
        if native < min_native and not (tables == 0 and native >= 2 and pics == 0):
            pass
        # native count: text shapes + shapes + tables (avoid double count) -> recompute cleanly
        native_text_shapes = sum(1 for s in slide.shapes if getattr(s, "has_text_frame", False) and s.has_text_frame and s.text_frame.text.strip())
        native_tables = sum(1 for s in slide.shapes if s.has_table)
        native_shapes = sum(1 for s in slide.shapes if (not s.has_table) and not (getattr(s, "has_text_frame", False) and s.has_text_frame and s.text_frame.text.strip()) and (not str(s.shape_type).startswith("PICTURE")) and s.__class__.__name__ != "Picture" and s.width and s.height and s.width > 20000 and s.height > 20000)
        native_total = native_text_shapes + native_tables + native_shapes
        info["perSlide"].append({"slide": i, "textShapes": native_text_shapes, "tables": native_tables, "shapes": native_shapes,
                                 "pics": pics, "nativeTotal": native_total, "title": (texts[0][:40] if texts else "")})
    info["tablesTotal"] = tables_total
    info["tablesPages"] = sum(1 for p in info["perSlide"] if p["tables"] > 0)
    info["slidesNativeLT3"] = [p for p in info["perSlide"] if p["nativeTotal"] < 3]
    info["fullScreenPicSlides"] = fullpic_only
    info["aspectBad"] = aspect_bad[:20]
    info["aspectBadCount"] = len(aspect_bad)
    info["badTokens"] = bad_token_hits[:20]
    info["fontMissingRuns"] = font_missing
    info["totalRuns"] = total_runs
    info["firstSlideNonEmptyText"] = info["perSlide"][0]["textShapes"] if info["perSlide"] else 0
    return info


def pdf_geom(pdf_path):
    """span-level bbox geometry: out of bounds / real text overlaps / truncation ellipsis / empty pages"""
    doc = fitz.open(pdf_path)
    res = {"file": os.path.basename(pdf_path), "pages": doc.page_count, "pageSize": None, "outOfBounds": [],
           "overlaps": [], "emptyPages": [], "page_text_len": [], "ellipsis": []}
    for pno in range(doc.page_count):
        page = doc[pno]
        rect = page.rect
        res["pageSize"] = [round(rect.width, 1), round(rect.height, 1)]
        d = page.get_text("dict")
        spans = []
        tlen = 0
        for blk in d.get("blocks", []):
            if blk.get("type", 0) != 0:
                continue
            for ln in blk.get("lines", []):
                for sp in ln.get("spans", []):
                    txt = (sp.get("text") or "").strip()
                    if not txt:
                        continue
                    x0, y0, x1, y1 = sp["bbox"]
                    tlen += len(txt)
                    spans.append((x0, y0, x1, y1, txt))
                    if x0 < -2 or y0 < -2 or x1 > rect.width + 2 or y1 > rect.height + 2:
                        res["outOfBounds"].append({"page": pno + 1, "bbox": [round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)], "text": txt[:40]})
                    if "…" in txt or "..." in txt:
                        res["ellipsis"].append({"page": pno + 1, "text": txt[:48]})
        # span-level overlap: significant intersection of smaller span
        real = [s for s in spans if len(s[4].replace(" ", "")) >= 2]
        for i in range(len(real)):
            for j in range(i + 1, len(real)):
                a, b = real[i], real[j]
                ix0, iy0 = max(a[0], b[0]), max(a[1], b[1])
                ix1, iy1 = min(a[2], b[2]), min(a[3], b[3])
                if ix1 > ix0 and iy1 > iy0:
                    inter = (ix1 - ix0) * (iy1 - iy0)
                    min_area = min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
                    if min_area > 0 and inter / min_area > 0.30 and inter > 60:
                        res["overlaps"].append({"page": pno + 1, "ratio": round(inter / min_area, 2), "a": a[4][:30], "b": b[4][:30]})
        if tlen == 0:
            res["emptyPages"].append(pno + 1)
        res["page_text_len"].append(tlen)
    res["totalTextChars"] = sum(res["page_text_len"])
    res["minTextPage"] = min(res["page_text_len"]) if res["page_text_len"] else 0
    doc.close()
    return res


def render_pdf(pdf_path, prefix, pages=None, width_px=1280):
    out = []
    doc = fitz.open(pdf_path)
    for pno in range(doc.page_count):
        if pages is not None and (pno + 1) not in pages:
            continue
        page = doc[pno]
        z = width_px / page.rect.width
        pix = page.get_pixmap(matrix=fitz.Matrix(z, z))
        fp = os.path.join(RENDER, f"{prefix}_p{pno + 1:02d}.png")
        pix.save(fp)
        out.append(fp)
    doc.close()
    return out


def make_grids(pngs, prefix, cols=3, rows=3, thumb_w=480, label=True):
    grids = []
    per = cols * rows
    for gi in range(0, len(pngs), per):
        chunk = pngs[gi:gi + per]
        im0 = Image.open(chunk[0])
        tw = thumb_w
        th = int(tw * im0.height / im0.width)
        pad = 10
        sheet = Image.new("RGB", (cols * (tw + pad) + pad, rows * (th + pad + (18 if label else 0)) + pad), (240, 240, 244))
        dr = ImageDraw.Draw(sheet)
        for k, fp in enumerate(chunk):
            im = Image.open(fp).convert("RGB").resize((tw, th))
            c, r = k % cols, k // cols
            x = pad + c * (tw + pad)
            y = pad + r * (th + pad + (18 if label else 0))
            sheet.paste(im, (x, y))
            if label:
                dr.text((x + 4, y + th + 3), os.path.basename(fp), fill=(40, 40, 60))
        out = os.path.join(RENDER, f"{prefix}_grid{gi // per + 1}.png")
        sheet.save(out)
        grids.append(out)
    return grids


def main():
    res = []
    def rec(id_, desc, ok, detail):
        res.append({"id": id_, "desc": desc, "pass": bool(ok), "detail": detail})

    # ---------- AC-16 ----------
    p_off = analyze_pptx(PPTX_OFFICIAL)
    checks = {}
    checks["slideCount"] = p_off["slides"]
    ok16_1 = True
    ok16_2 = len(p_off["slidesNativeLT3"]) == 0 and p_off["tablesPages"] >= 8 and len(p_off["fullScreenPicSlides"]) == 0
    ok16_3 = len(p_off["badTokens"]) == 0 and p_off["fontMissingRuns"] == 0
    ok16_4 = p_off["aspectBadCount"] == 0
    rec("AC-16a1", "预生成官方 PPTX：16:9、page count=%d、每页原生文本/形状 ≥3、原生表格页 ≥8、无整页大图" % p_off["slides"],
        ok16_2 and abs(p_off["slideW_in"] - 13.333) < 0.02 and abs(p_off["slideH_in"] - 7.5) < 0.02,
        {"slides": p_off["slides"], "slideW_in": p_off["slideW_in"], "slideH_in": p_off["slideH_in"], "tablesPages": p_off["tablesPages"],
         "tablesTotal": p_off["tablesTotal"], "slidesNativeLT3": p_off["slidesNativeLT3"], "fullScreenPicSlides": p_off["fullScreenPicSlides"],
         "minNative": min(x["nativeTotal"] for x in p_off["perSlide"]) if p_off["perSlide"] else None,
         "firstSlide": p_off["perSlide"][0] if p_off["perSlide"] else None})
    rec("AC-16a2", "预生成官方 PPTX：无 undefined/[object Object]/NaN/占位符；全部文本 run 指定了中文字体", ok16_3,
        {"badTokens": p_off["badTokens"], "fontMissingRuns": p_off["fontMissingRuns"], "totalRuns": p_off["totalRuns"]})
    rec("AC-16a3", "预生成官方 PPTX：嵌入图片宽高比与裁剪源一致（无拉伸变形）", ok16_4,
        {"aspectBadCount": p_off["aspectBadCount"], "aspectBad": p_off["aspectBad"]})

    # browser export
    if os.path.exists(PPTX_BROWSER):
        p_br = analyze_pptx(PPTX_BROWSER)
        ok_br = (len(p_br["slidesNativeLT3"]) == 0 and p_br["tablesPages"] >= 8 and len(p_br["fullScreenPicSlides"]) == 0
                 and len(p_br["badTokens"]) == 0 and p_br["aspectBadCount"] == 0)
        rec("AC-16b", "浏览器 window.__PF_TEST__.buildPptxBase64() 真实导出 PPTX 读回：页数=%d、每页原生≥3、表格页 %d≥8、无整页大图、无占位/NaN、无图片变形" % (p_br["slides"], p_br["tablesPages"]),
            ok_br, {"slides": p_br["slides"], "tablesPages": p_br["tablesPages"], "tablesTotal": p_br["tablesTotal"],
                    "slidesNativeLT3": p_br["slidesNativeLT3"], "fullScreenPicSlides": p_br["fullScreenPicSlides"],
                    "badTokens": p_br["badTokens"], "aspectBadCount": p_br["aspectBadCount"], "aspectBad": p_br["aspectBad"],
                    "minNative": min(x["nativeTotal"] for x in p_br["perSlide"]), "fontMissingRuns": p_br["fontMissingRuns"],
                    "sizeKB": p_br["sizeKB"]})
        # ratio: browser export page count should equal finite (33-38) and ideally close to official export
        rec("AC-16c", "浏览器导出与预生成官方 PPTX 页数一致（浏览器=%d vs 预生成=%d）" % (p_br["slides"], p_off["slides"]),
            p_br["slides"] == p_off["slides"], {"browser": p_br["slides"], "prebuilt": p_off["slides"]})
    else:
        rec("AC-16b", "浏览器导出 PPTX 缺失", False, {"path": PPTX_BROWSER, "exists": False})

    # second brief pptx
    p_sec = analyze_pptx(PPTX_SECOND)
    rec("AC-16d", "第二 Brief 预生成 PPTX：页数=%d、每页原生≥3、表格页 %d、无整页大图、无占位、无变形" % (p_sec["slides"], p_sec["tablesPages"]),
        len(p_sec["slidesNativeLT3"]) == 0 and len(p_sec["fullScreenPicSlides"]) == 0 and len(p_sec["badTokens"]) == 0 and p_sec["aspectBadCount"] == 0,
        {"slides": p_sec["slides"], "tablesPages": p_sec["tablesPages"], "slidesNativeLT3": p_sec["slidesNativeLT3"],
         "fullScreenPicSlides": p_sec["fullScreenPicSlides"], "badTokens": p_sec["badTokens"], "aspectBadCount": p_sec["aspectBadCount"], "aspectBad": p_sec["aspectBad"]})

    # ---------- AC-17 ----------
    pdf_ok = os.path.exists(PDF_OFFICIAL)
    pdf_sec_ok = os.path.exists(PDF_SECOND)
    g_off = pdf_geom(PDF_OFFICIAL) if pdf_ok else {"pages": -1}
    g_sec = pdf_geom(PDF_SECOND) if pdf_sec_ok else {"pages": -1}
    rec("AC-17a", "exports 两份 PDF 存在，页数与各自 PPTX 一致（官方 %s=%s，第二 %s=%s）" % (g_off.get("pages"), p_off["slides"], g_sec.get("pages"), p_sec["slides"]),
        pdf_ok and pdf_sec_ok and g_off.get("pages") == p_off["slides"] and g_sec.get("pages") == p_sec["slides"],
        {"pdfOfficial": {"pages": g_off.get("pages"), "size": [round(g_off.get("pageSize", [0, 0])[0], 1), round(g_off.get("pageSize", [0, 0])[1], 1)], "totalTextChars": g_off.get("totalTextChars"), "minTextPage": g_off.get("minTextPage")},
         "pdfSecond": {"pages": g_sec.get("pages"), "totalTextChars": g_sec.get("totalTextChars"), "minTextPage": g_sec.get("minTextPage")},
         "pptxOfficial": p_off["slides"], "pptxSecond": p_sec["slides"]})
    rec("AC-17b", "PDF 文本 span bbox 无越界、无真实文本重叠、无空白页（官方 %d 页；span 级重叠阈值 30%%）" % g_off.get("pages", 0),
        g_off.get("pages", 0) > 0 and len(g_off.get("outOfBounds", [])) == 0 and len(g_off.get("emptyPages", [])) == 0
        and len(g_off.get("overlaps", [])) == 0,
        {"outOfBounds": g_off.get("outOfBounds", [])[:15], "outOfBoundsCount": len(g_off.get("outOfBounds", [])),
         "overlaps": g_off.get("overlaps", [])[:15], "overlapCount": len(g_off.get("overlaps", [])),
         "ellipsisCount": len(g_off.get("ellipsis", [])), "ellipsis": g_off.get("ellipsis", [])[:20],
         "emptyPages": g_off.get("emptyPages"), "pageTextLenMin": g_off.get("minTextPage"), "pageTextLenMax": max(g_off.get("page_text_len", [0]) or [0])})

    # HTML links check (AC-17: page links visible & files exist)
    idx = open(os.path.join(P, "04-数据与原型", "pitch-forge", "index.html"), encoding="utf-8").read()
    links = re.findall(r'<a[^>]*id="(link-download-pdf|link-download-sample-pptx)"[^>]*>', idx)
    hrefs = dict(re.findall(r'<a[^>]*id="(link-download-pdf|link-download-sample-pptx)"[^>]*href="([^"]+)"', idx))
    href_files = {k: os.path.join(P, "04-数据与原型", "pitch-forge", v) for k, v in hrefs.items()}
    rec("AC-17c", "index.html 含 #link-download-pdf 与 #link-download-sample-pptx 且 href 指向真实存在的文件",
        len(links) == 2 and len(href_files) == 2 and all(os.path.exists(v) for v in href_files.values()),
        {"links": links, "hrefs": hrefs, "exists": {k: os.path.exists(v) for k, v in href_files.items()}})

    # render official PDF to PNGs
    pngs = render_pdf(PDF_OFFICIAL, "official", None, 1280)
    grids = make_grids(pngs, "grid_official", 3, 3, 520)
    # key pages by index: 1 cover,2 toc,5 kv,7 structure compare? pick using slide titles from pptx
    titles = [p["title"] for p in p_off["perSlide"]]
    def find_idx(kw):
        for i, t in enumerate(titles, 1):
            if any(k in t for k in kw):
                return i
        return None
    # Key pages (explicit contract points): cover, toc, KV, direction table, city/venue table, market, zone matrix, rundown, sponsor, budget, risk/delivery
    key_idx = [1, 2, 5, 6, 10, 15, 17, 22, 32, 35, 36]
    key_pngs = [f for f in pngs if int(re.search(r"_p(\d+)\.png$", f).group(1)) in key_idx]
    key_full = render_pdf(PDF_OFFICIAL, "key", key_idx, 1600)

    res.append({"id": "AC-17d", "desc": "渲染输出：官方 PDF 全页 PNG %d 张、九宫格总览 %d 张、关键页原尺寸 %d 张" % (len(pngs), len(grids), len(key_full)),
                "pass": len(pngs) == g_off.get("pages", 0) and len(grids) >= 4 and len(key_full) >= 9,
                "detail": {"grids": grids, "keyPages": [{"n": int(re.search(r"_p(\d+)\.png$", f).group(1)), "title": titles[int(re.search(r"_p(\d+)\.png$", f).group(1)) - 1], "file": f} for f in key_full]}})

    out = {"generatedAt": "2026-12-30", "passed": sum(1 for r in res if r["pass"]), "total": len(res), "results": res}
    json.dump(out, open(os.path.join(QA_DIR, "qa_part2_result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    for r in res:
        print(("PASS" if r["pass"] else "FAIL"), r["id"], "-", r["desc"][:90])
        if not r["pass"]:
            print("   ", json.dumps(r["detail"], ensure_ascii=False)[:1200])
    print("grids:", grids)
    print("keyPages:", [(os.path.basename(k), titles[int(re.search(r'_p(\d+)\.png$', k).group(1)) - 1]) for k in key_full])
    print(f"== PART2: {out['passed']}/{out['total']} ==")

if __name__ == "__main__":
    main()
