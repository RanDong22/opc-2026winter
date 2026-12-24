#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""提交包自检脚本（长三角 OPC 人工智能应用创新技能大赛）。

用法：
    python scripts/check_submission.py "submissions/OPC技能挑战赛-门店巡检助手-张三" --stage 初赛
    python scripts/check_submission.py "submissions/FDE企业揭榜赛-展位互动地图-张三" --stage 复赛

检查内容：必交文件与目录、占位符是否清理、Demo/链接、PDF、视频时长（MP4/MOV）、
总大小（默认 256 MB）、命名中的禁用词、疑似敏感文件。
脚本无法核验内容真实性、匿名性与链接可访问性，这些仍需人工确认。
"""

from __future__ import annotations

import argparse
import re
import struct
import sys
from pathlib import Path

TEXT_EXTS = {".md", ".txt", ".json", ".csv", ".html", ".htm", ".xml", ".yaml", ".yml"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"}
VIDEO_EXTS = {".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv"}
CHAT_EXPORT_EXTS = {".pdf", ".docx", ".doc", ".txt", ".md", ".html", ".htm", ".json", ".xlsx", ".csv", ".zip"}
PLACEHOLDER_RE = re.compile(r"【待填写[^】]*】|TODO|待补充")
BANNED_WORDS = ("最终版", "最终稿", "新建", "副本", "未命名")
SENSITIVE_WORDS = ("密码", "身份证", "客户名单", "secret", "password", "credential")
LOCAL_URL_RE = re.compile(r"(localhost|127\.0\.0\.1|0\.0\.0\.0|file://)", re.I)


class Report:
    def __init__(self) -> None:
        self.passed = 0
        self.warnings = 0
        self.failures = 0

    def ok(self, msg: str) -> None:
        self.passed += 1
        print(f"[通过] {msg}")

    def warn(self, msg: str) -> None:
        self.warnings += 1
        print(f"[警告] {msg}")

    def fail(self, msg: str) -> None:
        self.failures += 1
        print(f"[失败] {msg}")

    def info(self, msg: str) -> None:
        print(f"[信息] {msg}")


def detect_track(root: Path) -> str | None:
    name = root.name.lower()
    if name.startswith("opc"):
        return "opc"
    if name.startswith("fde"):
        return "fde"
    readme = root / "README.md"
    if readme.is_file():
        try:
            text = readme.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            text = ""
        if "FDE 企业揭榜赛" in text and "OPC 技能挑战赛" not in text:
            return "fde"
        if "OPC 技能挑战赛" in text:
            return "opc"
    return None


def files_in(folder: Path) -> list[Path]:
    if not folder.is_dir():
        return []
    return sorted(
        p for p in folder.rglob("*") if p.is_file() and p.name != ".gitkeep" and ".git" not in p.parts
    )


def human_size(num: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if abs(num) < 1024 or unit == "GB":
            return f"{num:.1f} {unit}" if unit != "B" else f"{int(num)} B"
        num /= 1024.0
    return f"{num:.1f} GB"


def _iter_atoms(f, start: int, end: int):
    pos = start
    while pos + 8 <= end:
        f.seek(pos)
        header = f.read(8)
        if len(header) < 8:
            break
        size, atom_type = struct.unpack(">I4s", header)
        header_len = 8
        if size == 1:
            ext = f.read(8)
            if len(ext) < 8:
                break
            size = struct.unpack(">Q", ext)[0]
            header_len = 16
        elif size == 0:
            size = end - pos
        if size < header_len or pos + size > end:
            break
        yield atom_type, pos + header_len, pos + size
        pos += size


def media_duration_seconds(path: Path) -> float | None:
    """读取 MP4/MOV 的 mvhd 时长；无法解析时返回 None。"""
    try:
        total = path.stat().st_size
        with path.open("rb") as f:
            for atom_type, body, end in _iter_atoms(f, 0, total):
                if atom_type != b"moov":
                    continue
                for child_type, child_body, child_end in _iter_atoms(f, body, end):
                    if child_type != b"mvhd":
                        continue
                    f.seek(child_body)
                    data = f.read(min(child_end - child_body, 32))
                    if len(data) < 20:
                        return None
                    version = data[0]
                    if version == 1:
                        if len(data) < 32:
                            return None
                        timescale = struct.unpack(">I", data[20:24])[0]
                        duration = struct.unpack(">Q", data[24:32])[0]
                    else:
                        timescale = struct.unpack(">I", data[12:16])[0]
                        duration = struct.unpack(">I", data[16:20])[0]
                    return duration / timescale if timescale else None
    except OSError:
        return None
    return None


def body_cjk_count(text: str) -> int:
    """粗略统计正文汉字数：排除标题、引用、表格、分隔线与代码块。"""
    in_code = False
    chars: list[str] = []
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("```"):
            in_code = not in_code
            continue
        if in_code or not stripped:
            continue
        if stripped.startswith(("#", ">", "|", "---")):
            continue
        cleaned = PLACEHOLDER_RE.sub("", stripped)
        chars.extend(re.findall(r"[\u4e00-\u9fff]", cleaned))
    return len(chars)


def scan_placeholders(path: Path) -> int:
    try:
        text = path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return 0
    return len(PLACEHOLDER_RE.findall(text))


def main() -> int:
    parser = argparse.ArgumentParser(description="提交包自检脚本")
    parser.add_argument("pack", help="提交包目录，例如 submissions/OPC技能挑战赛-门店巡检助手-张三")
    parser.add_argument("--stage", choices=["初赛", "复赛", "决赛"], default="初赛")
    parser.add_argument("--max-mb", type=float, default=256.0, help="单件作品总大小上限（MB），默认 256")
    args = parser.parse_args()

    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    root = Path(args.pack)
    report = Report()
    print(f"提交包：{root.resolve()}")
    print(f"阶段：{args.stage} | 体积上限：{args.max_mb:g} MB")
    print("-" * 60)

    if not root.is_dir():
        report.fail(f"目录不存在：{root}")
        return 1

    track = detect_track(root)
    if track is None:
        report.fail("无法识别赛道：请把目录命名为 OPC技能挑战赛-<作品名称>-<负责人姓名> 或 FDE企业揭榜赛-<作品名称>-<负责人姓名>（或在 README 中写明赛道）")
        return 1
    track_label = "OPC 技能挑战赛" if track == "opc" else "FDE 企业揭榜赛"
    report.info(f"识别为：{track_label}")
    if track == "opc" and not re.match(r"^OPC技能挑战赛-.+-.+$", root.name, re.I):
        report.warn("OPC 包目录建议按官方格式命名为 OPC技能挑战赛-<作品名称>-<负责人姓名>")
    if track == "fde" and not re.match(r"^FDE企业揭榜赛-.+-.+$", root.name, re.I):
        report.warn("FDE 包目录建议按官方格式命名为 FDE企业揭榜赛-<作品名称>-<负责人姓名>")

    all_files = files_in(root)
    if not all_files:
        report.fail("提交包是空的")
        return 1

    # 1. 体积
    total_bytes = sum(p.stat().st_size for p in all_files)
    total_mb = total_bytes / (1024 * 1024)
    if total_mb > args.max_mb:
        report.fail(f"总大小 {total_mb:.1f} MB，超过上限 {args.max_mb:g} MB")
    else:
        report.ok(f"总大小 {total_mb:.1f} MB（上限 {args.max_mb:g} MB）")
    big_files = [p for p in all_files if p.stat().st_size > 50 * 1024 * 1024]
    for p in big_files:
        report.warn(f"大文件 {human_size(p.stat().st_size)}：{p.relative_to(root)}（推送远程仓库前请确认平台限制）")

    # 2. 敏感文件与命名
    for p in all_files:
        lower = p.name.lower()
        if lower == ".env" or lower.endswith((".key", ".pem")):
            report.fail(f"疑似密钥文件不应出现在提交包：{p.relative_to(root)}")
        elif any(word in p.name for word in SENSITIVE_WORDS):
            report.warn(f"文件名含敏感词，请确认已脱敏：{p.relative_to(root)}")
        if any(word in p.name for word in BANNED_WORDS):
            report.warn(f"文件名含不规范用词「{p.name}」，建议改为有语义的名称")

    # 3. 占位符
    required_doc = root / ("00-项目简介.md" if track == "opc" else "00-方案概况.md")
    if required_doc.is_file():
        count = scan_placeholders(required_doc)
        if count:
            report.fail(f"{required_doc.name} 仍有 {count} 处占位符（【待填写】/TODO/待补充）")
        else:
            report.ok(f"{required_doc.name} 已无占位符")
    submission_dirs = [root / d for d in ("02-演示文档", "03-路演材料", "04-最终交付包", "04-聊天记录与证据")]
    for folder in submission_dirs:
        for p in files_in(folder):
            if p.suffix.lower() in TEXT_EXTS:
                count = scan_placeholders(p)
                if count:
                    report.fail(f"{p.relative_to(root)} 仍有 {count} 处占位符")
                else:
                    report.ok(f"{p.relative_to(root)} 无占位符")

    # 4. 链接文件
    link_files = list(root.rglob("作品链接.txt"))
    valid_links = []
    for lf in link_files:
        text = lf.read_text(encoding="utf-8", errors="ignore").strip()
        if not text or PLACEHOLDER_RE.search(text) or "【" in text:
            report.fail(f"{lf.relative_to(root)} 内容为空或仍是占位符")
        elif LOCAL_URL_RE.search(text):
            report.fail(f"{lf.relative_to(root)} 是本地地址，评委无法访问")
        elif not re.search(r"https?://", text):
            report.warn(f"{lf.relative_to(root)} 未发现 http(s) 链接，请确认是可公开访问的作品地址")
        else:
            report.ok(f"{lf.relative_to(root)} 已填写链接（请确认评审期无需登录即可访问）")
            valid_links.append(lf)

    # 5. 赛道必交项
    if track == "opc":
        if required_doc.is_file():
            report.ok("已找到初赛必交：项目简介")
            cjk = body_cjk_count(required_doc.read_text(encoding="utf-8", errors="ignore"))
            report.info(f"项目简介正文汉字数约 {cjk} 字（建议 450–600 字，不含标题/表格/代码块）")
            if cjk < 400:
                report.warn("项目简介偏短，请补充痛点、方案、成效的具体内容")
            elif cjk > 800:
                report.warn("项目简介偏长，官方要求 500 字左右，建议压缩")
        else:
            report.fail("缺少初赛必交文件：00-项目简介.md（可从 templates/OPC-项目简介.md 复制）")

        demo_dir = root / "01-Demo与截图"
        demo_files = files_in(demo_dir)
        if not demo_files:
            report.fail("缺少初赛必交内容：01-Demo与截图/ 为空（需放可体验 Demo、作品链接.txt 或关键截图）")
        else:
            non_images = [p for p in demo_files if p.suffix.lower() not in IMAGE_EXTS]
            if non_images or valid_links:
                report.ok(f"01-Demo与截图：{len(demo_files)} 个文件，含 Demo 文件或作品链接")
            else:
                report.fail("01-Demo与截图 仅有图片，未找到可体验 Demo 文件或 作品链接.txt（初赛要求可体验 Demo 或作品链接）")

        docs_dir = root / "02-演示文档"
        docs_files = files_in(docs_dir)
        has_pdf = any(p.suffix.lower() == ".pdf" for p in docs_files)
        if args.stage in ("复赛", "决赛"):
            if not docs_files:
                report.fail(f"{args.stage}必交：02-演示文档/ 为空（需提交演示 PPT 或产品说明文档）")
            elif not has_pdf:
                report.fail("02-演示文档/ 未找到 PDF，请把演示材料导出为 PDF 提交")
            else:
                report.ok("02-演示文档/ 已包含 PDF")
        elif docs_files and not has_pdf:
            report.warn("02-演示文档/ 有文件但无 PDF，复赛/决赛提交前请导出 PDF")

        video_dir = root / "03-演示视频"
        videos = [p for p in files_in(video_dir) if p.suffix.lower() in VIDEO_EXTS]
        if args.stage == "决赛" and not videos:
            report.fail("决赛必交：03-演示视频/ 未找到视频文件（≤3 分钟）")
        for video in videos:
            if video.suffix.lower() in (".mp4", ".mov", ".m4v"):
                duration = media_duration_seconds(video)
                if duration is None:
                    report.warn(f"无法自动读取时长，请人工确认 {video.name} ≤ 3 分钟")
                elif duration > 180.5:
                    report.fail(f"视频 {video.name} 时长 {duration:.0f} 秒，超过 3 分钟")
                else:
                    report.ok(f"视频 {video.name} 时长 {duration:.0f} 秒（≤3 分钟）")
            else:
                report.warn(f"请人工确认 {video.name} 时长 ≤3 分钟")

        evidence_dir = root / "04-聊天记录与证据"
        if not files_in(evidence_dir):
            report.warn("04-聊天记录与证据/ 为空：建议保留小浣熊对话记录导出与前后对比数据，便于真实性核验")

    else:  # FDE
        if required_doc.is_file():
            report.ok("已找到初赛必交：方案概况")
        else:
            report.fail("缺少初赛必交文件：00-方案概况.md（可从 templates/FDE-方案概况.md 复制）")

        chat_dir = root / "01-聊天记录与导出"
        chat_files = files_in(chat_dir)
        if not chat_files:
            report.fail("缺少初赛必交内容：01-聊天记录与导出/ 为空（需放小浣熊桌面端导出的对话记录）")
        else:
            exports = [p for p in chat_files if p.suffix.lower() in CHAT_EXPORT_EXTS]
            if exports:
                report.ok(f"01-聊天记录与导出：{len(chat_files)} 个文件，含对话记录导出文件")
            else:
                report.warn("01-聊天记录与导出/ 仅有图片，建议附桌面端一键导出的对话记录文件")
            for p in chat_files:
                if p.suffix.lower() in TEXT_EXTS:
                    count = scan_placeholders(p)
                    if count:
                        report.fail(f"{p.relative_to(root)} 仍有 {count} 处占位符")

        proto_dir = root / "02-功能原型"
        road_dir = root / "03-路演材料"
        final_dir = root / "04-最终交付包"
        if args.stage in ("复赛", "决赛"):
            if not files_in(proto_dir):
                report.fail(f"{args.stage}必交：02-功能原型/ 为空")
            else:
                report.ok("02-功能原型/ 已包含材料")
            if not files_in(road_dir):
                report.fail(f"{args.stage}必交：03-路演材料/ 为空")
            else:
                report.ok("03-路演材料/ 已包含材料")
                if args.stage == "复赛" and not any(p.suffix.lower() == ".pdf" for p in files_in(road_dir)):
                    report.warn("03-路演材料/ 中未发现 PDF，路演材料建议导出 PDF")
        if args.stage == "决赛":
            if not files_in(final_dir):
                report.fail("决赛必交：04-最终交付包/ 为空（对照任务书逐项交付）")
            else:
                report.ok("04-最终交付包/ 已包含材料")

    print("-" * 60)
    total = report.passed + report.warnings + report.failures
    print(f"检查完成：{total} 项 | 通过 {report.passed} | 警告 {report.warnings} | 失败 {report.failures}")
    print("提醒：脚本不能核验内容真实性、匿名性、链接可访问性与授权情况，请对照 templates/提交前检查清单.md 人工复核。")
    return 1 if report.failures else 0


if __name__ == "__main__":
    sys.exit(main())
