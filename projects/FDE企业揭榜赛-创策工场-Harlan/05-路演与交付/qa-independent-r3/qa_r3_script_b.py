# -*- coding: utf-8 -*-
"""QA-R3 独立复验 · Python 交付物检查（独立编写）"""
import os, sys, json, glob, io, hashlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROOT = HERE.parent.parent
PITCH = PROOT / '04-数据与原型' / 'pitch-forge'
EXPORTS = PITCH / 'exports'
SHOTS = PROOT / '03-原始截图与录屏'

import fitz
from pptx import Presentation
from pptx.util import Emu
from PIL import Image, ImageChops

out = {'checks': {}, 'facts': {}}
fails = []

def ck(cid, ok, detail=None):
    out['checks'][cid] = {'ok': bool(ok), 'detail': detail}
    if not ok:
        fails.append(cid)
    print(('PASS ' if ok else 'FAIL ') + cid + (' :: ' + json.dumps(detail, ensure_ascii=False) if detail is not None else ''))

# ---------- 1. PDFs ----------
pdfs = sorted(EXPORTS.glob('*.pdf'))
out['facts']['pdfs'] = [p.name for p in pdfs]
ck('pdf.count2', len(pdfs) == 2, [p.name for p in pdfs])
for pdf in pdfs:
    doc = fitz.open(str(pdf))
    n = doc.page_count
    ell = 0
    oob = 0
    blank = 0
    min_chars = 10**9
    for pi in range(n):
        page = doc[pi]
        txt = page.get_text()
        ell += txt.count('…')
        min_chars = min(min_chars, len(txt.strip()))
        if not txt.strip():
            blank += 1
        r = page.rect
        for b in page.get_text('dict')['blocks']:
            if b.get('type') != 0:
                continue
            for ln in b.get('lines', []):
                for sp in ln.get('spans', []):
                    x0, y0, x1, y1 = sp['bbox']
                    if x0 < -1 or y0 < -1 or x1 > r.width + 1 or y1 > r.height + 1:
                        oob += 1
    ck('pdf.pages36.' + pdf.stem, n == 36, n)
    ck('pdf.no_ellipsis.' + pdf.stem, ell == 0, ell)
    ck('pdf.no_span_oob.' + pdf.stem, oob == 0, oob)
    ck('pdf.no_blank.' + pdf.stem, blank == 0, {'blank': blank, 'minChars': min_chars})
    out['facts']['pdf_' + pdf.stem] = {'pages': n, 'ellipsis': ell, 'oob': oob, 'minChars': min_chars}
    # P22/P23 time completeness
    p22 = doc[21].get_text()
    p23 = doc[22].get_text()
    ck('pdf.p22_has_time.' + pdf.stem, ('19:00' in p22) if '星河' in pdf.stem else ('14:00' in p22), None)
    ck('pdf.p22_no_bad_dash.' + pdf.stem, '19:00–…' not in p22 and '14:00–…' not in p22, None)
    ck('pdf.p23_has_end.' + pdf.stem, ('21:48' in p23 and '21:56' in p23) if '星河' in pdf.stem else ('16:07' in p23 and '16:18' in p23), None)
    doc.close()

# ---------- 2. PPTX ----------
pptxs = sorted(EXPORTS.glob('*.pptx'))
out['facts']['pptxs'] = [p.name for p in pptxs]
ck('pptx.count2', len(pptxs) == 2, [p.name for p in pptxs])
for pp in pptxs:
    prs = Presentation(str(pp))
    n = len(prs.slides)
    W, H = prs.slide_width, prs.slide_height
    ck('pptx.pages36.' + pp.stem, n == 36, n)
    ck('pptx.dims.' + pp.stem, (round(W / 914400, 3), round(H / 914400, 3)) == (13.333, 7.5), (W / 914400, H / 914400))
    table_pages = 0
    full_img_pages = []
    max_img_ratio = 0.0
    no_native = []
    for si, sl in enumerate(prs.slides):
        has_tbl = False
        native_shape = 0
        img_area = 0.0
        for sh in sl.shapes:
            if getattr(sh, 'has_table', False):
                has_tbl = True
                native_shape += 1
            elif sh.shape_type == 13 or sh.__class__.__name__ == 'Picture':
                try:
                    img_area += (sh.width or 0) * (sh.height or 0)
                except Exception:
                    pass
            else:
                native_shape += 1
        if has_tbl:
            table_pages += 1
        ratio = img_area / float(W * H) if W and H else 0
        max_img_ratio = max(max_img_ratio, ratio)
        if ratio > 0.9 and native_shape < 3:
            full_img_pages.append(si + 1)
        if native_shape < 3:
            no_native.append(si + 1)
    ck('pptx.table_pages>=8.' + pp.stem, table_pages >= 8, table_pages)
    ck('pptx.no_full_image_page.' + pp.stem, len(full_img_pages) == 0, {'fullImg': full_img_pages, 'maxImgRatio': round(max_img_ratio, 3), 'lowNative': no_native})
    # notes of page 21 and 34 (1-based)
    notes21 = '\n'.join(sh.text_frame.text for sh in prs.slides[20].shapes if sh.has_text_frame and sh.name.startswith('Notes')) if False else None
    out['facts']['pptx_' + pp.stem] = {'pages': n, 'tablePages': table_pages, 'maxImgRatio': round(max_img_ratio, 3)}
    # placeholder garbage
    garbage = 0
    for sl in prs.slides:
        for sh in sl.shapes:
            if sh.has_text_frame:
                t = sh.text_frame.text
                for w in ['undefined', 'NaN', '[object Object]', '…', '...']:
                    garbage += t.count(w)
            if getattr(sh, 'has_table', False):
                for row in sh.table.rows:
                    for c in row.cells:
                        t = c.text
                        for w in ['undefined', 'NaN', '[object Object]', '…', '...']:
                            garbage += t.count(w)
    ck('pptx.no_garbage.' + pp.stem, garbage == 0, garbage)

