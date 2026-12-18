#!/usr/bin/env python3
"""Check that data/sf6.json carries the source snapshot without loss and that every parsed value
matches the official text it came from.

Usage: python3 tools/verify_data.py <path-to-sf6-data-dir> [<site-data-dir>]
Writes a JSON summary to stdout and exits non-zero on any failure.
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

COLS = ["startup", "active", "recovery", "hit_advantage", "guard_advantage", "cancel", "damage",
        "combo_scaling", "drive_gain_hit", "drive_loss_guard", "drive_loss_punish", "sa_gain",
        "attribute", "notes"]
NUMF = {"startup": "startup", "hit": "hit_advantage", "guard": "guard_advantage", "damage": "damage",
        "dgh": "drive_gain_hit", "dlg": "drive_loss_guard", "dlp": "drive_loss_punish", "sa": "sa_gain"}


def render(v):
    """Rebuild the official text from a parsed value (for kinds that are fully numeric)."""
    if v["k"] == "num":
        return str(v["v"][0])
    if v["k"] == "range":
        return f"{v['v'][0]}～{v['v'][1]}"
    return None


def main():
    src = Path(sys.argv[1])
    site = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "data"
    ref = json.loads((src / "all_moves.json").read_text(encoding="utf-8"))
    chars = json.loads((src / "characters.json").read_text(encoding="utf-8"))
    data = json.loads((site / "sf6.json").read_text(encoding="utf-8"))
    M = data["moves"]
    fails = []
    checks = Counter()

    def check(cond, msg):
        checks["total"] += 1
        if cond:
            checks["passed"] += 1
        else:
            fails.append(msg)

    # 1. characters and row counts
    site_chars = {c["id"]: c for c in data["characters"]}
    check(len(site_chars) == len(chars), f"character count {len(site_chars)} != {len(chars)}")
    per = Counter(m["ch"] for m in M)
    for c in chars:
        sc = site_chars.get(c["id"])
        check(sc is not None, f"missing character {c['id']}")
        if c["status"] == "acquired":
            check(per[c["id"]] == c["row_count"], f"{c['id']} rows {per[c['id']]} != {c['row_count']}")
        else:
            check(per[c["id"]] == 0 and sc["status"] == c["status"], f"{c['id']} should have 0 rows and status {c['status']}")

    # 2. every move, same order, unique ids
    check(len(M) == len(ref), f"move count {len(M)} != {len(ref)}")
    check(len({m["id"] for m in M}) == len(M), "duplicate ids")
    cell_ok = 0
    for a, b in zip(ref, M):
        check(a["id"] == b["id"], f"order/id mismatch {a['id']} vs {b['id']}")
        check(a["name"] == b["name"], f"{a['id']} name")
        check(a["category"] == b["cat"] and a["character_id"] == b["ch"] and a["source_row"] == b["row"], f"{a['id']} meta")
        for c in COLS:
            ok = a["display"][c] == b["raw"][c]
            cell_ok += ok
            check(ok, f"{a['id']} raw {c}")
        check(a["note_items"] == b["notes"], f"{a['id']} note items")
        check(a["combo_scaling_items"] == b["scaling"], f"{a['id']} scaling items")
        check((a.get("tooltips") or {}) == b["tips"], f"{a['id']} tooltips")
        check((a["commands"][0]["text"].strip() if a["commands"] else "") == b["cmd"]["text"].replace("\u3000", " ").strip()
              or (a["commands"][0]["text"].replace("\u3000", " ").strip() if a["commands"] else "") == b["cmd"]["text"], f"{a['id']} command text")
        check(a["source_url"] == b["url"], f"{a['id']} url")

    # 3. parsed numbers agree with the official text
    kinds = Counter()
    for m in M:
        for f, col in NUMF.items():
            v = m["f"][f]
            kinds[(f, v["k"], v["a"])] += 1
            raw = m["raw"][col].strip()
            if v["k"] in ("num", "range") and not v["a"]:
                check(render(v) == raw.replace("~", "～").replace("〜", "～"), f"{m['id']} {f}: {raw!r} parsed {v}")
            elif v["k"] == "num" and v["a"]:
                check(raw.replace("※", "").strip() == str(v["v"][0]), f"{m['id']} {f}: ※ value {raw!r} parsed {v}")
            elif v["k"] == "blank":
                check(raw == "", f"{m['id']} {f}: blank but raw {raw!r}")
            elif v["k"] == "kd":
                check(raw == "D", f"{m['id']} {f}: kd but raw {raw!r}")
            elif v["k"] == "dash":
                check(raw in ("ー", "―", "-", "－", "—"), f"{m['id']} {f}: dash but raw {raw!r}")
            elif v["k"] == "multi":
                check([int(x) for x in re.findall(r"[+-]?\d+", raw)] == v["v"], f"{m['id']} {f}: multi {raw!r} {v}")
            # numbers never come from nowhere
            if v["v"]:
                for x in v["v"]:
                    check(str(abs(x)) in raw, f"{m['id']} {f}: value {x} not in {raw!r}")
        # recovery split
        r = m["raw"]["recovery"].strip()
        rec, land, tot = m["f"]["recovery"], m["f"]["landing"], m["total"]
        if r.startswith("全体"):
            check(tot and tot["src"] == "official" and str(tot["v"]) in r and rec["k"] == "none", f"{m['id']} total {r!r}")
        if "着地後" in r:
            check(land["k"] == "num" and str(land["v"][0]) in r, f"{m['id']} landing {r!r}")
        if tot and tot["src"] == "computed":
            check(m["f"]["startup"]["k"] == "num" and not m["f"]["startup"]["a"] and m["act"]["iv"][0][0] == m["f"]["startup"]["v"][0]
                  and tot["v"] == m["act"]["last"] + rec["v"][0] and not m["act"]["unverified"], f"{m['id']} computed total")
        # missing popup detail stays unknown
        if m["act"]["unverified"]:
            check(m["act"]["dur"] is None and m["total"] is None or (m["total"] and m["total"]["src"] == "official"), f"{m['id']} unverified active used")

    # 4. invincibility lines: report the ones that start with a frame number but were not extracted
    not_extracted = []
    for m in M:
        texts = {i["text"] for i in m["inv"]}
        for it in m["notes"]:
            for line in it.split("\n"):
                s = line.strip()
                if ("無敵" in s or "アーマー判定" in s) and re.match(r"^\D{0,8}\d", s) and s not in texts:
                    not_extracted.append(f"{m['id']}: {s}")

    out = {
        "result": "PASS" if not fails else "FAIL",
        "checks": dict(checks),
        "official_cells_equal": cell_ok,
        "official_cells_total": len(M) * len(COLS),
        "characters_with_rows": sum(1 for c in chars if c["status"] == "acquired"),
        "moves": len(M),
        "value_kinds": {f"{k[0]}:{k[1]}{':※' if k[2] else ''}": n for k, n in sorted(kinds.items())},
        "totals": dict(Counter(m["total"]["src"] if m["total"] else "none" for m in M)),
        "active_unverified_rows": [m["id"] for m in M if m["act"]["unverified"]],
        "invincibility_rows": sum(1 for m in M if m["inv"]),
        "invincibility_lines_not_extracted": not_extracted,
        "failures": fails[:50],
    }
    print(json.dumps(out, ensure_ascii=False, indent=1))
    sys.exit(0 if not fails else 1)


if __name__ == "__main__":
    main()
