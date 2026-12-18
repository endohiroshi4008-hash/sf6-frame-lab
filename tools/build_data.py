#!/usr/bin/env python3
"""Convert the sf6-data snapshot (all_moves.json etc.) into the site's data files.

Usage:
    python3 tools/build_data.py <path-to-sf6-data-dir> [<output-dir>]

Rules followed here (see docs/DATA.md):
- The official display string of every column is kept unchanged in `raw`.
- Normalized values are added next to it, never replacing it.
- Blank, dash (ー/―/-), knockdown (D), annotated (※) and other text are kept
  as distinct kinds. Nothing is guessed or filled in.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

COLS = ["startup", "active", "recovery", "hit_advantage", "guard_advantage", "cancel", "damage",
        "combo_scaling", "drive_gain_hit", "drive_loss_guard", "drive_loss_punish", "sa_gain",
        "attribute", "notes"]

DASHES = {"ー", "―", "-", "－", "—"}
TILDE = r"[～〜~]"
INT = r"[+-]?\d+"


def norm(s):
    return (s or "").replace("\u3000", " ").strip()


def num(s):
    """Parse a plain numeric cell. Returns {k, v, a}.
    k: num | range | multi | kd | blank | dash | text
    v: list of ints (num: 1 value, range: [min, max], multi: listed values)
    a: True when the cell carries ※ (conditional / see notes)."""
    t = norm(s)
    if t == "":
        return {"k": "blank", "v": [], "a": False}
    if t in DASHES:
        return {"k": "dash", "v": [], "a": False}
    if t == "D":
        return {"k": "kd", "v": [], "a": False}
    m = re.fullmatch(r"(※)?\s*(" + INT + r")\s*(※)?", t)
    if m:
        return {"k": "num", "v": [int(m[2])], "a": bool(m[1] or m[3])}
    m = re.fullmatch(r"(※)?\s*(" + INT + r")\s*" + TILDE + r"\s*(" + INT + r")", t)
    if m:
        a, b = int(m[2]), int(m[3])
        return {"k": "range", "v": [min(a, b), max(a, b)], "a": bool(m[1])}
    m = re.fullmatch(r"(" + INT + r")\s*※\s*(" + INT + r")", t)
    if m:
        return {"k": "multi", "v": [int(m[1]), int(m[2])], "a": True}
    return {"k": "text", "v": [], "a": "※" in t}


def recovery(s):
    """Split the 硬直 cell into recovery / landing recovery / official total."""
    t = norm(s)
    out = {"rec": None, "land": None, "total": None}
    if t == "":
        out["rec"] = {"k": "blank", "v": [], "a": False}
        return out
    m = re.fullmatch(r"全体\s*(※)?\s*(\d+)", t)
    if m:
        out["total"] = {"k": "num", "v": [int(m[2])], "a": bool(m[1])}
        out["rec"] = {"k": "none", "v": [], "a": False}  # official cell gives only the total
        return out
    m = re.fullmatch(r"着地後\s*(\d+)", t)
    if m:
        out["land"] = {"k": "num", "v": [int(m[1])], "a": False}
        out["rec"] = {"k": "none", "v": [], "a": False}
        return out
    m = re.fullmatch(r"(\d+)\s*\+\s*着地後\s*(\d+)", t)
    if m:
        out["rec"] = {"k": "num", "v": [int(m[1])], "a": False}
        out["land"] = {"k": "num", "v": [int(m[2])], "a": False}
        return out
    out["rec"] = num(t)
    return out


def scaling(items):
    """Combo scaling items -> {starter, combo, instant, multiply}: list of percent values, annotated flag."""
    out = {}
    for it in items:
        for line in it.split("\n"):
            line = norm(line)
            for m in re.finditer(r"(※)?(初段|\d+段目)?(始動|コンボ|即時|乗算)補正\s*(\d+)\s*[%％]", line):
                key = {"始動": "starter", "コンボ": "combo", "即時": "instant", "乗算": "multiply"}[m[3]]
                e = out.setdefault(key, {"v": [], "a": False})
                e["v"].append(int(m[4]))
                if m[1] or "※" in line:
                    e["a"] = True
    return out


def cancel_tokens(s):
    t = norm(s)
    toks = []
    for m in re.finditer(r"SA\d?|C", t):
        if m[0] not in toks:
            toks.append(m[0])
    return {"t": toks, "a": "※" in t}


def attributes(s):
    t = norm(s)
    ann = "※" in t
    t = t.replace("※", "")
    parts = []
    for seg in re.split(r"[・/]", t):
        seg = seg.strip()
        if not seg:
            continue
        if re.fullmatch(r"[上中下]+", seg):
            parts.extend(list(seg))
        else:
            parts.append(seg)
    uniq = []
    for p in parts:
        if p not in uniq:
            uniq.append(p)
    return {"t": uniq, "seq": parts, "a": ann}


# Invincibility / armor lines in 備考. Only lines that start with explicit frame numbers are extracted.
INV_RE = re.compile(r"^(?P<pre>[^\d]*?)(?P<frames>\d+\s*F?\s*(?:[-～〜]\s*\d+\s*F?)?(?:\s*,\s*\d+\s*F?\s*[-～〜]\s*\d+\s*F?)*)[\s　]*(?P<desc>.*(?:無敵|アーマー判定).*)$")
INV_TYPES = [  # (label, test on description text). Grouping of the official wording only.
    ("完全", lambda d: "完全無敵" in d),
    ("投げ", lambda d: "無敵" in d and "投げ" in d),
    ("打撃", lambda d: "無敵" in d and re.search(r"(^|[・/、])打撃", d) is not None and "空中判定" not in d and "膝から上" not in d),
    ("飛び道具", lambda d: "無敵" in d and "飛び道具" in d and not re.search(r"下半[身分]", d)),
    ("飛び道具（下半身）", lambda d: "無敵" in d and "飛び道具" in d and re.search(r"下半[身分]", d) is not None),
    ("空中判定の打撃・空弾", lambda d: "空中判定の打撃・空弾属性に対して無敵" in d),
    ("足元", lambda d: "足元無敵" in d),
    ("膝から上の打撃", lambda d: "膝から上打撃に対して無敵" in d),
    ("アーマー", lambda d: "アーマー判定" in d),
]


def invincibility(note_items):
    out = []
    for it in note_items:
        for line in it.split("\n"):
            line0 = line.strip()
            work = re.sub(r"^発生\s*\d+\s*F\s*", "", line0.replace("\u3000", " "))
            m = INV_RE.match(work)
            if not m:
                continue
            desc = m["desc"].strip()
            # "硬直終了から5Fの間…" (counted from the end of recovery) and open ends like "NF～…" are not
            # frame intervals from the start of the move, so they are not extracted.
            if desc.startswith(("に対して", "の間", "～", "〜", "-")):
                continue
            ivs = []
            for seg in re.split(r"\s*,\s*", m["frames"]):
                mm = re.fullmatch(r"(\d+)\s*F?\s*(?:[-～〜]\s*(\d+)\s*F?)?", seg.strip())
                if not mm:
                    ivs = []
                    break
                a = int(mm[1]); b = int(mm[2] or mm[1])
                if b < a:
                    ivs = []
                    break
                ivs.append([a, b])
            if not ivs:
                continue
            types = [lab for lab, f in INV_TYPES if f(desc)]
            if not types:
                continue
            pre = m["pre"].strip()
            out.append({"iv": ivs, "types": types, "cond": pre, "text": line0})
    return out


ICON = {  # own text rendering of the official command icons (file name -> label)
    "key-d.png": "↓", "key-dr.png": "↘", "key-r.png": "→", "key-l.png": "←", "key-dl.png": "↙",
    "key-u.png": "↑", "key-ul.png": "↖", "key-ur.png": "↗", "key-nutral.png": "N", "key-plus.png": "+",
    "key-dc.png": "↓(溜め)", "key-lc.png": "←(溜め)", "key-rc.png": "→(溜め)", "key-circle.png": "一回転",
    "key-or.png": "or", "arrow_3.png": "▶",
    "icon_punch_l.png": "弱P", "icon_punch_m.png": "中P", "icon_punch_h.png": "強P", "icon_punch.png": "P",
    "icon_kick_l.png": "弱K", "icon_kick_m.png": "中K", "icon_kick_h.png": "強K", "icon_kick.png": "K",
}


def command_tokens(cmd):
    """Ordered tokens [type, value]. type: d (direction/symbol), b (button), t (text).
    Text right after a strength button icon that only repeats its strength (弱/中/強) is dropped
    from the rendering tokens (the icon label already carries it); the official text stays in cmd.text."""
    toks = []
    prev_btn = None
    for t in cmd.get("tokens", []):
        if t["type"] == "icon":
            f = t["src"].split("/")[-1]
            lab = ICON.get(f)
            if lab is None:
                toks.append(["d", "?"])
                prev_btn = None
                continue
            kind = "b" if f.startswith("icon_") else "d"
            toks.append([kind, lab])
            prev_btn = lab if kind == "b" else None
        else:
            txt = t.get("text", "")
            s = txt.strip()
            if prev_btn and s and s[0] in "弱中強" and prev_btn.startswith(s[0]):
                s = s[1:].strip()
            if s:
                toks.append(["t", s])
            prev_btn = None
    return toks


def build(src: Path, out: Path):
    moves = json.loads((src / "all_moves.json").read_text(encoding="utf-8"))
    chars = json.loads((src / "characters.json").read_text(encoding="utf-8"))
    meta = json.loads((src / "metadata.json").read_text(encoding="utf-8"))
    tifa_status = {}
    for p in src.glob("raw/*.status.json"):
        st = json.loads(p.read_text(encoding="utf-8"))
        tifa_status[st["slug"]] = st
    missing_detail = set(meta.get("active_tooltip_detail_missing_rows", []))

    char_out = []
    for c in chars:
        e = {"id": c["id"], "status": c["status"], "url": c["source_url"], "rows": c.get("row_count")}
        if c["status"] == "acquired":
            e["name"] = c["name"]
            e["health"] = c.get("health")
            e["captured_at"] = c.get("captured_at")
        else:
            st = tifa_status.get(c["id"], {})
            title = st.get("final_title", "")
            e["name"] = title.split("｜")[0] if title else c["id"]
            e["checked_at"] = c.get("checked_at")
            e["observations"] = st.get("observations", [])
        char_out.append(e)
    fmt = {}
    for k, ids in meta["capture_formats"].items():
        for i in ids:
            fmt[i] = k

    out_moves = []
    for m in moves:
        d = m["display"]
        cmd = m["commands"][0] if m["commands"] else {"text": "", "tokens": []}
        s = m["search"]
        rec = recovery(d["recovery"])
        f = {
            "startup": num(d["startup"]),
            "recovery": rec["rec"],
            "landing": rec["land"] or {"k": "none", "v": [], "a": False},
            "hit": num(d["hit_advantage"]),
            "guard": num(d["guard_advantage"]),
            "damage": num(d["damage"]),
            "dgh": num(d["drive_gain_hit"]),
            "dlg": num(d["drive_loss_guard"]),
            "dlp": num(d["drive_loss_punish"]),
            "sa": num(d["sa_gain"]),
        }
        # Active frames: intervals come from the snapshot's search fields (detailed popup preferred there).
        ivs = s.get("active_intervals")
        detail_missing = m["id"] in missing_detail
        act = {"iv": ivs, "first": None, "last": None, "dur": s.get("active_duration"), "count": None,
               "untilLanding": False, "unverified": detail_missing}
        if ivs:
            act["first"] = ivs[0][0]
            act["last"] = max(b for a, b in ivs)
            act["count"] = len(ivs)
        else:
            mm = re.fullmatch(r"(\d+)\s*-\s*着地まで", norm(d["active"]))
            if mm:
                act["first"] = int(mm[1])
                act["untilLanding"] = True
        # Total frames: official "全体 N" first; otherwise computed only when every input is a plain number.
        total = None
        if rec["total"]:
            total = {"v": rec["total"]["v"][0], "src": "official", "a": rec["total"]["a"]}
        elif (ivs and not detail_missing and f["startup"]["k"] == "num" and not f["startup"]["a"]
              and f["recovery"]["k"] == "num" and not f["recovery"]["a"] and f["landing"]["k"] == "none"
              and ivs[0][0] == f["startup"]["v"][0]):
            total = {"v": act["last"] + f["recovery"]["v"][0], "src": "computed", "a": False,
                     "formula": f"{act['last']}(持続終了) + {f['recovery']['v'][0]}(硬直)"}
        sc = scaling(m["combo_scaling_items"]) if m["combo_scaling_items"] else {}
        rec_m = {
            "id": m["id"],
            "ch": m["character_id"],
            "row": m["source_row"],
            "cat": m["category"],
            "name": m["name"],
            "cmd": {"text": norm(cmd.get("text", "")), "tok": command_tokens(cmd)},
            "raw": {k: d.get(k, "") for k in COLS},
            "tips": m.get("tooltips") or {},
            "notes": m["note_items"],
            "scaling": m["combo_scaling_items"],
            "f": f,
            "act": act,
            "total": total,
            "sc": sc,
            "cancel": cancel_tokens(d["cancel"]),
            "attr": attributes(d["attribute"]),
            "inv": invincibility(m["note_items"]),
            "fmt": fmt.get(m["character_id"]),
            "url": m["source_url"],
        }
        out_moves.append(rec_m)

    out.mkdir(parents=True, exist_ok=True)
    data = {
        "snapshot": meta["snapshot_date_jst"],
        "source": "CAPCOM 公式 STREET FIGHTER 6 日本語キャラクターページ FRAME DATA（クラシック）",
        "terms_url": meta.get("source_terms"),
        "game_version": meta.get("game_version"),
        "columns": meta["column_map"],
        "characters": char_out,
        "moves": out_moves,
    }
    txt = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    (out / "sf6.json").write_text(txt, encoding="utf-8")
    src_hash = hashlib.sha256((src / "all_moves.json").read_bytes()).hexdigest()
    manifest = {"file": "sf6.json", "sha256": hashlib.sha256(txt.encode()).hexdigest(),
                "source_all_moves_sha256": src_hash, "moves": len(out_moves),
                "characters": sum(1 for c in char_out if c["status"] == "acquired")}
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    return data


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    src = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "data"
    d = build(src, out)
    print(f"moves={len(d['moves'])} characters={len(d['characters'])} -> {out}")