# ---------- 3. pre-generated JSON ----------
for jname in ['创策工场-星河盛典项目交接-v1.0.json', '创策工场-新车发布嘉年华项目交接.json']:
    jp = EXPORTS / jname
    if not jp.exists():
        ck('json.exists.' + jname, False, 'missing')
        continue
    d = json.loads(jp.read_text(encoding='utf-8'))
    has_prop = 'proposal' in d and isinstance(d.get('proposal'), dict)
    mods = len(d.get('proposal', {}).get('modules', [])) if has_prop else -1
    top = list(d.keys())
    ck('json.has_proposal.' + jname, has_prop, {'topKeys': top})
    ck('json.modules9.' + jname, mods == 9, mods)
    ck('json.slides36.' + jname, len(d.get('slides', [])) == 36, len(d.get('slides', [])))
    # proposal notes check: brief
    out['facts']['json_' + jname] = {'topKeys': len(top), 'modules': mods, 'slides': len(d.get('slides', []))}

# ---------- 4. visual assets ----------
vis_dir = PITCH / 'assets' / 'visuals'
pngs = sorted([p for p in vis_dir.glob('*.png')])
ck('visuals.count10', len(pngs) == 10, [p.name for p in pngs])
sizes = {}
strips = []
for p in pngs:
    im = Image.open(p)
    sizes[p.name] = im.size
    strips.append(im.crop((760, 860, 1010, 890)).convert('RGB'))
ck('visuals.all_1600x900', all(v == (1600, 900) for v in sizes.values()), sizes)
base = strips[0]
diffs = [ImageChops.difference(base, s).getbbox() for s in strips[1:]]
ck('visuals.watermark_strip_identical', all(d is None for d in diffs), [str(d) for d in diffs])
# build a contact sheet of the 10 bottom-center strips, stacked vertically with labels
sheet = Image.new('RGB', (250 * 2, 50 * 5), (20, 20, 30))
for i, s in enumerate(strips):
    sheet.paste(s, ((i // 5) * 250, (i % 5) * 50))
sheet = sheet.resize((1000, 500))
sheet.save(SHOTS / 'qa-r3-visuals-watermark-strips.png')

# ---------- 5. render PDF pages 22,23,34 ----------
off_pdf = EXPORTS / '创策工场-星河盛典提案-v1.0.pdf'
sec_pdf = EXPORTS / '创策工场-新车发布嘉年华提案-复跑样例.pdf'
doc = fitz.open(str(off_pdf))
render_names = []
for pno in (22, 23, 34):
    page = doc[pno - 1]
    pix = page.get_pixmap(matrix=fitz.Matrix(2, 2))
    fn = SHOTS / ('qa-r3-pdf-official-p%d.png' % pno)
    pix.save(str(fn))
    render_names.append(str(fn))
# page 34 notes not shown in PDF -> just render
doc.close()
doc2 = fitz.open(str(sec_pdf))
for pno in (22, 23):
    pix = doc2[pno - 1].get_pixmap(matrix=fitz.Matrix(2, 2))
    pix.save(str(SHOTS / ('qa-r3-pdf-second-p%d.png' % pno)))
doc2.close()
# contact sheet 2 (official p22+p23 stacked)
ims = [Image.open(SHOTS / 'qa-r3-pdf-official-p22.png'), Image.open(SHOTS / 'qa-r3-pdf-official-p23.png')]
w = 1400
scaled = [im.resize((w, int(im.height * w / im.width))) for im in ims]
sheet2 = Image.new('RGB', (w, sum(s.height for s in scaled) + 8), (255, 255, 255))
y = 0
for s in scaled:
    sheet2.paste(s, (0, y)); y += s.height + 4
sheet2.save(HERE / 'qa-r3-rundown-p22-p23-sheet.png')
out['facts']['rendered'] = [os.path.basename(x) for x in render_names]

# ---------- 6. index.html static "共 36 页" ----------
html = (PITCH / 'index.html').read_text(encoding='utf-8')
has36 = '共 36 页' in html
ck('index.static_36', has36, has36)
# also count occurrences of ppt-meta-count
import re
m = re.search(r'ppt-meta-count[^>]*>\s*([^<]+)<', html)
out['facts']['ppt_meta_count_static'] = m.group(1) if m else None

# ---------- 7. exports md? skip. official docx hash ----------
docx = PROOT / '04-数据与原型' / '官方输入材料' / '测试场景-互联网平台博主粉丝年度大会盛典策划案需求.docx'
h = hashlib.sha256(docx.read_bytes()).hexdigest()
out['facts']['official_docx_sha256'] = h
ck('docx.sha256', h == '05bc0db777e1d2415bb09e359df8849df8d522ae23fcb88945da03606c3ba6bf', h)

# ---------- 8. screenshots count ----------
shots = sorted(SHOTS.glob('*.png'))
out['facts']['shots_total'] = len(shots)
out['facts']['shots_r3'] = len([p for p in shots if p.name.startswith('qa-r3-')])
ck('shots.r3_ge3', out['facts']['shots_r3'] >= 3, out['facts']['shots_r3'])

out['fails'] = fails
out['total'] = len(out['checks'])
out['passed'] = sum(1 for v in out['checks'].values() if v['ok'])
(HERE / 'script-b-results.json').write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding='utf-8')
print('\n==== SCRIPT B: %d/%d pass, fails=%s ====' % (out['passed'], out['total'], fails))
