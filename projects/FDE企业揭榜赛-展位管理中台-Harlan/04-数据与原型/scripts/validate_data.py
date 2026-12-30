#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""命题 07 演示数据全量校验（验收项 AC-17）。

用法：python validate_data.py [--data <booth-map/data 目录>]
校验：展位号唯一、几何在馆内且不重叠、外键齐全、状态取值合法、汇总一致。
任一失败返回非 0 退出码。
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ALLOWED_COUNTRIES = {"中国", "日本", "美国", "德国", "韩国", "法国", "英国", "新加坡", "意大利", "荷兰"}
ALLOWED_INDUSTRIES = {"智能制造", "数字科技", "绿色能源", "新材料", "医疗健康", "汽车零部件", "消费电子", "食品及农产品"}
ALLOWED_ZONE_CATS = {"国际展区", "品牌展区", "产业展区", "创新展区"}
ALLOWED_REPORT = {"已报图", "待补正", "未报图"}
ALLOWED_BUILD = {"已完成", "搭建中", "未进场", "异常"}
ALLOWED_VISIT = {"已接待", "计划拜访", "待确认", "已改约"}
ALLOWED_ISSUE_CATEGORY = {"安全通道占用", "施工报备", "临时用电", "施工超时", "进度滞后", "其他"}
ALLOWED_SEVERITY = {"高", "中", "低"}
ALLOWED_ISSUE_STATUS = {"待处理", "处理中", "已闭环"}
ALLOWED_ISSUE_OWNER = {"搭建管理组", "搭建组 A", "搭建组 B", "搭建组 C", "搭建组 D"}
DT_RE = re.compile(r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$")
SLOT_RE = re.compile(r"^2027-01-(15|16|17) \d{2}:\d{2}$")
HALL_W, HALL_H = 1908, 600

errors: list[str] = []
passed = 0


def check(cond: bool, msg: str) -> None:
    global passed
    if cond:
        passed += 1
    else:
        errors.append(msg)


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(Path(__file__).resolve().parent.parent / "booth-map" / "data"))
    args = ap.parse_args()
    data_dir = Path(args.data)

    halls = load(data_dir / "halls.json")
    booths = load(data_dir / "booths.json")
    exhibitors = load(data_dir / "exhibitors.json")
    visits = load(data_dir / "visits.json")
    progress = load(data_dir / "build_progress.json")
    issues = load(data_dir / "issues.json")
    meta = load(data_dir / "meta.json")

    # ---- 1. 场馆 / 展区 ----
    check(len(halls) == 4, f"场馆数应为 4，实际 {len(halls)}")
    hall_by_id = {h["id"]: h for h in halls}
    check(set(hall_by_id) == {"1.1", "1.2", "2.1", "2.2"}, "场馆 id 应为 1.1 / 1.2 / 2.1 / 2.2")
    zone_cat = {}
    for h in halls:
        check(len(h["zones"]) == 4, f"{h['id']} 展区数应为 4，实际 {len(h['zones'])}")
        cats = [z["category"] for z in h["zones"]]
        check(set(cats) == ALLOWED_ZONE_CATS, f"{h['id']} 展区类别应为 4 类，实际 {cats}")
        check({z["id"] for z in h["zones"]} == {"A1", "A2", "B1", "B2"}, f"{h['id']} 展区 id 应为 A1/A2/B1/B2")
        for z in h["zones"]:
            zone_cat[(h["id"], z["id"])] = z["category"]
            inside = z["x"] >= 0 and z["y"] >= 0 and z["x"] + z["w"] <= HALL_W and z["y"] + z["h"] <= HALL_H
            check(inside, f"{h['id']}-{z['id']} 展区越界: {z}")

    # ---- 2. 展位 ----
    check(len(booths) >= 2000, f"展位数应 ≥ 2000，实际 {len(booths)}")
    nos = [b["no"] for b in booths]
    check(len(set(nos)) == len(nos), "展位号存在重复")
    bad_no = [b["no"] for b in booths if not re.match(r"^\d\.\d(?:A1|A2|B1|B2)-\d{2,3}$", b["no"])]
    check(not bad_no, f"展位号格式应形如 1.1A1-01: {bad_no[:5]}")

    bad_hall = bad_zone = bad_cat = bad_geo = bad_shape = 0
    for b in booths:
        if b["hall"] not in hall_by_id:
            bad_hall += 1
            continue
        key = (b["hall"], b["zone"])
        if key not in zone_cat:
            bad_zone += 1
            continue
        if b["zone_category"] != zone_cat[key]:
            bad_cat += 1
        z = next(z for z in hall_by_id[b["hall"]]["zones"] if z["id"] == b["zone"])
        ok_geo = (b["x"] >= z["x"] and b["y"] >= z["y"]
                  and b["x"] + b["w"] <= z["x"] + z["w"]
                  and b["y"] + b["h"] <= z["y"] + z["h"])
        if not ok_geo:
            bad_geo += 1
        shape_ok = b["h"] == 30 and b["w"] in (40, 84) and (
            (b["w"] == 40 and b["area_sqm"] == 9 and b["booth_type"] == "标准展位")
            or (b["w"] == 84 and b["area_sqm"] == 18 and b["booth_type"] == "特装展位")
        )
        if not shape_ok:
            bad_shape += 1
    check(bad_hall == 0, f"存在未知场馆的展位 {bad_hall} 个")
    check(bad_zone == 0, f"存在未知展区的展位 {bad_zone} 个")
    check(bad_cat == 0, f"展区类别与展区不一致的展位 {bad_cat} 个")
    check(bad_geo == 0, f"越出所属展区的展位 {bad_geo} 个")
    check(bad_shape == 0, f"尺寸/面积/类型不一致的展位 {bad_shape} 个")

    # 同展区内矩形不重叠
    buckets = defaultdict(list)
    for b in booths:
        buckets[(b["hall"], b["zone"])].append(b)
    overlaps = 0
    for arr in buckets.values():
        arr = sorted(arr, key=lambda x: (x["x"], x["y"]))
        for i, a in enumerate(arr):
            for c in arr[i + 1:]:
                if c["x"] >= a["x"] + a["w"]:
                    break
                if c["y"] < a["y"] + a["h"] and a["y"] < c["y"] + c["h"]:
                    overlaps += 1
    check(overlaps == 0, f"展位矩形重叠 {overlaps} 处")

    # 每馆展位数与 halls.json 一致
    hall_counts = Counter(b["hall"] for b in booths)
    for h in halls:
        if h["booth_count"] != hall_counts[h["id"]]:
            check(False, f"{h['id']} booth_count={h['booth_count']} 与实际 {hall_counts[h['id']]} 不一致")
            break
    else:
        check(True, "halls.booth_count 与展位实际数量一致")

    # ---- 3. 展商 ----
    check(len(exhibitors) == len(booths), f"展商数 {len(exhibitors)} 应等于展位数 {len(booths)}（一展位一展商）")
    ex_ids = [e["id"] for e in exhibitors]
    ex_names = [e["name"] for e in exhibitors]
    check(len(set(ex_ids)) == len(ex_ids), "展商 id 重复")
    check(len(set(ex_names)) == len(ex_names), "展商名称重复")
    ex_by_id = {e["id"]: e for e in exhibitors}
    check(all(e["country"] in ALLOWED_COUNTRIES for e in exhibitors), "展商国别取值非法")
    check(all(e["industry"] in ALLOWED_INDUSTRIES for e in exhibitors), "展商行业取值非法")
    ref_ex = {b["exhibitor_id"] for b in booths}
    check(ref_ex == set(ex_ids), "展位 exhibitor_id 与展商表不一致（外键缺失或未引用）")

    # ---- 4. 团组接待台账 ----
    visit_ids = [v["visit_id"] for v in visits]
    check(len(set(visit_ids)) == len(visit_ids), "拜访记录 visit_id 重复")
    bad_visit = [v["visit_id"] for v in visits
                 if v["booth_no"] not in set(nos) or v["status"] not in ALLOWED_VISIT
                 or not SLOT_RE.match(v.get("slot", ""))]
    check(not bad_visit, f"拜访记录非法（外键/状态/时间）: {bad_visit[:5]}")
    group_ids = {v["group_id"] for v in visits}
    check(all(v.get("group_name") for v in visits), "拜访记录缺少团组名称")
    check(all(v.get("owner", "").startswith("接待组") for v in visits), "接待组取值异常")

    # ---- 5. 搭建进度表 ----
    check(len(progress) == len(booths), f"搭建进度条数 {len(progress)} 应等于展位数 {len(booths)}")
    prog_map = {p["booth_no"]: p for p in progress}
    check(set(prog_map) == set(nos), "搭建进度 booth_no 与展位表不一致")
    bad_p = [p["booth_no"] for p in progress
             if p["report_status"] not in ALLOWED_REPORT or p["build_status"] not in ALLOWED_BUILD]
    check(not bad_p, f"搭建进度状态非法: {bad_p[:5]}")
    need_issue = [p["booth_no"] for p in progress
                  if (p["report_status"] == "待补正" or p["build_status"] == "异常") and not p["issue"]]
    check(not need_issue, f"待补正/异常展位缺少问题说明: {need_issue[:5]}")

    # ---- 6. 异常台账 issues ----
    booth_by_no = {b["no"]: b for b in booths}
    check(len(issues) == 73, f"异常条数应为 73，实际 {len(issues)}")
    issue_ids = [i["id"] for i in issues]
    check(len(set(issue_ids)) == len(issue_ids), "异常 id 存在重复")
    expected_ids = [f"IS-{n:04d}" for n in range(1, len(issues) + 1)]
    check(issue_ids == expected_ids, "异常 id 应为 IS-0001…IS-0073 顺序编号")
    check(all(i["booth_no"] in booth_by_no for i in issues), "异常 booth_no 外键不存在")
    abnormal_nos = {p["booth_no"] for p in progress if p["build_status"] == "异常"}
    issue_nos = [i["booth_no"] for i in issues]
    check(len(set(issue_nos)) == len(issue_nos) and set(issue_nos) == abnormal_nos,
          "异常与搭建进度 build_status=异常 的展位不是一一对应")
    check(all(i["hall"] == booth_by_no[i["booth_no"]]["hall"]
              and i["zone"] == booth_by_no[i["booth_no"]]["zone"]
              and i["zone_category"] == booth_by_no[i["booth_no"]]["zone_category"] for i in issues),
          "异常 hall/zone/zone_category 与展位表不一致")
    required = ("id", "booth_no", "hall", "zone", "zone_category", "category", "title", "description",
                "severity", "status", "owner", "reporter", "reported_at", "updated_at")
    check(all(all(str(i.get(k, "")).strip() for k in required) for i in issues),
          "异常必填字段存在空值")
    check(all(len(i["title"]) <= 60 and len(i["description"]) <= 300 for i in issues),
          "异常 title/description 超长")
    check(all(i["category"] in ALLOWED_ISSUE_CATEGORY for i in issues), "异常 category 取值非法")
    check(all(i["severity"] in ALLOWED_SEVERITY for i in issues), "异常 severity 取值非法")
    check(all(i["status"] in ALLOWED_ISSUE_STATUS for i in issues), "异常 status 取值非法")
    check(all(i["owner"] in ALLOWED_ISSUE_OWNER for i in issues), "异常 owner 取值非法")
    check(all(not i.get("due_at") or DT_RE.match(i["due_at"]) for i in issues)
          and all(not i.get("resolved_at") or DT_RE.match(i["resolved_at"]) for i in issues)
          and all(DT_RE.match(i["reported_at"]) and DT_RE.match(i["updated_at"]) for i in issues),
          "异常时间字段格式应为 YYYY-MM-DD HH:mm")
    check(all(isinstance(i.get("history"), list) and len(i["history"]) >= 1
              and i["history"][0].get("action") == "上报"
              and all(h.get("at") and h.get("by") and h.get("action") for h in i["history"]) for i in issues),
          "异常 history 应为数组且首条为「上报」")
    check(all((i["status"] == "已闭环") == bool(i.get("resolved_at")) for i in issues),
          "异常 resolved_at 与 status 不一致")
    check(meta["counts"].get("issues") == len(issues), "meta.counts.issues 与异常条数不一致")
    issue_status_c = Counter(i["status"] for i in issues)
    check(sum(issue_status_c.values()) == len(issues), "异常状态合计不等于异常总数")

    # ---- 7. 汇总一致 ----
    report_c = Counter(p["report_status"] for p in progress)
    build_c = Counter(p["build_status"] for p in progress)
    visit_c = Counter(v["status"] for v in visits)
    total = len(booths)
    report_rate = round(report_c["已报图"] / total * 100, 1)
    build_rate = round(build_c["已完成"] / total * 100, 1)

    check(sum(report_c.values()) == total, "报图状态合计不等于展位总数")
    check(sum(build_c.values()) == total, "搭建状态合计不等于展位总数")
    check(sum(visit_c.values()) == len(visits), "拜访状态合计不等于拜访总数")
    check(meta["counts"]["booths"] == total, "meta.counts.booths 与展位数不一致")
    check(meta["counts"]["visits"] == len(visits), "meta.counts.visits 与拜访数不一致")
    check(meta["counts"]["groups"] == len(group_ids), "meta.counts.groups 与团组数不一致")
    # ---- 输出 ----
    print("命题 07 演示数据全量校验（AC-17）")
    print("-" * 56)
    print(f"场馆 {len(halls)} | 展区 {sum(len(h['zones']) for h in halls)} | 展位 {total} | 展商 {len(exhibitors)}")
    print(f"团组 {len(group_ids)} | 拜访记录 {len(visits)} | 搭建进度 {len(progress)}")
    print(f"异常 {len(issues)} | 状态: {dict(issue_status_c)}")
    print(f"按场馆: " + " · ".join(f"{h['id']}={hall_counts[h['id']]}" for h in halls))
    print(f"报图: {dict(report_c)} | 报图完成率 {report_rate}%")
    print(f"搭建: {dict(build_c)} | 搭建完成率 {build_rate}%")
    print(f"拜访: {dict(visit_c)}")
    print("-" * 56)
    if errors:
        print(f"失败 {len(errors)} 项（通过 {passed} 项）：")
        for e in errors:
            print("  [失败]", e)
        return 1
    print(f"全部通过：{passed} 项检查")
    return 0


if __name__ == "__main__":
    sys.exit(main())
