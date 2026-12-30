# -*- coding: utf-8 -*-
"""qa_part4_compliance.py — 独立 QA 合规与保密检查（AC-23、AC-24）"""
import os, re, json, hashlib, subprocess

QA_DIR = os.path.dirname(os.path.abspath(__file__))
P = os.path.abspath(os.path.join(QA_DIR, "..", ".."))
W = os.path.abspath(os.path.join(P, "..", ".."))
PF = os.path.join(P, "04-数据与原型", "pitch-forge")
SHOT_DIR = os.path.join(P, "03-原始截图与录屏")
MAIN_REPO = r"D:\xiaohuanxiong\opc-2026winter"
OFF_DOCX = os.path.join(P, "04-数据与原型", "官方输入材料", "测试场景-互联网平台博主粉丝年度大会盛典策划案需求.docx")

def run(cmd, cwd=None):
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace", shell=isinstance(cmd, str))
    return {"rc": p.returncode, "out": p.stdout, "err": p.stderr}

def main():
    R = []
    def rec(id, desc, ok, detail):
        R.append({"id": id, "desc": desc, "pass": bool(ok), "detail": detail})

    # AC-23.1 00-命题与任务书.md six chapters + comparison table
    p0 = os.path.join(P, "00-命题与任务书.md")
    t0 = open(p0, encoding="utf-8").read()
    chapters = ["一、业务背景与当前痛点", "二、应用场景及使用对象", "三、预期目标", "四、预期成果形式与测试条件", "五、成果评价标准", "六、公开及保密要求"]
    ch_miss = [c for c in chapters if c not in t0]
    keys = ["斜杠家网络科技（北京）有限公司", "3 至 5 天", "2 小时以内", "文案创作中心", "视觉创意中心", "PPT 创作中心"]
    key_miss = [k for k in keys if k not in t0]
    comp_rows = re.findall(r"^\|\s*[PSGOTDEC]-\d+\s*\|", t0, flags=re.M)
    rec("AC-23.1", "00-命题与任务书.md 完整保留六大章节原文与要求对照表（P/S/G/O/D/E/C 行数）", not ch_miss and not key_miss and len(comp_rows) >= 16,
        {"chaptersMissing": ch_miss, "keyMissing": key_miss, "matrixRowCount": len(comp_rows), "fileSize": len(t0)})

    # AC-23.2 04-官方输入材料说明.md
    p4 = os.path.join(P, "01-需求理解与方案", "04-官方输入材料说明.md")
    t4 = open(p4, encoding="utf-8").read()
    sha_expected = "05bc0db777e1d2415bb09e359df8849df8d522ae23fcb88945da03606c3ba6bf"
    doc_sha = hashlib.sha256(open(OFF_DOCX, "rb").read()).hexdigest() if os.path.exists(OFF_DOCX) else "MISSING"
    doc_size = os.path.getsize(OFF_DOCX) if os.path.exists(OFF_DOCX) else -1
    need4 = [("文件名", "测试场景-互联网平台博主粉丝年度大会盛典策划案需求.docx"), ("SHA256", sha_expected), ("来源URL", "https://datawhaler.feishu.cn/docx/DebTdTSZMonLC1xEdhPcPfFMnJh"), ("不可下载外发", "不可下载外发"), ("忽略位置", "官方输入材料/")]
    m4 = [k for k, v in need4 if v not in t4]
    rec("AC-23.2", "04-官方输入材料说明.md 记录文件名/SHA-256/来源/不可外发备注/忽略位置，且本地原件 SHA 与大小核对一致",
        not m4 and doc_sha == sha_expected and doc_size == 26307,
        {"missing": m4, "actualSha": doc_sha, "shaMatch": doc_sha == sha_expected, "actualSize": doc_size, "sizeExpected": 26307})

    # AC-23.3 screenshots (call before/after part3 — evaluate actual at execution time)
    shots = sorted(f for f in os.listdir(SHOT_DIR) if f.lower().endswith((".png", ".jpg", ".jpeg"))) if os.path.isdir(SHOT_DIR) else []
    shot_files = [os.path.join(SHOT_DIR, f) for f in shots]
    shot_sizes = {f: os.path.getsize(os.path.join(SHOT_DIR, f)) for f in shots}
    qa_shots = [f for f in shots if f.startswith("qa-")]
    views_present = [v for v in ["overview", "copy", "visual", "ppt", "delivery"] if any(v in f for f in qa_shots)]
    rec("AC-23.3", f"03-原始截图与录屏/ 存有 ≥8 张真实截图（含 5 视图、门禁/角色、移动端、第二 Brief；本次执行时 qa-* 截图 {len(qa_shots)} 张）",
        len(shots) >= 8 and len(views_present) == 5 and len(qa_shots) >= 10,
        {"totalShots": len(shots), "qaShots": len(qa_shots), "qaFiles": qa_shots, "viewsCovered": views_present, "sizes": shot_sizes})

    # AC-24.1 git ls-files / status --ignored in worktree and main repo
    git_info = {}
    for label, cwd in [("worktree", W), ("main", MAIN_REPO)]:
        ls_files = run("git ls-files", cwd)["out"]
        ignored = run("git status --ignored --porcelain", cwd)["out"]
        check_ignore = run('git check-ignore -v "' + os.path.relpath(OFF_DOCX, cwd).replace(os.sep, "/") + '"', cwd)["out"].strip()
        tracked_official = [l for l in ls_files.splitlines() if "官方输入材料/" in l or l.lower().endswith((".docx", ".doc"))]
        git_info[label] = {
            "tracked_official": tracked_official,
            "check_ignore": check_ignore,
            "ignored_dir_listed": any("官方输入材料/" in l or l.rstrip("/").endswith("官方输入材料") for l in ignored.splitlines()),
            "ignored_lines_sample": [l for l in ignored.splitlines() if "官方输入材料" in l][:5],
            "ls_files_docx": [l for l in ls_files.splitlines() if l.lower().endswith(".docx")]
        }
    rec("AC-24.1", "官方 docx 未被 git 跟踪（ls-files=0），被 .gitignore 命中（check-ignore 与 status --ignored 命中）",
        all(len(v["tracked_official"]) == 0 and v["check_ignore"] and v["ignored_dir_listed"] for v in git_info.values()),
        git_info)

    # AC-24.2 pitch-forge 内无官方 .docx 原件或企业 LOGO 图片
    pf_docx, pf_images = [], []
    for root, dirs, files in os.walk(PF):
        for f in files:
            fp = os.path.join(root, f)
            if f.lower().endswith((".docx", ".doc")): pf_docx.append(os.path.relpath(fp, PF))
            if f.lower().endswith((".png", ".jpg", ".jpeg", ".svg", ".webp", ".ico")): pf_images.append(os.path.relpath(fp, PF).replace(os.sep, "/"))
    non_visual_imgs = [f for f in pf_images if not (f.startswith("assets/visuals/") or f.startswith("data:image"))]
    logo_named = [f for f in pf_images if "logo" in os.path.basename(f).lower() or "斜杠" in f]
    rec("AC-24.2", "pitch-forge/ 内不存在官方 .docx 原件文件或企业 LOGO 图片",
        len(pf_docx) == 0 and len(logo_named) == 0,
        {"docxFiles": pf_docx, "imageCount": len(pf_images), "nonVisualImageFiles": non_visual_imgs[:30], "logoNamed": logo_named})

    # AC-24.3 API Key / Secret / 手机号 / 参赛者实名检查 in all HTML/JS/MD under P (excluding official input说明 & 任务书 allowed 命题方名称)
    phone_re = re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")
    secret_re = re.compile(r"(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|api[_-]?key\s*[:=]\s*['\"][A-Za-z0-9_\-]{16,}['\"]|access[_-]?token\s*[:=]\s*['\"][A-Za-z0-9_\-]{16,}['\"]|secret\s*[:=]\s*['\"][A-Za-z0-9_\-]{16,}['\"])", re.I)
    # exclude doc placeholders like 'AI 生成' etc; also check personal names Harlan/Scorpio-xu in body of prototype
    hits_phone, hits_secret, hits_names = [], [], []
    scan_files = 0
    for root, dirs, files in os.walk(P):
        dirs[:] = [d for d in dirs if d not in ("node_modules", ".git")]
        for f in files:
            if not f.lower().endswith((".html", ".js", ".css", ".md", ".json", ".py")): continue
            # skip our own QA scripts (they contain regex patterns)
            if os.path.abspath(root) == QA_DIR and f.startswith("qa_"): continue
            if root.startswith(PF) and (f in ("selfcheck.py", "ppt-builder.test.js", "engine.test.js", "build_offline_exports.js")): continue
            fp = os.path.join(root, f)
            rel = os.path.relpath(fp, P).replace(os.sep, "/")
            try:
                txt = open(fp, encoding="utf-8", errors="replace").read()
            except Exception:
                continue
            scan_files += 1
            for m in phone_re.finditer(txt):
                s = m.group(0)
                # filter sequential / test-looking numbers
                if len(set(s[1:])) <= 2: continue
                hits_phone.append({"file": rel, "match": s[:3] + "****" + s[-4:]})
            for m in secret_re.finditer(txt):
                raw = m.group(0)
                if any(w in raw.lower() for w in ["example", "your_", "xxx", "placeholder", "process.env"]): continue
                hits_secret.append({"file": rel, "match": raw[:8] + "...(len=" + str(len(raw)) + ")"})
            if rel.startswith("04-数据与原型/pitch-forge/"):
                for nm in ["Harlan", "Scorpio-xu"]:
                    if nm in txt:
                        for line in txt.splitlines():
                            if nm in line:
                                hits_names.append({"file": rel, "line": line.strip()[:160]})
                                break
    rec("AC-24.3", "项目 HTML/JS/MD 等不含 API Key / Secret / 手机号，原型源码正文不出现参赛者姓名（匿名）",
        len(hits_phone) == 0 and len(hits_secret) == 0 and len(hits_names) == 0,
        {"filesScanned": scan_files, "phoneHits": hits_phone[:10], "secretHits": hits_secret[:10], "nameHitsInPrototype": hits_names[:10]})

    # AC-24.4 also check exports text/pptx filenames not leaking names in deliverables md
    exp_md_names = []
    exp_dir = os.path.join(PF, "exports")
    for f in os.listdir(exp_dir):
        if f.endswith(".md"):
            t = open(os.path.join(exp_dir, f), encoding="utf-8").read()
            for nm in ["Harlan", "Scorpio-xu"]:
                if nm in t: exp_md_names.append({"file": f, "name": nm})
    rec("AC-24.4", "导出文案全文 Markdown 中无参赛者姓名（匿名评审）", len(exp_md_names) == 0, {"nameHits": exp_md_names})

    out = {"results": R, "passed": sum(1 for r in R if r["pass"]), "total": len(R)}
    with open(os.path.join(QA_DIR, "qa_part4_result.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    for r in R:
        print(("PASS" if r["pass"] else "FAIL"), r["id"], "-", r["desc"][:65])
        if not r["pass"]:
            print("  detail:", json.dumps(r["detail"], ensure_ascii=False)[:1000])
    print(f"== PART4: {out['passed']}/{out['total']} ==")

if __name__ == "__main__":
    main()
