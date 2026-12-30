#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""命题 07 演示数据生成器（全部为模拟数据，不含真实企业与个人信息）。

生成四类模拟台账（对应任务书「测试条件」）：
  1) 展位图数据（halls / booths）          -> data/halls.json, data/booths.json, data/csv/booths.csv
  2) 展商名录                                -> data/exhibitors.json, data/csv/exhibitors.csv
  3) 团组接待台账（含拜访意向）              -> data/visits.json, data/csv/visits.csv
  4) 搭建进度表（报图 + 搭建状态）            -> data/build_progress.json, data/csv/build_progress.csv
  5) 异常台账（由搭建异常记录派生）            -> data/issues.json, data/csv/issues.csv
并打包为前端可直接加载的 data/demo-data.js（Node 测试可 require）。

用法：
  python generate_demo_data.py              # 默认输出到 ../booth-map/data
  python generate_demo_data.py --out ../booth-map/data
"""
from __future__ import annotations

import argparse
import csv
import json
import random
from datetime import datetime, timedelta
from pathlib import Path

SEED = 20261229

# ---------------------------------------------------------------------------
# 版面几何（SVG 坐标，单位：unit）
# ---------------------------------------------------------------------------
COLS, ROWS = 10, 15
BW, BH, GAP = 40, 30, 4
PITCH_X, PITCH_Y = BW + GAP, BH + GAP          # 44, 34
ZONE_W, ZONE_H = COLS * PITCH_X - GAP, ROWS * PITCH_Y - GAP   # 436, 506
MARGIN_X, HALL_TOP, ZONE_GAP = 28, 70, 36
HALL_W = MARGIN_X * 2 + 4 * ZONE_W + 3 * ZONE_GAP              # 1908
HALL_H = HALL_TOP + ZONE_H + 24                                # 600

# 馆号 / 展位号命名参考官方样例（展位图-以往届进博会为例.pdf）：
#   馆号 1.1 / 1.2 / 2.1 / 2.2；展位号 <馆号><展区>-<序号>，如 1.1A1-01
HALL_DEFS = [
    {"id": "1.1", "name": "1.1 馆 · 医疗器械及医药保健", "theme": "医疗器械及医药保健", "industries": ["医疗健康", "新材料"]},
    {"id": "1.2", "name": "1.2 馆 · 食品及农产品", "theme": "食品及农产品", "industries": ["食品及农产品", "消费电子"]},
    {"id": "2.1", "name": "2.1 馆 · 汽车及智慧出行", "theme": "汽车及智慧出行", "industries": ["汽车零部件", "智能制造"]},
    {"id": "2.2", "name": "2.2 馆 · 技术装备", "theme": "技术装备", "industries": ["智能制造", "绿色能源", "新材料"]},
]
ZONE_DEFS = [
    ("A1", "国际展区"),
    ("A2", "品牌展区"),
    ("B1", "产业展区"),
    ("B2", "创新展区"),
]

COUNTRIES_CN = ["中国", "日本", "美国", "德国", "韩国", "法国", "英国", "新加坡", "意大利", "荷兰"]
FOREIGN_WEIGHTS = {"日本": 18, "美国": 20, "德国": 18, "韩国": 10, "法国": 8,
                   "英国": 8, "新加坡": 7, "意大利": 6, "荷兰": 5}
INDUSTRY_WEIGHTS = {"智能制造": 18, "数字科技": 14, "绿色能源": 12, "新材料": 12,
                    "医疗健康": 10, "汽车零部件": 12, "消费电子": 12, "食品及农产品": 10}

DEMANDS = [
    "希望对接华东区经销商",
    "寻找海外代理商",
    "预约媒体专访",
    "对接产业基金与投资机构",
    "寻找精密加工供应商",
    "拓展医院与临床渠道",
    "举办新品发布并邀约客户",
    "对接高校产学研合作",
    "咨询展位扩容与搭建",
    "申请观众组团接待",
    "协调展位用电增容",
    "需要外语志愿者支持",
]

# ---------------------------------------------------------------------------
# 企业名称：全部为虚构组合，如与实际企业重名纯属巧合
# ---------------------------------------------------------------------------
CN_PREFIX = ["恒远", "智源", "星辰", "锐科", "蓝鲸", "启明", "云杉", "辰星", "领航", "锐驰",
             "恒岳", "微光", "拓维", "北岸", "极昼", "松塔", "青禾", "瀚海", "朗行", "博远",
             "鼎新", "拾光", "远望", "华澜", "岚川", "启航"]
CN_CORE = ["精密", "智能", "数字", "绿色", "未来", "卓越", "联合", "创智", "恒通", "天成",
           "众合", "聚力", "融通", "先锋", "海纳", "汇智", "智联", "新程", "高科", "德润"]
CN_SUFFIX = ["科技", "制造", "能源", "生物", "材料", "电子", "自动化", "传感", "装备", "医疗"]
CN_FORM = ["有限公司", "股份有限公司"]

FOREIGN_PARTS = {
    "日本": (
        ["Sakura", "Aoi", "Hikari", "Matsu", "Nami", "Kumo", "Sora", "Kaze", "Tsuki", "Hoshi"],
        ["Robotics", "Precision", "Denki", "Kikai", "Seiko", "Techno", "Mechatronics", "Systems"],
        ["K.K.", "Co., Ltd."],
    ),
    "美国": (
        ["Helios", "Northstar", "Atlas", "Vertex", "Summit", "Pioneer", "Quantum", "Orion", "Aurora", "Beacon"],
        ["Robotics", "Dynamics", "Systems", "Labs", "Energy", "Health", "Semiconductors", "Analytics"],
        ["Inc.", "LLC", "Corp."],
    ),
    "德国": (
        ["Nordlicht", "Rheintal", "Blauwerk", "Eisenberg", "Lichtbau", "Feldwerk", "Hansa", "Alpen",
         "Sternwerk", "Weltenbau"],
        ["Automatisierung", "Werkstoffe", "Energietechnik", "Medizintechnik", "Systeme", "Antriebe", "Optik", "Logistik"],
        ["GmbH", "AG"],
    ),
    "韩国": (
        ["Hanul", "Mir", "Saeul", "Baram", "Dasom", "Nuri", "Haneul", "Saebyeok"],
        ["Mobility", "Robotics", "Bio", "Display", "Semicon"],
        ["Co., Ltd.", "Corp."],
    ),
    "法国": (
        ["Lumen", "Aurore", "Mistral", "Céleste", "Élan", "Clair", "Nova", "Solaire"],
        ["Énergie", "Technologies", "Santé", "Industries"],
        ["S.A.", "SAS"],
    ),
    "英国": (
        ["Brightwire", "Northbrook", "Cedarline", "Orbit", "Kestrel", "Thames", "Halley", "Wren"],
        ["Systems", "Energy", "Health", "Instruments"],
        ["Ltd.", "PLC"],
    ),
    "新加坡": (
        ["Merlion", "Straits", "Harbourfront", "Tropic", "Jurong", "Sentosa", "Marina", "Katong"],
        ["Digital", "Logistics", "Health", "Precision"],
        ["Pte. Ltd.", "Ltd."],
    ),
    "意大利": (
        ["Aurora", "Meccanica", "Vela", "Ponte", "Sole", "Faro"],
        ["Meccanica", "Automazione", "Materiali", "Salute", "Elettronica"],
        ["S.r.l.", "S.p.A."],
    ),
    "荷兰": (
        ["Deltawerk", "Tulipa", "Polder", "Vermeer", "Kanaal", "Windvliet", "Haven", "Baken"],
        ["Techniek", "Energie", "Systemen", "Vezels"],
        ["B.V.", "N.V."],
    ),
}


class NameFactory:
    """保证企业名唯一（中文池 + 各国外文组合）。"""

    def __init__(self, rng: random.Random) -> None:
        self.rng = rng
        self.used: set[str] = set()
        self.cn_pool = [f"{p}{c}{s}{f}" for p in CN_PREFIX for c in CN_CORE for s in CN_SUFFIX for f in CN_FORM]
        rng.shuffle(self.cn_pool)
        self.cn_idx = 0

    def cn_name(self) -> str:
        while self.cn_idx < len(self.cn_pool):
            name = self.cn_pool[self.cn_idx]
            self.cn_idx += 1
            if name not in self.used:
                self.used.add(name)
                return name
        raise RuntimeError("中文企业名候选池耗尽")

    def foreign_name(self, country: str) -> str:
        pre, core, forms = FOREIGN_PARTS[country]
        for _ in range(60):
            name = f"{self.rng.choice(pre)} {self.rng.choice(core)} {self.rng.choice(forms)}"
            if name not in self.used:
                self.used.add(name)
                return name
        i = 2
        while True:
            name = f"{self.rng.choice(pre)} {self.rng.choice(core)} {i} {self.rng.choice(forms)}"
            if name not in self.used:
                self.used.add(name)
                return name
            i += 1


def weighted(rng: random.Random, weights: dict[str, int]) -> str:
    return rng.choices(list(weights.keys()), weights=list(weights.values()), k=1)[0]


# ---------------------------------------------------------------------------
# 1) 展位网格
# ---------------------------------------------------------------------------
def build_halls_and_booths(rng: random.Random):
    halls = []
    booths = []
    for h in HALL_DEFS:
        zones = []
        for zi, (zid, zcat) in enumerate(ZONE_DEFS):
            zx = MARGIN_X + zi * (ZONE_W + ZONE_GAP)
            zy = HALL_TOP
            zones.append({
                "id": zid,
                "label": f"{zid}区 · {zcat}",
                "category": zcat,
                "x": zx, "y": zy, "w": ZONE_W, "h": ZONE_H,
            })
            seq = 0
            for r in range(ROWS):
                c = 0
                while c < COLS:
                    double = (c < COLS - 1) and (rng.random() < 0.09)
                    span = 2 if double else 1
                    w = PITCH_X * span - GAP          # 40 / 84
                    seq += 1
                    booths.append({
                        "no": f"{h['id']}{zid}-{seq:02d}",
                        "hall": h["id"],
                        "zone": zid,
                        "zone_category": zcat,
                        "row": r + 1,
                        "col": c + 1,
                        "x": zx + c * PITCH_X,
                        "y": zy + r * PITCH_Y,
                        "w": w,
                        "h": BH,
                        "area_sqm": 9 if span == 1 else 18,
                        "booth_type": "标准展位" if span == 1 else "特装展位",
                        "exhibitor_id": "",
                    })
                    c += span
        halls.append({
            "id": h["id"], "name": h["name"], "theme": h["theme"],
            "x": 0, "y": 0, "w": HALL_W, "h": HALL_H,
            "booth_count": 0,  # 稍后回填
            "zones": zones,
        })
    return halls, booths


# ---------------------------------------------------------------------------
# 2) 展商名录
# ---------------------------------------------------------------------------
def build_exhibitors(rng: random.Random, halls: list, booths: list) -> list:
    hall_industries = {h["id"]: h["industries"] for h in HALL_DEFS}
    factory = NameFactory(rng)
    exhibitors = []
    for idx, b in enumerate(booths, start=1):
        if b["zone_category"] == "国际展区":
            country = weighted(rng, FOREIGN_WEIGHTS)
        else:
            country = "中国" if rng.random() < 0.93 else weighted(rng, FOREIGN_WEIGHTS)

        if rng.random() < 0.65:
            industry = rng.choice(hall_industries[b["hall"]])
        else:
            industry = weighted(rng, INDUSTRY_WEIGHTS)

        name = factory.cn_name() if country == "中国" else factory.foreign_name(country)
        ex_id = f"E{idx:04d}"
        exhibitors.append({
            "id": ex_id,
            "name": name,
            "country": country,
            "industry": industry,
            "demand": rng.choice(DEMANDS),
        })
        b["exhibitor_id"] = ex_id
    return exhibitors


# ---------------------------------------------------------------------------
# 3) 搭建进度表
# ---------------------------------------------------------------------------
REPORT_ISSUES = ["结构图纸未盖章", "消防疏散标识缺失", "展台限高未标注", "用电负荷申报不符", "展位搭建方案未确认"]
BUILD_ISSUES = ["搭建进度滞后 1 天", "现场临时用电异常", "安全通道被物料占用", "施工人员未报备", "夜间施工超时"]

REPORT_WEIGHTS = {"已报图": 82, "待补正": 6, "未报图": 12}
BUILD_WEIGHTS_BY_REPORT = {
    "已报图": {"已完成": 68, "搭建中": 27, "未进场": 3, "异常": 2},
    "待补正": {"未进场": 45, "搭建中": 35, "异常": 15, "已完成": 5},
    "未报图": {"未进场": 92, "异常": 8},
}


def build_progress(rng: random.Random, booths: list) -> list:
    base = datetime(2027, 1, 12, 8, 0)
    rows = []
    for b in booths:
        report = weighted(rng, REPORT_WEIGHTS)
        build = weighted(rng, BUILD_WEIGHTS_BY_REPORT[report])
        issue = ""
        if report == "待补正":
            issue = rng.choice(REPORT_ISSUES)
        if build == "异常":
            issue = rng.choice(BUILD_ISSUES)
        updated_at = (base + timedelta(minutes=rng.randint(0, 3599))).strftime("%Y-%m-%d %H:%M")
        rows.append({
            "booth_no": b["no"],
            "report_status": report,
            "build_status": build,
            "issue": issue,
            "updated_at": updated_at,
        })
    return rows


# ---------------------------------------------------------------------------
# 3.5) 异常台账（标准实体 issues，种子由 build_progress 的「异常」记录派生）
# ---------------------------------------------------------------------------
ISSUE_CATEGORY = {
    "安全通道被物料占用": ("安全通道占用", "高"),
    "现场临时用电异常": ("临时用电", "高"),
    "施工人员未报备": ("施工报备", "中"),
    "夜间施工超时": ("施工超时", "中"),
    "搭建进度滞后 1 天": ("进度滞后", "中"),
}


def build_issues(progress: list, booths: list) -> list:
    booth_by_no = {b["no"]: b for b in booths}
    abnormal = [p for p in progress if p["build_status"] == "异常"]
    abnormal.sort(key=lambda p: (booth_by_no[p["booth_no"]]["hall"], p["booth_no"]))
    issues = []
    for idx, p in enumerate(abnormal, start=1):
        b = booth_by_no[p["booth_no"]]
        category, severity = ISSUE_CATEGORY.get(p["issue"], ("其他", "低"))
        issues.append({
            "id": f"IS-{idx:04d}",
            "booth_no": p["booth_no"],
            "hall": b["hall"],
            "zone": b["zone"],
            "zone_category": b["zone_category"],
            "category": category,
            "title": p["issue"],
            "description": p["issue"],
            "severity": severity,
            "status": "待处理",
            "owner": "搭建管理组",
            "reporter": "现场巡检",
            "reported_at": p["updated_at"],
            "due_at": "",
            "resolved_at": "",
            "resolution": "",
            "updated_at": p["updated_at"],
            "history": [
                {"at": p["updated_at"], "by": "系统", "action": "上报", "note": "由搭建进度表异常记录生成"}
            ],
        })
    return issues


# ---------------------------------------------------------------------------
# 4) 团组接待台账
# ---------------------------------------------------------------------------
GROUP_REGIONS = ["华东", "华北", "华南", "西南", "长三角", "粤港澳", "日韩", "欧洲", "东南亚", "中东"]
GROUP_TYPES = ["采购商团", "产业考察团", "媒体采访团", "行业协会团", "投资机构考察团", "经销商团", "产学研考察团"]
VISIT_STATUS_WEIGHTS = {"已接待": 42, "计划拜访": 34, "待确认": 17, "已改约": 7}
PRIORITY_WEIGHTS = {"高": 25, "中": 45, "普通": 30}
OWNERS = ["接待组 A", "接待组 B", "接待组 C", "接待组 D"]
VISIT_TIMES = ["09:30", "10:00", "10:30", "11:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00"]
FAIR_DAYS = ["2027-01-15", "2027-01-16", "2027-01-17"]
VISIT_NOTES = [
    "重点关注工业机器人产线案例",
    "希望对接华东区经销商",
    "询问海外代理合作政策",
    "拟邀约媒体专访",
    "了解新品发布与交付周期",
    "对接产学研合作",
    "考察展位搭建与品牌形象",
    "意向采购金额较大，需重点跟进",
    "需安排日语翻译",
    "需确认无障碍通道",
    "计划拍照留档",
    "希望约见企业负责人",
]


def build_visits(rng: random.Random, booths: list, group_target: int = 60) -> tuple[list, int]:
    combos = [f"{r}{t}" for r in GROUP_REGIONS for t in GROUP_TYPES]
    group_names = rng.sample(combos, k=min(group_target, len(combos)))
    all_nos = [b["no"] for b in booths]
    visits = []
    vid = 0
    for gi, gname in enumerate(sorted(group_names), start=1):
        gid = f"G-{gi:03d}"
        n = rng.randint(2, 5)
        for no in rng.sample(all_nos, k=n):
            vid += 1
            visits.append({
                "visit_id": f"V-{vid:04d}",
                "group_id": gid,
                "group_name": gname,
                "booth_no": no,
                "status": weighted(rng, VISIT_STATUS_WEIGHTS),
                "slot": f"{rng.choice(FAIR_DAYS)} {rng.choice(VISIT_TIMES)}",
                "owner": rng.choice(OWNERS),
                "priority": weighted(rng, PRIORITY_WEIGHTS),
                "note": rng.choice(VISIT_NOTES),
            })
    visits.sort(key=lambda v: (v["group_id"], v["slot"], v["booth_no"]))
    return visits, len(group_names)


# ---------------------------------------------------------------------------
# 输出
# ---------------------------------------------------------------------------
def write_json(path: Path, obj) -> None:
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def write_csv(path: Path, header: list[str], rows: list[list]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def main() -> int:
    ap = argparse.ArgumentParser(description="生成命题 07 演示用模拟数据")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "booth-map" / "data"))
    args = ap.parse_args()
    out = Path(args.out)
    (out / "csv").mkdir(parents=True, exist_ok=True)

    rng = random.Random(SEED)
    halls, booths = build_halls_and_booths(rng)
    exhibitors = build_exhibitors(rng, halls, booths)
    progress = build_progress(rng, booths)
    issues = build_issues(progress, booths)
    visits, group_count = build_visits(rng, booths)

    # 回填每馆展位数
    for h in halls:
        h["booth_count"] = sum(1 for b in booths if b["hall"] == h["id"])

    # 展会/数据说明（meta）
    meta = {
        "title": "2027 长三角智能制造博览会（模拟数据）",
        "subtitle": "4 馆 · 16 展区 · 模拟展位图",
        "venue": "上海 · 四叶草 4 馆布局（模拟示意，不代表真实场馆）",
        "dates": "2027-01-15 至 2027-01-17（模拟）",
        "generated_at": "2026-12-29",
        "seed": SEED,
        "disclaimer": "本数据为 FDE 企业揭榜赛命题 07 演示用模拟数据，非真实展商 / 团组 / 搭建信息。",
        "counts": {
            "halls": len(halls),
            "zones": sum(len(h["zones"]) for h in halls),
            "booths": len(booths),
            "exhibitors": len(exhibitors),
            "visits": len(visits),
            "groups": group_count,
            "build_progress": len(progress),
            "issues": len(issues),
        },
    }

    # JSON
    write_json(out / "halls.json", halls)
    write_json(out / "booths.json", booths)
    write_json(out / "exhibitors.json", exhibitors)
    write_json(out / "visits.json", visits)
    write_json(out / "build_progress.json", progress)
    write_json(out / "issues.json", issues)
    write_json(out / "meta.json", meta)

    # 前端数据包（浏览器 window.__DEMO_DATA__；Node 可 require）
    bundle = {
        "meta": meta,
        "halls": halls,
        "booths": booths,
        "exhibitors": exhibitors,
        "visits": visits,
        "build_progress": progress,
        "issues": issues,
    }
    body = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"))
    js = (
        "/* 命题 07 演示用模拟数据 · 自动生成，请勿手工编辑\n"
        "   来源：04-数据与原型/scripts/generate_demo_data.py（seed=20261229）\n"
        "   说明：全部为模拟数据，非真实展商 / 团组信息。 */\n"
        "(function (root, data) {\n"
        '  if (typeof module === "object" && module.exports) { module.exports = data; }\n'
        "  if (root) { root.__DEMO_DATA__ = data; }\n"
        '})(typeof globalThis !== "undefined" ? globalThis : this, ' + body + ");\n"
    )
    (out / "demo-data.js").write_text(js, encoding="utf-8")

    # CSV（便于人工查看 / Excel）
    ex_by_id = {e["id"]: e for e in exhibitors}
    booths_by_no = {b["no"]: b for b in booths}
    write_csv(
        out / "csv" / "booths.csv",
        ["展位号", "场馆", "展区", "展区类别", "行", "列", "面积㎡", "展位类型", "企业编号", "企业名称", "国别", "行业", "x", "y", "宽", "高"],
        [[b["no"], b["hall"], b["zone"], b["zone_category"], b["row"], b["col"], b["area_sqm"], b["booth_type"],
          b["exhibitor_id"], ex_by_id[b["exhibitor_id"]]["name"], ex_by_id[b["exhibitor_id"]]["country"],
          ex_by_id[b["exhibitor_id"]]["industry"], b["x"], b["y"], b["w"], b["h"]] for b in booths],
    )
    write_csv(
        out / "csv" / "exhibitors.csv",
        ["企业编号", "企业名称", "国别", "行业", "展商诉求", "展位号"],
        [[e["id"], e["name"], e["country"], e["industry"], e["demand"],
          next(b["no"] for b in booths if b["exhibitor_id"] == e["id"])] for e in exhibitors],
    )
    write_csv(
        out / "csv" / "visits.csv",
        ["记录编号", "团组编号", "团组名称", "展位号", "企业名称", "拜访状态", "预约时间", "接待组", "优先级", "备注"],
        [[v["visit_id"], v["group_id"], v["group_name"], v["booth_no"],
          ex_by_id[booths_by_no[v["booth_no"]]["exhibitor_id"]]["name"], v["status"], v["slot"],
          v["owner"], v["priority"], v["note"]] for v in visits],
    )
    write_csv(
        out / "csv" / "build_progress.csv",
        ["展位号", "企业名称", "场馆", "报图状态", "搭建状态", "问题说明", "更新时间"],
        [[p["booth_no"], ex_by_id[booths_by_no[p["booth_no"]]["exhibitor_id"]]["name"],
          booths_by_no[p["booth_no"]]["hall"], p["report_status"], p["build_status"], p["issue"], p["updated_at"]]
         for p in progress],
    )
    write_csv(
        out / "csv" / "issues.csv",
        ["id", "booth_no", "hall", "zone", "zone_category", "category", "title", "severity",
         "status", "owner", "reported_at", "due_at", "resolved_at", "resolution", "updated_at"],
        [[i["id"], i["booth_no"], i["hall"], i["zone"], i["zone_category"], i["category"],
          i["title"], i["severity"], i["status"], i["owner"], i["reported_at"], i["due_at"],
          i["resolved_at"], i["resolution"], i["updated_at"]] for i in issues],
    )

    print(f"已生成 -> {out}")
    print(f"场馆 {len(halls)} | 展位 {len(booths)} | 展商 {len(exhibitors)} | 团组 {group_count} | 拜访 {len(visits)} | 搭建进度 {len(progress)} | 异常 {len(issues)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
